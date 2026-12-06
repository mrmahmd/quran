-- Parent report: the halaqa teacher's name, class and WhatsApp number (applied 6 December 2026).
-- The teacher is returned only after a valid, linked iqama number, so numbers cannot be listed without one.
-- A teacher on leave (class «إجازة») or without a valid Saudi mobile is not returned; the page then offers
-- to contact the administration instead.
-- Rollback: نسخ احتياطية/parent_report_lookup-before-2026-12-06.sql (outside the repository).
CREATE OR REPLACE FUNCTION public.parent_report_lookup(p_iqama text, p_client text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare cfg quran_private.parent_report_settings%rowtype; t timestamptz:=date_trunc('minute',now()); attempts_used integer; k bytea; sid uuid; nm text; m date; result jsonb;
  linked uuid; is_active boolean; ids uuid[]; hops integer:=0; next_id uuid; next_name text; next_active boolean;
  t_name text; t_class text; t_phone text; t_active boolean; teacher jsonb;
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
-- The student's current halaqa teacher.
select ta.full_name, ta.class_name, regexp_replace(coalesce(ta.phone,''),'\D','','g'), ta.active
  into t_name, t_class, t_phone, t_active
  from public.students s join public.teacher_accounts ta on ta.username=s.teacher_username where s.id=sid;
t_phone := case when t_phone ~ '^05[0-9]{8}$' then '966'||substr(t_phone,2)
                when t_phone ~ '^5[0-9]{8}$' then '966'||t_phone
                when t_phone ~ '^9665[0-9]{8}$' then t_phone
                when t_phone ~ '^009665[0-9]{8}$' then substr(t_phone,3) end;
if coalesce(t_active,false) and t_phone is not null and coalesce(btrim(t_class),'') <> 'إجازة' then
  teacher := jsonb_build_object('name',t_name,'class',nullif(btrim(t_class),''),'whatsapp',t_phone);
end if;
return jsonb_build_object('status',200,'name',nm,'months',result,'teacher',teacher);
end;$function$;
