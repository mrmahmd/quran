-- «طلبات أولياء الأمور»: the active students list used to suggest the right student for a request
-- (applied 6 December 2026). Matching runs in the browser (support-match.mjs); this only supplies the list.
-- Owner account only, like the rest of the support inbox.
-- `linked` follows TRANSFER-<old id> records back, because a moved student's number sits on his oldest record.
create or replace function public.support_student_directory()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not quran_private.is_support_owner() then raise exception 'هذا القسم لحساب مسؤول المنصة فقط' using errcode = '42501'; end if;
  return coalesce((
    with recursive chain as (
      select s.id as student, s.id as rec, 0 as hop from public.students s where s.active
      union all
      select c.student, substring(p.student_code from 10)::uuid, c.hop + 1
        from chain c join public.students p on p.id = c.rec
       where p.student_code ~ '^TRANSFER-[0-9a-f-]{36}$' and c.hop < 5
    ), linked as (
      select distinct c.student from chain c join quran_private.parent_report_links l on l.student_id = c.rec
    )
    select jsonb_agg(jsonb_build_object(
      'id', s.id, 'name', s.full_name, 'teacher', t.full_name,
      'ring_class', nullif(btrim(t.class_name), ''), 'school_class', nullif(btrim(s.source_class), ''),
      'linked', s.id in (select student from linked)) order by s.full_name)
    from public.students s left join public.teacher_accounts t on t.username = s.teacher_username
    where s.active), '[]'::jsonb);
end;$$;

revoke all on function public.support_student_directory() from public, anon;
grant execute on function public.support_student_directory() to authenticated;
