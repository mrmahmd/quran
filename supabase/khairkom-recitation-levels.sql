-- مسار «تحسين التلاوة» لجمعية خيركم: مستوى من ١ إلى ١٤ لكل مرشح تلاوة في الترشيح الرابع.
-- Install after khairkom-fourth-round-open.sql. Prepared 15 December 2026.
--
-- 1) khairkom_nominations.recitation_level (1–14) for recitation nominees (test_parts = '{}').
-- 2) «استكمال مستوى التلاوة»: a window the administration opens on its own (school_terms.khairkom_recitation_levels_open),
--    while round 4 stays closed. In it the teacher writes only the level of a saved recitation nominee:
--    names, type, identity and parts cannot change. The administration may set a level at any time.
--    Every change is logged in quran_private.khairkom_recitation_level_log (before → after, who, when).
-- 3) Saving round 4 (when it is open) requires a level for every recitation nominee.
-- 4) The report snapshot carries the level.
--
-- Before changing anything the current definitions are copied into
-- quran_private.backup_khairkom_levels_functions_20261215.
begin;
set local lock_timeout = '5s';

create table if not exists quran_private.backup_khairkom_levels_functions_20261215 as
select p.oid::regprocedure::text as signature, pg_get_functiondef(p.oid) as definition, now() as saved_at
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='quran_private' and p.proname in (
  'save_khairkom_nominations_period','khairkom_roster_report_snapshot_period','guard_khairkom_second_month_write');
revoke all on quran_private.backup_khairkom_levels_functions_20261215 from public, anon, authenticated;

-- ---------- columns ----------
alter table public.khairkom_nominations add column if not exists recitation_level smallint
  constraint khairkom_nominations_recitation_level_range check (recitation_level between 1 and 14);
alter table public.school_terms add column if not exists khairkom_recitation_levels_open boolean not null default false;

create table if not exists quran_private.khairkom_recitation_level_log (
  id bigint generated always as identity primary key,
  set_id uuid not null,
  student_id uuid not null,
  old_level smallint,
  new_level smallint not null,
  changed_by uuid not null,
  by_admin boolean not null,
  changed_at timestamptz not null default now()
);
alter table quran_private.khairkom_recitation_level_log enable row level security;
revoke all on quran_private.khairkom_recitation_level_log from public, anon, authenticated;

-- ---------- the closed-round guard lets a level-only change through ----------
-- Only save_khairkom_recitation_levels sets quran.recitation_level_write, and only that column (and updated_at) may differ.
create or replace function quran_private.guard_khairkom_second_month_write()
returns trigger language plpgsql security definer set search_path = '' as $function$
declare row_data jsonb; target_term uuid; target_period integer;
begin
  if quran_private.control_bypass() then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  if tg_op='UPDATE' and tg_table_name='khairkom_nominations'
     and coalesce(current_setting('quran.recitation_level_write', true), '') = 'on'
     and (to_jsonb(new) - 'recitation_level' - 'updated_at') = (to_jsonb(old) - 'recitation_level' - 'updated_at') then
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
  elsif target_period=4 then
    perform quran_private.assert_khairkom_fourth_round_open(target_term);
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end; $function$;

-- ---------- open / close the level window ----------
create or replace function quran_private.set_khairkom_recitation_levels_open(p_term uuid, p_open boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not exists (select 1 from public.admin_accounts where auth_user_id=auth.uid() and active) then
    raise exception 'إدارة المدرسة فقط تستطيع فتح استكمال مستوى التلاوة وإغلاقه' using errcode='42501';
  end if;
  if p_open is null then raise exception 'اختر حالة الاستكمال' using errcode='23514'; end if;
  update public.school_terms set khairkom_recitation_levels_open=p_open where id=p_term and active;
  if not found then raise exception 'اختر الفصل الدراسي النشط' using errcode='23514'; end if;
  return p_open;
end; $$;
create or replace function public.set_khairkom_recitation_levels_open(p_term uuid, p_open boolean)
returns boolean language sql security invoker set search_path = '' as $$
  select quran_private.set_khairkom_recitation_levels_open(p_term,p_open);
$$;
revoke all on function quran_private.set_khairkom_recitation_levels_open(uuid,boolean), public.set_khairkom_recitation_levels_open(uuid,boolean) from public,anon;
grant execute on function quran_private.set_khairkom_recitation_levels_open(uuid,boolean), public.set_khairkom_recitation_levels_open(uuid,boolean) to authenticated;

-- ---------- write levels only ----------
-- p_rows: [{student_id, level}]. Teacher of the ring (or acting admin) while the window or round 4 is open; admin always.
create or replace function quran_private.save_khairkom_recitation_levels(p_term uuid, p_teacher text, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare is_admin boolean; is_owner boolean; set_ref uuid; item jsonb; sid uuid; lvl smallint; old_lvl smallint; changed integer := 0;
begin
  if auth.uid() is null then raise exception 'سجّل الدخول أولًا' using errcode='42501'; end if;
  is_admin := exists(select 1 from public.admin_accounts where auth_user_id=auth.uid() and active);
  is_owner := exists(select 1 from public.teacher_accounts t where t.username=p_teacher and t.auth_user_id=auth.uid() and t.active)
    or quran_private.is_acting_admin();
  if not (is_admin or is_owner) then raise exception 'مستوى التلاوة متاح لمعلم الحلقة والإدارة فقط' using errcode='42501'; end if;
  if not exists(select 1 from public.school_terms where id=p_term and active) then raise exception 'الفصل الدراسي غير نشط' using errcode='23514'; end if;
  if not is_admin and not exists(select 1 from public.school_terms where id=p_term and (khairkom_recitation_levels_open or khairkom_fourth_round_open)) then
    raise exception 'تحديد مستوى التلاوة مغلق حاليًا. تواصل مع الإدارة.' using errcode='42501';
  end if;
  if p_rows is null or jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows) not between 1 and 300 then
    raise exception 'قائمة المستويات غير صالحة' using errcode='23514';
  end if;
  if exists(select 1 from jsonb_array_elements(p_rows) r where jsonb_typeof(r->'student_id') is distinct from 'string'
      or r->>'student_id' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
    raise exception 'قائمة المستويات غير صالحة' using errcode='23514';
  end if;
  if (select count(distinct r->>'student_id') from jsonb_array_elements(p_rows) r)<>jsonb_array_length(p_rows) then
    raise exception 'تكرر طالب في قائمة المستويات' using errcode='23514';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('khairkom'||p_teacher||p_term::text,0));
  select id into set_ref from public.khairkom_nomination_sets where teacher_username=p_teacher and term_id=p_term and period_no=4;
  if not found then raise exception 'لا توجد ترشيحات محفوظة في الترشيح الرابع لهذه الحلقة' using errcode='23514'; end if;
  perform set_config('quran.recitation_level_write','on',true);
  for item in select * from jsonb_array_elements(p_rows) loop
    sid := (item->>'student_id')::uuid;
    if jsonb_typeof(item->'level') is distinct from 'number' or (item->>'level') !~ '^([1-9]|1[0-4])$' then
      raise exception 'اختر مستوى تحسين التلاوة من ١ إلى ١٤' using errcode='23514';
    end if;
    lvl := (item->>'level')::smallint;
    select n.recitation_level into old_lvl from public.khairkom_nominations n
      where n.set_id=set_ref and n.student_id=sid and n.nominated and cardinality(n.test_parts)=0 for update;
    if not found then raise exception 'الطالب ليس مرشحًا لتحسين التلاوة في الترشيح الرابع' using errcode='23514'; end if;
    if old_lvl is distinct from lvl then
      update public.khairkom_nominations set recitation_level=lvl, updated_at=now() where set_id=set_ref and student_id=sid;
      insert into quran_private.khairkom_recitation_level_log(set_id,student_id,old_level,new_level,changed_by,by_admin)
        values(set_ref,sid,old_lvl,lvl,auth.uid(),is_admin and not is_owner);
      changed := changed + 1;
    end if;
  end loop;
  perform set_config('quran.recitation_level_write','',true);
  return jsonb_build_object('saved',true,'changed',changed,'set_id',set_ref,
    'levels',(select coalesce(jsonb_agg(jsonb_build_object('student_id',n.student_id,'recitation_level',n.recitation_level)),'[]'::jsonb)
      from public.khairkom_nominations n where n.set_id=set_ref and n.nominated and cardinality(n.test_parts)=0));
end; $$;
create or replace function public.save_khairkom_recitation_levels(p_term uuid, p_teacher text, p_rows jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select quran_private.save_khairkom_recitation_levels(p_term,p_teacher,p_rows);
$$;
revoke all on function quran_private.save_khairkom_recitation_levels(uuid,text,jsonb), public.save_khairkom_recitation_levels(uuid,text,jsonb) from public,anon;
grant execute on function quran_private.save_khairkom_recitation_levels(uuid,text,jsonb), public.save_khairkom_recitation_levels(uuid,text,jsonb) to authenticated;

-- ---------- round 4 save: a level for every recitation nominee ----------
create or replace function quran_private.save_khairkom_nominations_period(p_period integer, p_teacher text, p_term uuid, p_rows jsonb, p_version integer)
 returns jsonb language plpgsql security definer set search_path to '' as $function$
declare rec public.khairkom_nomination_sets%rowtype; item jsonb; sid uuid; parts smallint[]; identity_value text; nomination_type text; lvl smallint;
begin
 if p_period is null or p_period not in (1,2,3,4) then raise exception 'اختر دورة ترشيح صحيحة' using errcode='23514'; end if;
 if auth.uid() is null or not (exists(select 1 from public.teacher_accounts t where t.username=p_teacher and t.auth_user_id=auth.uid() and t.active) or quran_private.is_acting_admin()) then raise exception 'هذه الترشيحات متاحة لمعلم الحلقة فقط' using errcode='42501'; end if;
 if not exists(select 1 from public.school_terms where id=p_term and active) then raise exception 'الفصل الدراسي غير نشط'; end if;
 if p_rows is null or jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows)>300 or p_version is null or p_version<0 then raise exception 'قائمة الترشيحات غير صالحة'; end if;
 if (select count(distinct (r->>'student_id')::uuid) from jsonb_array_elements(p_rows) r)<>jsonb_array_length(p_rows) then raise exception 'تكرر طالب في الترشيحات'; end if;
 perform pg_advisory_xact_lock(hashtextextended('khairkom'||p_teacher||p_term::text,0));
 select * into rec from public.khairkom_nomination_sets where teacher_username=p_teacher and term_id=p_term and period_no=p_period for update;
 if found then
 if rec.version<>p_version then raise exception 'تغيّرت الترشيحات من نافذة أخرى. حدّث الصفحة'; end if;
 else
 if p_version<>0 then raise exception 'تغيّرت الترشيحات. حدّث الصفحة'; end if;
 insert into public.khairkom_nomination_sets(teacher_username,term_id,period_no) values(p_teacher,p_term,p_period) returning * into rec;
 end if;
 update public.khairkom_nominations set nominated=false,updated_at=now()
 where set_id=rec.id and nominated and student_id not in (select (r->>'student_id')::uuid from jsonb_array_elements(p_rows) r);
 for item in select * from jsonb_array_elements(p_rows) loop
 sid:=(item->>'student_id')::uuid;
 lvl:=null;
 if jsonb_typeof(item->'identity_number') is distinct from 'string' then raise exception 'اكتب رقم هوية الطالب المرشح'; end if;
 identity_value:=btrim(item->>'identity_number');
 if identity_value !~ '^[0-9]{6,20}$' then raise exception 'رقم الهوية يجب أن يكون من ٦ إلى ٢٠ رقمًا'; end if;
 nomination_type := coalesce(item->>'nomination_type','memorization');
 if jsonb_typeof(item->'test_parts') is distinct from 'array' then
   raise exception 'قائمة أجزاء الاختبار غير صالحة';
 end if;
 if p_period in (3,4) and nomination_type='recitation' then
   if jsonb_array_length(item->'test_parts') <> 0 then
     raise exception 'ترشيح تحسين التلاوة لا يتطلب أجزاء للاختبار';
   end if;
   parts := '{}'::smallint[];
   if p_period=4 then
     if jsonb_typeof(item->'recitation_level') is distinct from 'number' or (item->>'recitation_level') !~ '^([1-9]|1[0-4])$' then
       raise exception 'اختر مستوى تحسين التلاوة (من ١ إلى ١٤) لكل طالب مرشح للتلاوة';
     end if;
     lvl := (item->>'recitation_level')::smallint;
   end if;
 elsif nomination_type='memorization' then
   if jsonb_array_length(item->'test_parts') not between 1 and (case when p_period in (3,4) then 31 else 30 end) then
     raise exception 'اختر جزءًا واحدًا على الأقل لكل طالب مرشح للحفظ';
   end if;
   if exists(select 1 from jsonb_array_elements(item->'test_parts') p
     where jsonb_typeof(p.value)<>'number' or p.value::text !~ '^([1-9]|[12][0-9]|3[01])$' or (p.value::text='31' and p_period not in (3,4))) then
     raise exception 'أرقام الأجزاء غير صالحة';
   end if;
   select array_agg((p.value::text)::smallint order by (p.value::text)::smallint)
   into parts from jsonb_array_elements(item->'test_parts') p;
   if (select count(distinct p) from unnest(parts) p)<>cardinality(parts) then
     raise exception 'اختر خيارات حفظ مختلفة من القائمة';
   end if;
 else
   raise exception 'اختر نوع ترشيح صالحًا';
 end if;
 perform 1 from public.students s where s.id=sid and s.teacher_username=p_teacher
 and (s.active or exists(select 1 from public.khairkom_nominations n where n.set_id=rec.id and n.student_id=s.id)) for share;
 if not found then raise exception 'طالب خارج حلقتك أو غير نشط'; end if;
 if p_period=4 then perform quran_private.assert_khairkom_not_prior(p_term,sid,identity_value); end if;
 insert into public.khairkom_nominations(set_id,teacher_username,student_id,test_parts,identity_number,nominated,recitation_level)
 values(rec.id,p_teacher,sid,parts,identity_value,true,lvl)
 on conflict(set_id,student_id) do update set test_parts=excluded.test_parts,identity_number=excluded.identity_number,nominated=true,
   recitation_level=excluded.recitation_level,updated_at=now();
 end loop;
 update public.khairkom_nomination_sets set version=p_version+1,updated_at=now() where id=rec.id returning * into rec;
 return to_jsonb(rec);
end;$function$;

-- ---------- the report carries the level ----------
do $migration$
declare definition text := pg_get_functiondef('quran_private.khairkom_roster_report_snapshot_period(integer,uuid)'::regprocedure);
  old_text text := $o$'identity_number',n.identity_number)$o$;
begin
  if cardinality(string_to_array(definition, old_text)) <> 2 then
    raise exception 'Unexpected report snapshot definition';
  end if;
  execute replace(definition, old_text, $n$'identity_number',n.identity_number,'recitation_level',n.recitation_level)$n$);
end;
$migration$;

commit;
