-- Verify that the parent report follows a moved student (parent-report-transfers.sql), then roll back.
-- Test links use made-up iqama numbers; no real link is read or changed.
rollback;
begin;
do $$
declare cfg quran_private.parent_report_settings%rowtype; moved uuid; moved_active uuid; moved_name text; left_school uuid; regular uuid; r jsonb;
begin
 select * into cfg from quran_private.parent_report_settings where singleton;
 if cfg.term_id is null then raise exception 'Parent report has no term'; end if;
 -- An archived record with an active TRANSFER successor and saved entries on the archived record.
 select o.id, c.id, c.full_name into moved, moved_active, moved_name from public.students o
  join public.students c on c.student_code='TRANSFER-'||o.id::text and c.active
  where not o.active and exists(select 1 from public.monthly_entries e join public.monthly_reports m on m.id=e.report_id where e.student_id=o.id and m.term_id=cfg.term_id)
    and not exists(select 1 from quran_private.parent_report_links l where l.student_id=o.id) limit 1;
 -- An archived record with entries but no active successor (left the school).
 select o.id into left_school from public.students o
  where not o.active and not exists(select 1 from public.students c where c.student_code='TRANSFER-'||o.id::text)
    and exists(select 1 from public.monthly_entries e join public.monthly_reports m on m.id=e.report_id where e.student_id=o.id and m.term_id=cfg.term_id)
    and not exists(select 1 from quran_private.parent_report_links l where l.student_id=o.id) limit 1;
 -- An ordinary active student with entries.
 select s.id into regular from public.students s
  where s.active and coalesce(s.student_code,'') not like 'TRANSFER-%'
    and exists(select 1 from public.monthly_entries e join public.monthly_reports m on m.id=e.report_id where e.student_id=s.id and m.term_id=cfg.term_id)
    and not exists(select 1 from quran_private.parent_report_links l where l.student_id=s.id) limit 1;
 if moved is null or regular is null then raise exception 'Missing test students'; end if;

 insert into quran_private.parent_report_links(iqama_hash,student_id) values
  (extensions.hmac(convert_to('0000000001','UTF8'),cfg.hash_key,'sha256'),moved),
  (extensions.hmac(convert_to('0000000003','UTF8'),cfg.hash_key,'sha256'),regular);
 if left_school is not null then
  insert into quran_private.parent_report_links(iqama_hash,student_id) values (extensions.hmac(convert_to('0000000002','UTF8'),cfg.hash_key,'sha256'),left_school);
 end if;

 r := public.parent_report_lookup('0000000001','test-moved');
 if (r->>'status')::int<>200 then raise exception 'Moved student not found: %', r; end if;
 if r->>'name'<>moved_name then raise exception 'Moved student should show the active record name'; end if;
 if jsonb_array_length(r->'months')<>2 or r->'months'->0='null'::jsonb then raise exception 'Moved student months missing: %', r->'months'; end if;

 if left_school is not null then
  r := public.parent_report_lookup('0000000002','test-left');
  if (r->>'status')::int<>404 then raise exception 'A student who left the school must stay hidden: %', r; end if;
 end if;

 r := public.parent_report_lookup('0000000003','test-regular');
 if (r->>'status')::int<>200 then raise exception 'Regular student broken: %', r; end if;

 r := public.parent_report_lookup('0000000009','test-unknown');
 if (r->>'status')::int<>404 then raise exception 'Unknown iqama must be 404: %', r; end if;
end;$$;
rollback;
