-- Parent report: read the months from a moved student's EARLIER records too.
-- Applied 7 December 2026.
--
-- parent-report-transfers.sql made a link on an archived record follow TRANSFER-<old id> forward to the
-- active record. But many iqama numbers are linked to the NEWEST record (created by the 20 November swap
-- or a later move), while September/October entries sit on the older records. The lookup only walked
-- forward, so those parents got "no report": 21 of the 24 numbers linked to a TRANSFER- record.
--
-- Now, before walking forward, the lookup walks back from the linked record through TRANSFER-<old id>
-- (up to 5 hops) and reads the months from every record of the chain. The current record still wins
-- when two records hold the same month. Name, teacher card, rate limits and responses are unchanged.
-- Checked after applying: 0 of the 24 numbers without a month.
-- Rollback: نسخ احتياطية/parent_report_lookup-before-2026-12-07-earlier-transfers.sql (outside the repository).
begin;
do $patch$
declare def text; marker text := 'sid:=linked; ids:=array[linked];';
begin
 select pg_get_functiondef('public.parent_report_lookup(text,text)'::regprocedure) into def;
 if position('walk back TRANSFER' in def) > 0 then return; end if;
 if md5(def) <> '29494deb24374fabd1d77db216a5f141' then raise exception 'parent_report_lookup is not the expected version'; end if;
 def := replace(def, marker, marker || E'\n-- Earlier records of a moved student (the number may be linked to the newest one): walk back TRANSFER-<old id>.\nnext_id := linked;\nwhile hops<5 loop\n  select substring(s.student_code from 10)::uuid into next_id from public.students s where s.id=next_id and s.student_code ~ ''^TRANSFER-[0-9a-f-]{36}$'';\n  exit when next_id is null or next_id = any(ids);\n  ids := ids||next_id; hops := hops+1;\nend loop;\nhops := 0;');
 execute def;
end $patch$;
commit;
