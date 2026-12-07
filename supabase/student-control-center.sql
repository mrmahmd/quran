-- «التحكم في الطلاب والحلقات» — full control over students and rings for the platform owner only.
-- Applied 6 December 2026.
--
-- Only the accounts in quran_private.support_inbox_owners (mr.mahmd) may call these functions
-- (quran_private.is_support_owner()). Every action is written to quran_private.student_control_log.
--
-- Delete (permanent, with a reason): the student and EVERY record of his transfer chain
--   (TRANSFER-<old id> records), with all his weekly evaluations, monthly entries, levels, honors,
--   Khairkom nominations, roster requests and parent link. A full snapshot is stored in the log first,
--   so «استرجاع» can put everything back.
-- Transfer (with a reason): the student's history stays credited to the teacher who did the work.
--   A student with history: his record is archived and a new active record TRANSFER-<old id> is created
--   at the new teacher; reports that follow the chain (parent report, levels, Juz report) show his whole
--   journey. A student with no history yet simply moves.
-- Archive / unarchive / rename (with a reason), and a log.
--
-- Locked weeks / months / Khairkom rounds would block delete and restore; the three guards skip their
-- lock only inside these functions (transaction-local flag quran.student_control) for the owner.
begin;

create table if not exists quran_private.student_control_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid,
  action text not null check (action in ('delete', 'restore', 'transfer', 'archive', 'unarchive', 'rename')),
  student_ids uuid[] not null,
  student_name text not null,
  from_teacher text,
  to_teacher text,
  reason text check (reason is null or char_length(reason) <= 300),
  details jsonb not null default '{}'::jsonb,
  snapshot jsonb,
  restored_at timestamptz,
  restored_by uuid
);
create index if not exists student_control_log_at on quran_private.student_control_log (at desc);
alter table quran_private.student_control_log enable row level security;
revoke all on quran_private.student_control_log from public, anon, authenticated;

create or replace function quran_private.control_bypass() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(current_setting('quran.student_control', true), '') = 'on' and quran_private.is_support_owner();
$$;
revoke all on function quran_private.control_bypass() from public, anon;
grant execute on function quran_private.control_bypass() to authenticated;

-- The three lock guards, unchanged except for the first line.
create or replace function quran_private.guard_weekly_review_write() returns trigger
language plpgsql security definer set search_path = '' as $function$
begin
  if quran_private.control_bypass() then return new; end if;
  perform quran_private.assert_week_workflow_open(new.term_id, new.week_start);
  return new;
end; $function$;

create or replace function quran_private.guard_khairkom_second_month_write() returns trigger
language plpgsql security definer set search_path = '' as $function$
declare row_data jsonb; target_term uuid; target_period integer;
begin
  if quran_private.control_bypass() then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  if tg_op='DELETE' then row_data:=to_jsonb(old); else row_data:=to_jsonb(new); end if;
  if tg_table_name='khairkom_nominations' then
    select term_id,period_no into target_term,target_period from public.khairkom_nomination_sets where id=(row_data->>'set_id')::uuid;
  else
    target_term:=(row_data->>'term_id')::uuid;
    target_period:=(row_data->>'period_no')::integer;
  end if;
  if target_period=2 then
    perform quran_private.assert_khairkom_second_month_open(target_term);
  elsif target_period=3 then
    perform quran_private.assert_khairkom_third_round_open(target_term);
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end; $function$;

create or replace function quran_private.guard_monthly_range() returns trigger
language plpgsql security definer set search_path = '' as $function$
declare old_mem jsonb; old_rev jsonb; student text;
begin
 if quran_private.control_bypass() then return new; end if;
 if not exists(select 1 from public.monthly_reports r join public.monthly_range_requirements q
  on q.term_id=r.term_id and q.month_start=r.month_start and q.teacher_username=r.teacher_username
  where r.id=new.report_id) then return new; end if;
 select e.memorization,e.revision into old_mem,old_rev from public.monthly_entries e
  where e.report_id=new.report_id and e.student_id=new.student_id;
 if (quran_private.monthly_free_text(new.memorization) and new.memorization is distinct from old_mem)
 or (quran_private.monthly_free_text(new.revision) and new.revision is distinct from old_rev) then
  select s.full_name into student from public.students s where s.id=new.student_id;
  raise exception 'في هذا الشهر يُكتب الحفظ والمراجعة بتحديد سورة وآية البداية والنهاية. حدّد الآيات للطالب: %',coalesce(student,'');
 end if;
 return new;
end;$function$;

create or replace function quran_private.control_assert_owner() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not quran_private.is_support_owner() then
    raise exception 'هذا القسم لحساب مسؤول المنصة فقط' using errcode = '42501';
  end if;
end;$$;
revoke all on function quran_private.control_assert_owner() from public, anon;

-- Every record of a student's transfer chain: back to the first record, then all its successors.
create or replace function quran_private.student_chain(p_id uuid) returns uuid[]
language sql stable security definer set search_path = '' as $$
  with recursive back(id, hop) as (
    select p_id, 0
    union all
    select substring(s.student_code from 10)::uuid, b.hop + 1 from back b join public.students s on s.id = b.id
    where s.student_code ~ '^TRANSFER-[0-9a-f-]{36}$' and b.hop < 10
  ), root as (
    select b.id from back b where exists (select 1 from public.students s where s.id = b.id) order by b.hop desc limit 1
  ), fwd(id, hop) as (
    select id, 0 from root
    union all
    select s.id, f.hop + 1 from fwd f join public.students s on s.student_code = 'TRANSFER-' || f.id::text where f.hop < 10
  )
  select coalesce(array_agg(distinct id), array[p_id]) from fwd;
$$;
revoke all on function quran_private.student_chain(uuid) from public, anon;

create or replace function quran_private.student_has_history(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.weekly_evaluations where student_id = p_id)
      or exists (select 1 from public.monthly_entries where student_id = p_id)
      or exists (select 1 from public.student_levels where student_id = p_id)
      or exists (select 1 from public.semester_honors where student_id = p_id)
      or exists (select 1 from public.khairkom_nominations where student_id = p_id)
      or exists (select 1 from public.weekly_reviews where knight_student_id = p_id);
$$;
revoke all on function quran_private.student_has_history(uuid) from public, anon;

-- Everything the control centre shows: rings and every student record with its counts.
create or replace function public.control_roster() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform quran_private.control_assert_owner();
  return jsonb_build_object(
    'teachers', coalesce((select jsonb_agg(jsonb_build_object('username', t.username, 'name', t.full_name,
        'class', t.class_name, 'ring', t.ring_name, 'active', t.active) order by t.class_name, t.full_name)
      from public.teacher_accounts t), '[]'::jsonb),
    'students', coalesce((select jsonb_agg(jsonb_build_object(
        'id', s.id, 'name', s.full_name, 'teacher', s.teacher_username, 'active', s.active,
        'code', s.student_code, 'class', s.source_class, 'created_at', s.created_at,
        'prev', case when s.student_code ~ '^TRANSFER-[0-9a-f-]{36}$' then substring(s.student_code from 10) end,
        'weekly', coalesce(w.n, 0), 'monthly', coalesce(m.n, 0), 'levels', coalesce(l.n, 0),
        'honors', coalesce(h.n, 0), 'khairkom', coalesce(k.n, 0), 'knight', coalesce(kn.n, 0),
        'linked', exists (select 1 from quran_private.parent_report_links pl where pl.student_id = s.id)))
      from public.students s
      left join (select student_id, count(*) n from public.weekly_evaluations group by 1) w on w.student_id = s.id
      left join (select student_id, count(*) n from public.monthly_entries group by 1) m on m.student_id = s.id
      left join (select student_id, count(*) n from public.student_levels group by 1) l on l.student_id = s.id
      left join (select student_id, count(*) n from public.semester_honors group by 1) h on h.student_id = s.id
      left join (select student_id, count(*) n from public.khairkom_nominations group by 1) k on k.student_id = s.id
      left join (select knight_student_id student_id, count(*) n from public.weekly_reviews where knight_student_id is not null group by 1) kn on kn.student_id = s.id
    ), '[]'::jsonb));
end;$$;

-- Permanent delete of students (each with his whole chain), keeping a snapshot for restore.
create or replace function public.control_delete_students(p_ids uuid[], p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare sid uuid; ids uuid[] := '{}'; snap jsonb; names text; rsn text := btrim(coalesce(p_reason, '')); log_id bigint;
begin
  perform quran_private.control_assert_owner();
  if char_length(rsn) < 3 then raise exception 'اكتب سبب الحذف'; end if;
  if coalesce(array_length(p_ids, 1), 0) = 0 or array_length(p_ids, 1) > 60 then raise exception 'اختر من ١ إلى ٦٠ طالبًا'; end if;
  foreach sid in array p_ids loop
    if not exists (select 1 from public.students where id = sid) then raise exception 'طالب غير موجود'; end if;
    ids := ids || quran_private.student_chain(sid);
  end loop;
  select array_agg(distinct x) into ids from unnest(ids) x;
  perform 1 from public.students where id = any(ids) for update;
  select string_agg(distinct full_name, '، ') into names from public.students where id = any(ids);

  snap := jsonb_build_object(
    'students', (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at), '[]') from public.students x where id = any(ids)),
    'weekly_evaluations', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.weekly_evaluations x where student_id = any(ids)),
    'monthly_entries', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.monthly_entries x where student_id = any(ids)),
    'student_levels', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.student_levels x where student_id = any(ids)),
    'semester_honors', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.semester_honors x where student_id = any(ids)),
    'khairkom_nominations', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.khairkom_nominations x where student_id = any(ids)),
    'khairkom_nominee_names', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from quran_private.khairkom_nominee_names x where student_id = any(ids)),
    'roster_change_requests', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.roster_change_requests x where student_id = any(ids)),
    'parent_report_links', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from quran_private.parent_report_links x where student_id = any(ids)),
    'knights', (select coalesce(jsonb_agg(jsonb_build_object('review', id, 'student', knight_student_id)), '[]') from public.weekly_reviews where knight_student_id = any(ids)),
    'support_requests', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'student', linked_student_id)), '[]') from quran_private.parent_support_requests where linked_student_id = any(ids)));

  perform set_config('quran.student_control', 'on', true);
  update public.weekly_reviews set knight_student_id = null where knight_student_id = any(ids);
  delete from quran_private.khairkom_nominee_names where student_id = any(ids);
  delete from public.khairkom_nominations where student_id = any(ids);
  delete from public.semester_honors where student_id = any(ids);
  delete from public.student_levels where student_id = any(ids);
  delete from public.monthly_entries where student_id = any(ids);
  delete from public.weekly_evaluations where student_id = any(ids);
  delete from public.roster_change_requests where student_id = any(ids);
  delete from public.students where id = any(ids);
  perform set_config('quran.student_control', 'off', true);

  insert into quran_private.student_control_log (actor, action, student_ids, student_name, from_teacher, reason, details, snapshot)
  values (auth.uid(), 'delete', ids, names,
    (select string_agg(distinct (e->>'teacher_username'), '، ') from jsonb_array_elements(snap->'students') e), rsn,
    jsonb_build_object('weekly', jsonb_array_length(snap->'weekly_evaluations'), 'monthly', jsonb_array_length(snap->'monthly_entries'),
      'levels', jsonb_array_length(snap->'student_levels'), 'honors', jsonb_array_length(snap->'semester_honors'),
      'khairkom', jsonb_array_length(snap->'khairkom_nominations'), 'knights', jsonb_array_length(snap->'knights'),
      'records', array_length(ids, 1)), snap)
  returning id into log_id;
  return jsonb_build_object('ok', true, 'log', log_id, 'records', array_length(ids, 1));
end;$$;

-- Re-insert snapshot rows into a table (generated columns such as total are recomputed).
create or replace function quran_private.control_reinsert(p_table regclass, p_rows jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare cols text;
begin
  if p_rows is null or jsonb_array_length(p_rows) = 0 then return; end if;
  select string_agg(quote_ident(attname), ', ' order by attnum) into cols
    from pg_attribute where attrelid = p_table and attnum > 0 and not attisdropped and attgenerated = '';
  execute format('insert into %s (%s) overriding system value select %s from jsonb_populate_recordset(null::%s, $1) on conflict do nothing',
    p_table, cols, cols, p_table) using p_rows;
end;$$;
revoke all on function quran_private.control_reinsert(regclass, jsonb) from public, anon, authenticated;

-- Put a deleted student (and everything deleted with him) back.
create or replace function public.control_restore(p_log bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l quran_private.student_control_log%rowtype; s jsonb;
begin
  perform quran_private.control_assert_owner();
  select * into l from quran_private.student_control_log where id = p_log for update;
  if not found or l.action <> 'delete' then raise exception 'العملية غير موجودة'; end if;
  if l.restored_at is not null then raise exception 'تم استرجاع هذا الطالب من قبل'; end if;
  s := l.snapshot;
  if exists (select 1 from jsonb_array_elements(s->'students') e where not exists (select 1 from public.teacher_accounts t where t.username = e->>'teacher_username'))
    then raise exception 'حساب المعلم لم يعد موجودًا'; end if;

  perform set_config('quran.student_control', 'on', true);
  perform quran_private.control_reinsert('public.students', s->'students');
  perform quran_private.control_reinsert('public.weekly_evaluations', s->'weekly_evaluations');
  perform quran_private.control_reinsert('public.monthly_entries', s->'monthly_entries');
  perform quran_private.control_reinsert('public.student_levels', s->'student_levels');
  perform quran_private.control_reinsert('public.semester_honors', s->'semester_honors');
  perform quran_private.control_reinsert('public.khairkom_nominations', s->'khairkom_nominations');
  perform quran_private.control_reinsert('quran_private.khairkom_nominee_names', s->'khairkom_nominee_names');
  perform quran_private.control_reinsert('public.roster_change_requests', s->'roster_change_requests');
  perform quran_private.control_reinsert('quran_private.parent_report_links', s->'parent_report_links');
  update public.weekly_reviews r set knight_student_id = (k->>'student')::uuid
    from jsonb_array_elements(s->'knights') k where r.id = (k->>'review')::uuid and r.knight_student_id is null;
  update quran_private.parent_support_requests r set linked_student_id = (k->>'student')::uuid
    from jsonb_array_elements(s->'support_requests') k where r.id = (k->>'id')::bigint and r.linked_student_id is null;
  perform set_config('quran.student_control', 'off', true);

  update quran_private.student_control_log set restored_at = now(), restored_by = auth.uid() where id = p_log;
  insert into quran_private.student_control_log (actor, action, student_ids, student_name, from_teacher, details)
  values (auth.uid(), 'restore', l.student_ids, l.student_name, l.from_teacher, jsonb_build_object('of', p_log));
  return jsonb_build_object('ok', true);
end;$$;

-- Move students to another ring. History stays with the teacher who did the work.
create or replace function public.control_transfer_students(p_ids uuid[], p_teacher text, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare sid uuid; old public.students; moved integer := 0; split integer := 0; rsn text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  perform quran_private.control_assert_owner();
  if coalesce(array_length(p_ids, 1), 0) = 0 or array_length(p_ids, 1) > 60 then raise exception 'اختر من ١ إلى ٦٠ طالبًا'; end if;
  if not exists (select 1 from public.teacher_accounts where username = p_teacher and active) then raise exception 'اختر معلمًا نشطًا'; end if;
  foreach sid in array p_ids loop
    select * into old from public.students where id = sid for update;
    if not found then raise exception 'طالب غير موجود'; end if;
    if not old.active then raise exception 'الطالب % مؤرشف؛ أعده أولًا', old.full_name; end if;
    if old.teacher_username = p_teacher then continue; end if;
    if quran_private.student_has_history(sid) then
      update public.students set active = false where id = sid;
      insert into public.students (teacher_username, full_name, student_code, active, source_class, memorization_note)
      values (p_teacher, old.full_name, 'TRANSFER-' || sid::text, true, old.source_class, old.memorization_note);
      split := split + 1;
    else
      if old.student_code is not null and exists (select 1 from public.students where teacher_username = p_teacher and student_code = old.student_code) then
        update public.students set teacher_username = p_teacher, student_code = null where id = sid;
      else
        update public.students set teacher_username = p_teacher where id = sid;
      end if;
    end if;
    moved := moved + 1;
    insert into quran_private.student_control_log (actor, action, student_ids, student_name, from_teacher, to_teacher, reason, details)
    values (auth.uid(), 'transfer', array[sid], old.full_name, old.teacher_username, p_teacher, rsn,
      jsonb_build_object('kept_history', quran_private.student_has_history(sid)));
  end loop;
  return jsonb_build_object('ok', true, 'moved', moved, 'with_history', split);
end;$$;

-- Archive or bring back students (a soft removal: nothing is deleted).
create or replace function public.control_set_active(p_ids uuid[], p_active boolean, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare sid uuid; st public.students; n integer := 0; rsn text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  perform quran_private.control_assert_owner();
  if p_active is null or coalesce(array_length(p_ids, 1), 0) = 0 or array_length(p_ids, 1) > 60 then raise exception 'اختر من ١ إلى ٦٠ طالبًا'; end if;
  foreach sid in array p_ids loop
    select * into st from public.students where id = sid for update;
    if not found then raise exception 'طالب غير موجود'; end if;
    if st.active = p_active then continue; end if;
    if p_active and exists (select 1 from public.students s where s.id = any(quran_private.student_chain(sid)) and s.id <> sid and s.active) then
      raise exception 'الطالب % له سجل نشط في حلقة أخرى', st.full_name;
    end if;
    if p_active and not exists (select 1 from public.teacher_accounts where username = st.teacher_username and active) then
      raise exception 'معلم الطالب % غير نشط؛ انقله بعد إعادته', st.full_name;
    end if;
    update public.students set active = p_active where id = sid;
    n := n + 1;
    insert into quran_private.student_control_log (actor, action, student_ids, student_name, from_teacher, reason)
    values (auth.uid(), case when p_active then 'unarchive' else 'archive' end, array[sid], st.full_name, st.teacher_username, rsn);
  end loop;
  return jsonb_build_object('ok', true, 'changed', n);
end;$$;

create or replace function public.control_rename_student(p_id uuid, p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare st public.students; nm text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
begin
  perform quran_private.control_assert_owner();
  if char_length(nm) not between 3 and 150 then raise exception 'اكتب اسم الطالب'; end if;
  select * into st from public.students where id = p_id for update;
  if not found then raise exception 'طالب غير موجود'; end if;
  if st.full_name = nm then return jsonb_build_object('ok', true); end if;
  update public.students set full_name = nm where id = any(quran_private.student_chain(p_id));
  insert into quran_private.student_control_log (actor, action, student_ids, student_name, from_teacher, details)
  values (auth.uid(), 'rename', array[p_id], nm, st.teacher_username, jsonb_build_object('old', st.full_name));
  return jsonb_build_object('ok', true);
end;$$;

create or replace function public.control_log() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform quran_private.control_assert_owner();
  return coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'at', l.at, 'action', l.action, 'name', l.student_name,
      'ids', l.student_ids, 'from', l.from_teacher, 'to', l.to_teacher, 'reason', l.reason, 'details', l.details,
      'restored_at', l.restored_at) order by l.at desc)
    from (select * from quran_private.student_control_log order by at desc limit 300) l), '[]'::jsonb);
end;$$;

create or replace function public.my_admin_capabilities()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('act_as_teacher', quran_private.is_acting_admin(), 'support_inbox', quran_private.is_support_owner(),
    'student_control', quran_private.is_support_owner());
$$;

revoke all on function public.control_roster() from public, anon;
revoke all on function public.control_delete_students(uuid[], text) from public, anon;
revoke all on function public.control_restore(bigint) from public, anon;
revoke all on function public.control_transfer_students(uuid[], text, text) from public, anon;
revoke all on function public.control_set_active(uuid[], boolean, text) from public, anon;
revoke all on function public.control_rename_student(uuid, text) from public, anon;
revoke all on function public.control_log() from public, anon;
grant execute on function public.control_roster(), public.control_delete_students(uuid[], text), public.control_restore(bigint),
  public.control_transfer_students(uuid[], text, text), public.control_set_active(uuid[], boolean, text),
  public.control_rename_student(uuid, text), public.control_log() to authenticated;
commit;
