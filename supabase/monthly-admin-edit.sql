-- Monthly reports: while a period is open the teacher edits his ring's report (save_monthly_report);
-- once the administration closes it, only the administration edits it, one student at a time.
-- Every administration edit is logged with the amounts before and after (monthly_admin_edits).
-- Apply after monthly-workflow-control.sql and report-periods.sql. Existing reports are untouched.

create table if not exists public.monthly_admin_edits (
  id bigint generated always as identity primary key,
  report_id uuid not null references public.monthly_reports(id) on delete cascade,
  student_id uuid not null,
  edited_by uuid not null default auth.uid(),
  edited_by_email text,
  edited_at timestamptz not null default now(),
  before jsonb,
  after jsonb not null
);
create index if not exists monthly_admin_edits_report on public.monthly_admin_edits(report_id, student_id);
alter table public.monthly_admin_edits enable row level security;
revoke all on public.monthly_admin_edits from public, anon, authenticated;
grant select on public.monthly_admin_edits to authenticated;
drop policy if exists monthly_admin_edits_admin_read on public.monthly_admin_edits;
create policy monthly_admin_edits_admin_read on public.monthly_admin_edits for select to authenticated
  using (exists(select 1 from public.admin_accounts a where a.auth_user_id = (select auth.uid()) and a.active));

create or replace function public.admin_save_monthly_entry(p_teacher text, p_term uuid, p_month date, p_student uuid, p_entry jsonb, p_version integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  admin_email text; rec public.monthly_reports%rowtype; old_row public.monthly_entries%rowtype; nm text;
  row_complete boolean; expected integer; done integer;
  month_end timestamptz := case when exists(select 1 from public.monthly_roster_exceptions x where x.teacher_username=p_teacher and x.month_start=p_month)
    then 'infinity'::timestamptz else ((p_month + interval '1 month')::timestamp at time zone 'Asia/Riyadh') end;
begin
  select a.email into admin_email from public.admin_accounts a where a.auth_user_id = auth.uid() and a.active;
  if admin_email is null then raise exception 'تعديل التقرير بعد إغلاق الفترة متاح للإدارة فقط' using errcode='42501'; end if;
  if p_month is null or extract(day from p_month)<>1 or not exists(select 1 from public.school_terms where id=p_term and active
     and p_month>=date_trunc('month',starts_on)::date and p_month<(date_trunc('month',starts_on)+interval '4 months')::date) then
    raise exception 'اختر فترة من الفصل الدراسي النشط';
  end if;
  if not exists(select 1 from public.monthly_workflow_access w where w.term_id=p_term and w.month_start=p_month and not w.is_open) then
    raise exception 'هذه الفترة مفتوحة للمعلمين؛ يعدّل المعلم تقرير حلقته. تعدّل الإدارة التقرير بعد إغلاق الفترة.' using errcode='42501';
  end if;
  if p_version is null or p_entry is null or jsonb_typeof(p_entry)<>'object' then raise exception 'بيانات التعديل غير صالحة'; end if;
  if not exists(select 1 from public.teacher_accounts t where t.username=p_teacher) then raise exception 'المعلم غير موجود'; end if;

  perform pg_advisory_xact_lock(hashtextextended('monthly'||p_teacher||p_term::text||p_month::text,0));
  select * into rec from public.monthly_reports where teacher_username=p_teacher and term_id=p_term and month_start=p_month for update;
  if found then
    if rec.version<>p_version then raise exception 'تم تحديث التقرير. حدّث الصفحة قبل الحفظ'; end if;
  else
    if p_version<>0 then raise exception 'تم تحديث التقرير. حدّث الصفحة'; end if;
    insert into public.monthly_reports(teacher_username,term_id,month_start) values(p_teacher,p_term,p_month) returning * into rec;
  end if;

  select s.full_name into nm from public.students s where s.id=p_student and (
    (s.teacher_username=p_teacher and s.active and s.created_at<month_end)
    or exists(select 1 from public.monthly_entries e where e.report_id=rec.id and e.student_id=s.id));
  if nm is null then raise exception 'الطالب ليس ضمن تقرير هذه الحلقة'; end if;

  -- The administration saves complete amounts only: start and end verses, whole surahs, «لا يوجد» or absent.
  if not quran_private.valid_monthly_amount(p_entry->'memorization') or not quran_private.valid_monthly_amount(p_entry->'revision') then
    raise exception 'أكمل الحفظ والمراجعة للطالب: %', nm;
  end if;
  if quran_private.monthly_free_text(p_entry->'memorization') or quran_private.monthly_free_text(p_entry->'revision') then
    raise exception 'حدّد السور والآيات للطالب بدل النص الحر: %', nm;
  end if;
  if jsonb_typeof(p_entry->'note') is distinct from 'string' or length(p_entry->>'note')>500 then raise exception 'الملاحظة غير صالحة للطالب: %', nm; end if;

  select * into old_row from public.monthly_entries where report_id=rec.id and student_id=p_student;
  row_complete := true;
  insert into public.monthly_entries(report_id,teacher_username,student_id,memorization,revision,note,is_complete)
    values(rec.id,p_teacher,p_student,p_entry->'memorization',p_entry->'revision',p_entry->>'note',row_complete)
  on conflict(report_id,student_id) do update set memorization=excluded.memorization,revision=excluded.revision,note=excluded.note,is_complete=excluded.is_complete;

  insert into public.monthly_admin_edits(report_id,student_id,edited_by_email,before,after)
    values(rec.id,p_student,admin_email,
      case when old_row.report_id is null then null else jsonb_build_object('memorization',old_row.memorization,'revision',old_row.revision,'note',old_row.note) end,
      jsonb_build_object('memorization',p_entry->'memorization','revision',p_entry->'revision','note',p_entry->>'note'));

  select count(*) into expected from public.students s where s.teacher_username=p_teacher
    and ((s.active and s.created_at<month_end) or exists(select 1 from public.monthly_entries e where e.report_id=rec.id and e.student_id=s.id));
  select count(*) into done from public.monthly_entries e where e.report_id=rec.id and e.is_complete;
  update public.monthly_reports set version=p_version+1, updated_at=now(), status=case when done>=expected and expected>0 then 'complete' else 'draft' end
    where id=rec.id returning * into rec;
  return to_jsonb(rec);
end; $$;
revoke all on function public.admin_save_monthly_entry(text,uuid,date,uuid,jsonb,integer) from public, anon;
grant execute on function public.admin_save_monthly_entry(text,uuid,date,uuid,jsonb,integer) to authenticated;
