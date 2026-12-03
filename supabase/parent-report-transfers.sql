-- Parent report: follow a student who moved to another ring.
-- Applied 3 December 2026.
--
-- The 20 November class swap (class_changes) archived each moved student's record and created a new
-- active one with student_code 'TRANSFER-<old id>'. The parent's iqama link and the September/October
-- monthly entries stayed on the archived record, while the lookup required an active linked student,
-- so 14 parents got "no report".
--
-- Now a link on an archived record follows the TRANSFER chain to the student's active record (name and
-- access), and the two months are read from every record of that chain. A student archived without an
-- active successor (left the school) is still not found. Rate limiting and responses are unchanged.
-- Rollback: نسخ احتياطية/parent_report_lookup-before-2026-12-03.sql (outside the repository).
CREATE OR REPLACE FUNCTION public.parent_report_lookup(p_iqama text, p_client text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare cfg quran_private.parent_report_settings%rowtype; t timestamptz:=date_trunc('minute',now()); attempts_used integer; k bytea; sid uuid; nm text; m date; result jsonb;
  linked uuid; is_active boolean; ids uuid[]; hops integer:=0; next_id uuid; next_name text; next_active boolean;
begin
if p_iqama is null or p_iqama !~ '^[0-9]{10}$' then return jsonb_build_object('status',400); end if;
select * into cfg from quran_private.parent_report_settings where singleton;
if cfg.term_id is null then return jsonb_build_object('status',503);end if;
delete from quran_private.parent_report_limits where window_start<t-interval '10 minutes';
foreach k in array array[decode('','hex'),extensions.hmac(convert_to(left(coalesce(p_client,''),128),'UTF8'),cfg.hash_key,'sha256')] loop
attempts_used:=null;
insert into quran_private.parent_report_limits as b values(k,t,1) on conflict(client_hash) do update set window_start=t,attempts=case when b.window_start=t then b.attempts+1 else 1 end where b.window_start<t or (b.window_start=t and b.attempts<case when length(k)=0 then 240 else 8 end) returning attempts into attempts_used;
if attempts_used is null then return jsonb_build_object('status',429);end if;
end loop;
-- The linked record, active or archived.
select s.id,s.full_name,s.active into linked,nm,is_active from quran_private.parent_report_links l join public.students s on s.id=l.student_id where l.iqama_hash=extensions.hmac(convert_to(p_iqama,'UTF8'),cfg.hash_key,'sha256');
if linked is null then return jsonb_build_object('status',404);end if;
sid:=linked; ids:=array[linked];
-- An archived record follows its transfers to the student's active record.
while not is_active and hops<5 loop
  select s.id,s.full_name,s.active into next_id,next_name,next_active from public.students s where s.student_code='TRANSFER-'||sid::text order by s.active desc,s.created_at desc limit 1;
  exit when not found;
  sid:=next_id; nm:=next_name; is_active:=next_active; ids:=ids||next_id; hops:=hops+1;
end loop;
if not is_active then return jsonb_build_object('status',404);end if;
select date_trunc('month',starts_on)::date into m from public.school_terms where id=cfg.term_id;
select jsonb_agg(case when e.student_id is null then null else jsonb_build_object('memorization',e.memorization-'before_absence','revision',e.revision-'before_absence') end order by p.d) into result from (values(m),((m+interval '1 month')::date)) p(d) left join lateral (select a.student_id,a.memorization,a.revision from public.monthly_entries a join public.monthly_reports r on a.report_id=r.id where a.student_id=any(ids) and r.term_id=cfg.term_id and r.month_start=p.d order by (a.student_id=sid) desc limit 1)e on true;
if result='[null,null]'::jsonb then return jsonb_build_object('status',404);end if;
return jsonb_build_object('status',200,'name',nm,'months',result);
end;$function$;
