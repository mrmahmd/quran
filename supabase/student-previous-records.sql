-- Earlier records of a student who was entered again as a new student (not moved with TRANSFER-).
-- Applied 7 December 2026.
--
-- Wael Shokry's ring (quran07, 4B) was entered on 2026-10-26 as new students. In September the same
-- students were in other rings, whose September reports hold their entries on records that are now
-- archived. The parent report read only the active record (and its TRANSFER chain), so 17 parents saw
-- no September.
--
-- quran_private.student_previous_records links each new record to the earlier one. The parent report
-- reads the months from both. Nothing is copied: September stays in the previous teacher's report and
-- counts for him only.
-- The September exception for quran07 (monthly-roster-exceptions.sql) is removed: Wael was not the
-- teacher of these students in September, so no September report is expected from him.
-- The 20 pairs (record ids only) were inserted by hand; matched by name, checked by the administration.
-- Rollback: نسخ احتياطية/parent_report_lookup-before-2026-12-07-previous-records.sql (outside the repository).
begin;
create table if not exists quran_private.student_previous_records (
  student_id uuid not null references public.students(id) on delete cascade,
  previous_id uuid not null references public.students(id) on delete cascade,
  reason text not null default '',
  created_at timestamptz not null default now(),
  primary key (student_id, previous_id),
  check (student_id <> previous_id)
);
alter table quran_private.student_previous_records enable row level security;
revoke all on quran_private.student_previous_records from public, anon, authenticated;
grant all on quran_private.student_previous_records to service_role;

-- parent_report_lookup: after the TRANSFER chain, add the linked earlier records.
do $patch$
declare def text; marker text := 'if not is_active then return jsonb_build_object(''status'',404);end if;';
begin
 select pg_get_functiondef('public.parent_report_lookup(text,text)'::regprocedure) into def;
 if position('student_previous_records' in def) > 0 then return; end if;
 if position(marker in def) = 0 then raise exception 'parent_report_lookup is not the expected version'; end if;
 def := replace(def, marker, marker || E'\n-- Earlier records of the same student entered separately (student-previous-records.sql).\nids := ids || coalesce((select array_agg(p.previous_id) from quran_private.student_previous_records p where p.student_id = any(ids) and not p.previous_id = any(ids)), ''{}''::uuid[]);');
 execute def;
end $patch$;

delete from public.monthly_roster_exceptions where teacher_username = 'quran07' and month_start = '2026-09-01';
commit;
