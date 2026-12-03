-- «مستوى الطالب»: each teacher rates every student of his ring once per period (set by the
-- administration, usually two months) as ممتاز / متوسط / متعثر. A «متعثر» rating needs a short note.
-- Visible to the owner teacher, the administration and dashboard viewers; not to parents.
-- Applied: 3 December 2026.
begin;

create table public.level_periods (
 id uuid primary key default gen_random_uuid(),
 term_id uuid not null references public.school_terms(id),
 name text not null check (length(btrim(name)) between 1 and 60),
 starts_on date not null,
 ends_on date not null check (ends_on >= starts_on),
 is_open boolean not null default true,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 updated_by uuid references auth.users(id),
 unique (term_id, name)
);

-- One sheet per teacher and period: carries the version that guards concurrent saves.
create table public.level_sheets (
 period_id uuid not null references public.level_periods(id),
 teacher_username text not null references public.teacher_accounts(username),
 version integer not null default 1,
 updated_at timestamptz not null default now(),
 primary key (period_id, teacher_username)
);

create table public.student_levels (
 period_id uuid not null,
 teacher_username text not null,
 student_id uuid not null,
 level text not null check (level in ('excellent', 'average', 'struggling')),
 note text not null default '' check (length(note) <= 300),
 updated_at timestamptz not null default now(),
 primary key (period_id, student_id),
 foreign key (period_id, teacher_username) references public.level_sheets(period_id, teacher_username),
 foreign key (student_id, teacher_username) references public.students(id, teacher_username),
 constraint struggling_needs_note check (level <> 'struggling' or length(btrim(note)) > 0)
);
create index student_levels_teacher_idx on public.student_levels(teacher_username);
create index student_levels_student_idx on public.student_levels(student_id);

alter table public.level_periods enable row level security;
alter table public.level_sheets enable row level security;
alter table public.student_levels enable row level security;
revoke all on public.level_periods, public.level_sheets, public.student_levels from public, anon, authenticated;
grant select on public.level_periods, public.level_sheets, public.student_levels to authenticated;
grant all on public.level_periods, public.level_sheets, public.student_levels to service_role;

create policy level_periods_read on public.level_periods for select to authenticated using (
 exists(select 1 from public.teacher_accounts where auth_user_id = (select auth.uid()) and active)
 or exists(select 1 from public.admin_accounts where auth_user_id = (select auth.uid()) and active)
 or (select public.dashboard_viewer_profile()) is not null);
create policy level_sheets_read on public.level_sheets for select to authenticated using (
 exists(select 1 from public.teacher_accounts t where t.username = teacher_username and t.auth_user_id = (select auth.uid()) and t.active)
 or exists(select 1 from public.admin_accounts a where a.auth_user_id = (select auth.uid()) and a.active)
 or quran_private.dashboard_viewer_can_read(teacher_username));
create policy student_levels_read on public.student_levels for select to authenticated using (
 exists(select 1 from public.teacher_accounts t where t.username = teacher_username and t.auth_user_id = (select auth.uid()) and t.active)
 or exists(select 1 from public.admin_accounts a where a.auth_user_id = (select auth.uid()) and a.active)
 or quran_private.dashboard_viewer_can_read(teacher_username));

-- Administration: create or edit a period (p_id null creates one).
create function quran_private.save_level_period(p_id uuid, p_term uuid, p_name text, p_starts date, p_ends date, p_open boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare rec public.level_periods%rowtype;
begin
 if auth.uid() is null or not exists(select 1 from public.admin_accounts where auth_user_id = auth.uid() and active) then
  raise exception 'إدارة المدرسة فقط تستطيع إدارة فترات مستوى الطالب' using errcode = '42501';
 end if;
 if p_name is null or length(btrim(p_name)) not between 1 and 60 then raise exception 'اكتب اسم الفترة (حتى ٦٠ حرفًا)'; end if;
 if p_starts is null or p_ends is null or p_ends < p_starts then raise exception 'تاريخ نهاية الفترة يجب أن يكون بعد بدايتها'; end if;
 if p_open is null then raise exception 'حدد حالة الفترة'; end if;
 if not exists(select 1 from public.school_terms where id = p_term and active) then raise exception 'اختر الفصل الدراسي النشط'; end if;
 if p_id is null then
  insert into public.level_periods(term_id, name, starts_on, ends_on, is_open, updated_by)
  values (p_term, btrim(p_name), p_starts, p_ends, p_open, auth.uid()) returning * into rec;
 else
  update public.level_periods set name = btrim(p_name), starts_on = p_starts, ends_on = p_ends, is_open = p_open,
   updated_at = now(), updated_by = auth.uid()
  where id = p_id and term_id = p_term returning * into rec;
  if not found then raise exception 'الفترة غير موجودة'; end if;
 end if;
 return to_jsonb(rec);
exception when unique_violation then raise exception 'يوجد فترة بنفس الاسم في هذا الفصل';
end;$$;
revoke all on function quran_private.save_level_period(uuid, uuid, text, date, date, boolean) from public, anon;
grant execute on function quran_private.save_level_period(uuid, uuid, text, date, date, boolean) to authenticated;
create function public.save_level_period(p_id uuid, p_term uuid, p_name text, p_starts date, p_ends date, p_open boolean)
returns jsonb language sql security invoker set search_path = '' as $$
 select quran_private.save_level_period(p_id, p_term, p_name, p_starts, p_ends, p_open); $$;
revoke all on function public.save_level_period(uuid, uuid, text, date, date, boolean) from public, anon;
grant execute on function public.save_level_period(uuid, uuid, text, date, date, boolean) to authenticated;

-- Teacher (or administration): save some or all ratings of a ring for a period.
-- p_rows: [{student_id, level: 'excellent'|'average'|'struggling'|null (clears), note}]
create function quran_private.save_student_levels(p_teacher text, p_period uuid, p_rows jsonb, p_version integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare per public.level_periods%rowtype; sheet public.level_sheets%rowtype; item jsonb; sid uuid; lvl text; nt text; is_admin boolean;
begin
 if not quran_private.authorize_teacher(p_teacher) then raise exception 'ليس لديك صلاحية لهذه الحلقة' using errcode = '42501'; end if;
 is_admin := exists(select 1 from public.admin_accounts where auth_user_id = auth.uid() and active);
 select * into per from public.level_periods where id = p_period;
 if not found or not exists(select 1 from public.school_terms where id = per.term_id and active) then raise exception 'الفترة غير موجودة في الفصل الدراسي النشط'; end if;
 if not per.is_open and not is_admin then raise exception 'هذه الفترة مغلقة من الإدارة؛ لا يمكن حفظ المستويات حتى تعيد الإدارة فتحها.' using errcode = '42501'; end if;
 if p_version is null or p_rows is null or jsonb_typeof(p_rows) <> 'array' then raise exception 'بيانات المستويات غير صالحة'; end if;
 if jsonb_array_length(p_rows) > 300 then raise exception 'تجاوزت قائمة الطلاب الحد المسموح'; end if;
 perform pg_advisory_xact_lock(hashtextextended('levels' || p_teacher || p_period::text, 0));
 select * into sheet from public.level_sheets where period_id = p_period and teacher_username = p_teacher for update;
 if found then
  if sheet.version <> p_version then raise exception 'تم تحديث المستويات من جهاز آخر. حدّث الصفحة قبل الحفظ'; end if;
 else
  if p_version <> 0 then raise exception 'تم تحديث المستويات. حدّث الصفحة'; end if;
  insert into public.level_sheets(period_id, teacher_username, version) values (p_period, p_teacher, 0) returning * into sheet;
 end if;
 perform 1 from public.students where teacher_username = p_teacher for share;
 for item in select * from jsonb_array_elements(p_rows) loop
  sid := (item->>'student_id')::uuid;
  if not exists(select 1 from public.students s where s.id = sid and s.teacher_username = p_teacher
     and (s.active or exists(select 1 from public.student_levels l where l.period_id = p_period and l.student_id = s.id))) then
   raise exception 'الطالب خارج الحلقة';
  end if;
  lvl := nullif(item->>'level', '');
  nt := coalesce(item->>'note', '');
  if lvl is null then
   delete from public.student_levels where period_id = p_period and student_id = sid;
   continue;
  end if;
  if lvl not in ('excellent', 'average', 'struggling') then raise exception 'مستوى غير معروف'; end if;
  if length(nt) > 300 then raise exception 'الملاحظة أطول من ٣٠٠ حرف'; end if;
  if lvl = 'struggling' and length(btrim(nt)) = 0 then
   raise exception 'اكتب سبب التعثر للطالب: %', (select full_name from public.students where id = sid);
  end if;
  insert into public.student_levels(period_id, teacher_username, student_id, level, note) values (p_period, p_teacher, sid, lvl, btrim(nt))
  on conflict (period_id, student_id) do update set level = excluded.level, note = excluded.note, updated_at = now();
 end loop;
 update public.level_sheets set version = p_version + 1, updated_at = now()
  where period_id = p_period and teacher_username = p_teacher returning * into sheet;
 return to_jsonb(sheet);
end;$$;
revoke all on function quran_private.save_student_levels(text, uuid, jsonb, integer) from public, anon;
grant execute on function quran_private.save_student_levels(text, uuid, jsonb, integer) to authenticated;
create function public.save_student_levels(p_teacher text, p_period uuid, p_rows jsonb, p_version integer)
returns jsonb language sql security invoker set search_path = '' as $$
 select quran_private.save_student_levels(p_teacher, p_period, p_rows, p_version); $$;
revoke all on function public.save_student_levels(text, uuid, jsonb, integer) from public, anon;
grant execute on function public.save_student_levels(text, uuid, jsonb, integer) to authenticated;

commit;
