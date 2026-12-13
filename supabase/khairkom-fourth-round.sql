-- الترشيح الرابع لجمعية خيركم + قسم «مشاكل المنصة».
-- Install after khairkom-nas-duha.sql. Prepared 13 December 2026.
--
-- Round 4 works like round 3 (memorization with named parts, or recitation with the identity number only,
-- 31 = «من الناس للضحى»), with one rule more: a student who was nominated in round 1, 2 or 3 of the same
-- term cannot be nominated again. The match follows the student's earlier records (TRANSFER-<old id> and
-- student_previous_records) and the identity number, so a moved student is still recognised.
-- If the teacher believes the block is a mistake, the teacher sends a «platform issue»; the platform owner
-- (quran_private.support_inbox_owners) checks it and either lifts the block (khairkom_unblocks) and tells
-- the teacher the student is ready, or answers why the block stays.
--
-- Before changing anything the current definitions of the replaced functions are copied into
-- quran_private.backup_khairkom_round4_functions_20261213 (see «نسخ احتياطية» for the restore steps).
begin;
set local lock_timeout = '5s';

create table if not exists quran_private.backup_khairkom_round4_functions_20261213 as
select p.oid::regprocedure::text as signature, pg_get_functiondef(p.oid) as definition, now() as saved_at
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='quran_private' and p.proname in (
  'save_khairkom_nominations_period','add_khairkom_nomination_period','update_khairkom_nominee',
  'khairkom_nomination_candidates_period','khairkom_roster_report_snapshot_period',
  'khairkom_base_report_snapshot_period','khairkom_report_snapshot_period',
  'guard_khairkom_set_write','guard_khairkom_second_month_write');
revoke all on quran_private.backup_khairkom_round4_functions_20261213 from public, anon, authenticated;

-- ---------- round 4: switch and constraints ----------
alter table public.school_terms add column if not exists khairkom_fourth_round_open boolean not null default false;

alter table public.khairkom_nomination_sets drop constraint khairkom_nomination_sets_period_no_check,
  add constraint khairkom_nomination_sets_period_no_check check (period_no in (1,2,3,4));
alter table quran_private.khairkom_external_nominees drop constraint khairkom_external_nominees_period_no_check,
  add constraint khairkom_external_nominees_period_no_check check (period_no in (1,2,3,4));
alter table quran_private.khairkom_external_nominees drop constraint khairkom_external_nominees_test_parts_check,
  add constraint khairkom_external_nominees_test_parts_check check (array_position(test_parts,null) is null and
    case when period_no in (3,4) then cardinality(test_parts)<=31
           and test_parts <@ '{1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31}'::smallint[]
         else cardinality(test_parts) between 1 and 30
           and test_parts <@ '{1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30}'::smallint[] end);

create or replace function quran_private.set_khairkom_fourth_round_open(p_term uuid, p_open boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not exists (select 1 from public.admin_accounts where auth_user_id=auth.uid() and active) then
    raise exception 'إدارة المدرسة فقط تستطيع فتح الترشيح الرابع وإغلاقه' using errcode='42501';
  end if;
  if p_open is null then raise exception 'اختر حالة الترشيح' using errcode='23514'; end if;
  update public.school_terms set khairkom_fourth_round_open=p_open where id=p_term and active;
  if not found then raise exception 'اختر الفصل الدراسي النشط' using errcode='23514'; end if;
  return p_open;
end; $$;
create or replace function public.set_khairkom_fourth_round_open(p_term uuid, p_open boolean)
returns boolean language sql security invoker set search_path = '' as $$
  select quran_private.set_khairkom_fourth_round_open(p_term,p_open);
$$;
revoke all on function quran_private.set_khairkom_fourth_round_open(uuid,boolean), public.set_khairkom_fourth_round_open(uuid,boolean) from public,anon;
grant execute on function quran_private.set_khairkom_fourth_round_open(uuid,boolean), public.set_khairkom_fourth_round_open(uuid,boolean) to authenticated;

create or replace function quran_private.assert_khairkom_fourth_round_open(p_term uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare allowed boolean;
begin
  if auth.uid() is null then raise exception 'سجّل الدخول أولًا' using errcode='42501'; end if;
  select khairkom_fourth_round_open into allowed from public.school_terms where id=p_term and active for share;
  if allowed is distinct from true then
    raise exception 'الترشيح الرابع مغلق. يمكنك استعراض الترشيحات المحفوظة.' using errcode='42501';
  end if;
end; $$;
revoke all on function quran_private.assert_khairkom_fourth_round_open(uuid) from public,anon,authenticated;

-- ---------- earlier nominations of a student ----------
-- All records of one student: earlier and later ones joined by TRANSFER-<id> or student_previous_records.
create or replace function quran_private.student_lineage(p_student uuid)
returns uuid[] language plpgsql stable security definer set search_path = '' as $$
declare ids uuid[]; more uuid[]; hops integer := 0;
begin
  if p_student is null then return '{}'::uuid[]; end if;
  ids := array[p_student];
  loop
    select coalesce(array_agg(distinct q.x),'{}'::uuid[]) into more from (
      select substring(s.student_code from 10)::uuid x from public.students s
        where s.id = any(ids) and s.student_code ~ '^TRANSFER-[0-9a-f-]{36}$'
      union select s.id from public.students s
        where s.student_code like 'TRANSFER-%' and substring(s.student_code from 10) = any(select i::text from unnest(ids) i)
      union select r.previous_id from quran_private.student_previous_records r where r.student_id = any(ids)
      union select r.student_id from quran_private.student_previous_records r where r.previous_id = any(ids)
    ) q where q.x is not null and not (q.x = any(ids));
    exit when cardinality(more)=0 or hops>=8;
    ids := ids || more; hops := hops+1;
  end loop;
  return ids;
end; $$;
revoke all on function quran_private.student_lineage(uuid) from public,anon,authenticated;

-- Matches of a student (and/or an identity number) in rounds 1–3 of the term.
create or replace function quran_private.khairkom_prior_matches(p_term uuid, p_student uuid, p_identity text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare ids uuid[] := quran_private.student_lineage(p_student); ident text := nullif(btrim(coalesce(p_identity,'')),'');
begin
  return (select coalesce(jsonb_agg(m order by (m->>'period_no')::integer, m->>'teacher_name'),'[]'::jsonb) from (
    select distinct jsonb_build_object(
      'period_no',ns.period_no,
      'teacher_name',coalesce(t.full_name,n.teacher_username),
      'ring',coalesce(t.ring_name,t.class_name),
      'student_name',coalesce(nn.full_name,s.full_name),
      'how',case when n.student_id = any(ids) then 'student' else 'identity' end,
      'kind',case when ns.period_no>=3 and cardinality(n.test_parts)=0 then 'recitation' else 'memorization' end) m
    from public.khairkom_nominations n
    join public.khairkom_nomination_sets ns on ns.id=n.set_id
    left join public.teacher_accounts t on t.username=n.teacher_username
    left join public.students s on s.id=n.student_id
    left join quran_private.khairkom_nominee_names nn on nn.set_id=n.set_id and nn.student_id=n.student_id
    where ns.term_id=p_term and ns.period_no in (1,2,3) and n.nominated
      and (n.student_id = any(ids) or (ident is not null and n.identity_number=ident))
    union
    select distinct jsonb_build_object('period_no',e.period_no,'teacher_name','إضافة الإدارة','ring',e.source_class,
      'student_name',e.full_name,'how','identity',
      'kind',case when e.period_no>=3 and cardinality(e.test_parts)=0 then 'recitation' else 'memorization' end)
    from quran_private.khairkom_external_nominees e
    where e.term_id=p_term and e.period_no in (1,2,3) and ident is not null and e.identity_number=ident
  ) x(m));
end; $$;
revoke all on function quran_private.khairkom_prior_matches(uuid,uuid,text) from public,anon,authenticated;

create table if not exists quran_private.khairkom_unblocks (
  id bigint generated always as identity primary key,
  term_id uuid not null references public.school_terms(id) on delete cascade,
  period_no integer not null default 4 check (period_no=4),
  student_id uuid not null references public.students(id) on delete cascade,
  issue_id bigint,
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (term_id, period_no, student_id)
);
alter table quran_private.khairkom_unblocks enable row level security;
revoke all on quran_private.khairkom_unblocks from public, anon, authenticated;

create or replace function quran_private.khairkom_is_unblocked(p_term uuid, p_student uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_student is not null and exists(select 1 from quran_private.khairkom_unblocks u
    where u.term_id=p_term and u.period_no=4 and u.student_id = any(quran_private.student_lineage(p_student)));
$$;
revoke all on function quran_private.khairkom_is_unblocked(uuid,uuid) from public,anon,authenticated;

create or replace function quran_private.round_label(p integer) returns text language sql immutable set search_path = '' as $$
  select case p when 1 then 'الترشيح الأول' when 2 then 'الترشيح الثاني' when 3 then 'الترشيح الثالث' else 'الترشيح الرابع' end;
$$;

create or replace function quran_private.assert_khairkom_not_prior(p_term uuid, p_student uuid, p_identity text)
returns void language plpgsql stable security definer set search_path = '' as $$
declare hit jsonb; nm text; rounds text;
begin
  if quran_private.khairkom_is_unblocked(p_term,p_student) then return; end if;
  hit := quran_private.khairkom_prior_matches(p_term,p_student,p_identity);
  if jsonb_array_length(hit)=0 then return; end if;
  select full_name into nm from public.students where id=p_student;
  select string_agg(distinct quran_private.round_label((h->>'period_no')::integer), ' و') into rounds from jsonb_array_elements(hit) h;
  raise exception 'الطالب «%» تم ترشيحه من قبل في % ولا يمكن ترشيحه مرة أخرى. إذا كان هذا خطأ فأبلغ الدعم الفني من بطاقة الطالب.',
    coalesce(nm, hit->0->>'student_name', 'صاحب رقم الهوية'), rounds using errcode='23505';
end; $$;
revoke all on function quran_private.assert_khairkom_not_prior(uuid,uuid,text) from public,anon,authenticated;

-- ---------- extend the existing round functions to round 4 ----------
do $migration$
declare
  fn text; def text; changed text;
  edits jsonb := jsonb_build_array(
    jsonb_build_object('fn','save_khairkom_nominations_period','pairs',jsonb_build_array(
      jsonb_build_array('not in (1,2,3)','not in (1,2,3,4)'),
      jsonb_build_array('if p_period=3 and nomination_type=''recitation''','if p_period in (3,4) and nomination_type=''recitation'''),
      jsonb_build_array('(case when p_period=3 then 31 else 30 end)','(case when p_period in (3,4) then 31 else 30 end)'),
      jsonb_build_array('(p.value::text=''31'' and p_period<>3)','(p.value::text=''31'' and p_period not in (3,4))'),
      jsonb_build_array('if not found then raise exception ''طالب خارج حلقتك أو غير نشط''; end if;',
        'if not found then raise exception ''طالب خارج حلقتك أو غير نشط''; end if;
 if p_period=4 then perform quran_private.assert_khairkom_not_prior(p_term,sid,identity_value); end if;'))),
    jsonb_build_object('fn','add_khairkom_nomination_period','pairs',jsonb_build_array(
      jsonb_build_array('not in (1,2,3)','not in (1,2,3,4)'),
      jsonb_build_array('case when p_period=3 then 0 else 1 end','case when p_period in (3,4) then 0 else 1 end'),
      jsonb_build_array('case when p_period=3 then 31 else 30 end','case when p_period in (3,4) then 31 else 30 end'),
      jsonb_build_array('if length(btrim(coalesce(p_class,'''')))>100 then raise exception ''بيان الفصل طويل جدًا''; end if;',
        'if length(btrim(coalesce(p_class,'''')))>100 then raise exception ''بيان الفصل طويل جدًا''; end if;
 if p_period=4 then perform quran_private.assert_khairkom_not_prior(p_term,null,ident); end if;'),
      jsonb_build_array('then raise exception ''الطالب مرشح بالفعل''; end if;',
        'then raise exception ''الطالب مرشح بالفعل''; end if;
 if p_period=4 then perform quran_private.assert_khairkom_not_prior(p_term,s.id,ident); end if;'))),
    jsonb_build_object('fn','update_khairkom_nominee','pairs',jsonb_build_array(
      jsonb_build_array('case when target_period=3 then','case when target_period in (3,4) then'))),
    jsonb_build_object('fn','khairkom_nomination_candidates_period','pairs',jsonb_build_array(
      jsonb_build_array('not in (1,2,3)','not in (1,2,3,4)'))),
    jsonb_build_object('fn','khairkom_roster_report_snapshot_period','pairs',jsonb_build_array(
      jsonb_build_array('not in (1,2,3)','not in (1,2,3,4)'))),
    jsonb_build_object('fn','khairkom_base_report_snapshot_period','pairs',jsonb_build_array(
      jsonb_build_array('not in (1,2,3)','not in (1,2,3,4)'))),
    jsonb_build_object('fn','khairkom_report_snapshot_period','pairs',jsonb_build_array(
      jsonb_build_array('not in (1,2,3)','not in (1,2,3,4)'))),
    jsonb_build_object('fn','guard_khairkom_set_write','pairs',jsonb_build_array(
      jsonb_build_array('perform quran_private.assert_khairkom_third_round_open(new.term_id);',
        'perform quran_private.assert_khairkom_third_round_open(new.term_id);
  elsif new.period_no=4 then
    perform quran_private.assert_khairkom_fourth_round_open(new.term_id);'))),
    jsonb_build_object('fn','guard_khairkom_second_month_write','pairs',jsonb_build_array(
      jsonb_build_array('perform quran_private.assert_khairkom_third_round_open(target_term);',
        'perform quran_private.assert_khairkom_third_round_open(target_term);
  elsif target_period=4 then
    perform quran_private.assert_khairkom_fourth_round_open(target_term);')))
  );
  e jsonb; pair jsonb;
begin
  for e in select * from jsonb_array_elements(edits) loop
    fn := e->>'fn';
    select pg_get_functiondef(p.oid) into strict def from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='quran_private' and p.proname=fn;
    def := replace(def, E'\r\n', E'\n');
    for pair in select * from jsonb_array_elements(e->'pairs') loop
      if position(pair->>0 in def)=0 then raise exception 'لم يُعثر على النص المطلوب تعديله في %: %', fn, pair->>0; end if;
      changed := replace(def, pair->>0, pair->>1);
      def := changed;
    end loop;
    execute def;
  end loop;
end;
$migration$;

-- ---------- what a teacher sees in round 4 ----------
create or replace function quran_private.can_read_ring(p_teacher text)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (
    exists(select 1 from public.teacher_accounts t where t.username=p_teacher and t.auth_user_id=auth.uid() and t.active)
    or exists(select 1 from public.admin_accounts a where a.auth_user_id=auth.uid() and a.active)
    or coalesce((quran_private.khairkom_permissions()->>'view')::boolean,false));
$$;
revoke all on function quran_private.can_read_ring(text) from public,anon,authenticated;

-- One row per student of the ring: earlier nominations, lifted block, last platform issue about him.
create or replace function public.khairkom_round_four_status(p_term uuid, p_teacher text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not quran_private.can_read_ring(p_teacher) then raise exception 'هذه البيانات متاحة لمعلم الحلقة فقط' using errcode='42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'student_id',s.id,
      'prior',quran_private.khairkom_prior_matches(p_term,s.id,null),
      'unblocked',quran_private.khairkom_is_unblocked(p_term,s.id),
      'issue',(select jsonb_build_object('id',i.id,'status',i.status,'reply',i.reply,'created_at',i.created_at,'resolved_at',i.resolved_at)
        from quran_private.platform_issues i where i.student_id=s.id and i.category='khairkom_block' and i.term_id=p_term
        order by i.created_at desc limit 1))),'[]'::jsonb)
    from public.students s where s.teacher_username=p_teacher and s.active);
end; $$;

-- Live check while the teacher types an identity number.
create or replace function public.khairkom_check_identity(p_term uuid, p_teacher text, p_student uuid, p_identity text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare ident text := translate(regexp_replace(coalesce(p_identity,''),'[\s-]','','g'),'٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789');
begin
  if not quran_private.can_read_ring(p_teacher) then raise exception 'هذه البيانات متاحة لمعلم الحلقة فقط' using errcode='42501'; end if;
  if not exists(select 1 from public.students where id=p_student and teacher_username=p_teacher) then raise exception 'طالب خارج حلقتك' using errcode='42501'; end if;
  if ident !~ '^[0-9]{6,20}$' then return jsonb_build_object('valid',false,'prior','[]'::jsonb); end if;
  return jsonb_build_object('valid',true,'unblocked',quran_private.khairkom_is_unblocked(p_term,p_student),
    'prior',quran_private.khairkom_prior_matches(p_term,p_student,ident));
end; $$;

-- ---------- «مشاكل المنصة» ----------
create table if not exists quran_private.platform_issues (
  id bigint generated always as identity primary key,
  category text not null check (category in ('khairkom_block','khairkom','evaluation','monthly','students','account','other')),
  teacher_username text not null references public.teacher_accounts(username) on delete cascade,
  actor_id uuid not null,
  term_id uuid references public.school_terms(id) on delete set null,
  period_no integer check (period_no between 1 and 4),
  student_id uuid references public.students(id) on delete set null,
  message text not null check (char_length(btrim(message)) between 5 and 1000),
  status text not null default 'open' check (status in ('open','resolved','rejected')),
  reply text check (reply is null or char_length(reply) <= 1000),
  teacher_seen boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid,
  check (category <> 'khairkom_block' or (student_id is not null and term_id is not null and period_no = 4))
);
create index if not exists platform_issues_status on quran_private.platform_issues (status, created_at desc);
create index if not exists platform_issues_teacher on quran_private.platform_issues (teacher_username, created_at desc);
create unique index if not exists platform_issues_one_open_block on quran_private.platform_issues (term_id, student_id)
  where category='khairkom_block' and status='open';
alter table quran_private.platform_issues enable row level security;
revoke all on quran_private.platform_issues from public, anon, authenticated;

create or replace function quran_private.can_write_ring(p_teacher text)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (
    exists(select 1 from public.teacher_accounts t where t.username=p_teacher and t.auth_user_id=auth.uid() and t.active)
    or quran_private.is_acting_admin());
$$;
revoke all on function quran_private.can_write_ring(text) from public,anon,authenticated;

create or replace function public.submit_platform_issue(p_teacher text, p_category text, p_message text,
  p_student uuid default null, p_term uuid default null, p_period integer default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare msg text := regexp_replace(btrim(coalesce(p_message,'')),'[ \t]+',' ','g'); new_id bigint;
begin
  if not quran_private.can_write_ring(p_teacher) then raise exception 'الإبلاغ متاح لمعلم الحلقة فقط' using errcode='42501'; end if;
  if p_category is null or p_category not in ('khairkom_block','khairkom','evaluation','monthly','students','account','other') then
    raise exception 'اختر نوع المشكلة' using errcode='23514'; end if;
  if char_length(msg) not between 5 and 1000 then raise exception 'اكتب وصف المشكلة (من ٥ إلى ١٠٠٠ حرف)' using errcode='23514'; end if;
  perform pg_advisory_xact_lock(hashtextextended('platform-issue'||p_teacher,0));
  if (select count(*) from quran_private.platform_issues where teacher_username=p_teacher and created_at > now()-interval '1 hour') >= 8 then
    raise exception 'أرسلت رسائل كثيرة خلال ساعة. انتظر قليلًا ثم أعد المحاولة.' using errcode='54000'; end if;
  if (select count(*) from quran_private.platform_issues where teacher_username=p_teacher and status='open') >= 30 then
    raise exception 'لديك رسائل كثيرة تنتظر الرد. انتظر رد الدعم الفني.' using errcode='54000'; end if;
  if p_student is not null and not exists(select 1 from public.students where id=p_student and teacher_username=p_teacher) then
    raise exception 'اختر طالبًا من حلقتك' using errcode='42501'; end if;
  if p_category='khairkom_block' then
    if p_student is null or p_term is null or p_period is distinct from 4 then raise exception 'اختر الطالب المحظور في الترشيح الرابع' using errcode='23514'; end if;
    if quran_private.khairkom_is_unblocked(p_term,p_student) then raise exception 'تم فك الحظر عن هذا الطالب بالفعل، ويمكنك ترشيحه الآن.' using errcode='23505'; end if;
    if jsonb_array_length(quran_private.khairkom_prior_matches(p_term,p_student,null))=0 then
      raise exception 'هذا الطالب غير محظور، ويمكنك ترشيحه مباشرة.' using errcode='23514'; end if;
    if exists(select 1 from quran_private.platform_issues where category='khairkom_block' and status='open' and term_id=p_term and student_id=p_student) then
      raise exception 'يوجد بلاغ مفتوح عن هذا الطالب بالفعل. انتظر رد الدعم الفني.' using errcode='23505'; end if;
  end if;
  insert into quran_private.platform_issues(category,teacher_username,actor_id,term_id,period_no,student_id,message)
  values(p_category,p_teacher,auth.uid(),p_term,p_period,p_student,msg) returning id into new_id;
  return jsonb_build_object('saved',true,'id',new_id);
end; $$;

create or replace function public.my_platform_issues(p_teacher text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not quran_private.can_read_ring(p_teacher) then raise exception 'هذه الرسائل متاحة لمعلم الحلقة فقط' using errcode='42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'category',i.category,'message',i.message,'status',i.status,
      'reply',i.reply,'teacher_seen',i.teacher_seen,'created_at',i.created_at,'resolved_at',i.resolved_at,
      'period_no',i.period_no,'student_id',i.student_id,'student_name',s.full_name) order by i.created_at desc),'[]'::jsonb)
    from (select * from quran_private.platform_issues where teacher_username=p_teacher order by created_at desc limit 60) i
    left join public.students s on s.id=i.student_id);
end; $$;

create or replace function public.mark_platform_issues_seen(p_teacher text)
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if not exists(select 1 from public.teacher_accounts t where t.username=p_teacher and t.auth_user_id=auth.uid() and t.active) then return 0; end if;
  update quran_private.platform_issues set teacher_seen=true where teacher_username=p_teacher and not teacher_seen;
  get diagnostics n = row_count; return n;
end; $$;

create or replace function public.platform_issues_open_count()
returns integer language sql stable security definer set search_path = '' as $$
  select case when quran_private.is_support_owner() then (select count(*)::integer from quran_private.platform_issues where status='open') else 0 end;
$$;

create or replace function public.platform_issues_inbox()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not quran_private.is_support_owner() then raise exception 'قسم مشاكل المنصة متاح لمسؤول الدعم الفني فقط' using errcode='42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'category',i.category,'message',i.message,'status',i.status,'reply',i.reply,
      'created_at',i.created_at,'resolved_at',i.resolved_at,'period_no',i.period_no,'term_id',i.term_id,
      'teacher_username',i.teacher_username,'teacher_name',t.full_name,'ring',coalesce(t.ring_name,t.class_name),'teacher_phone',t.phone,
      'student_id',i.student_id,'student_name',s.full_name,'student_class',s.source_class,
      'prior',case when i.category='khairkom_block' then quran_private.khairkom_prior_matches(i.term_id,i.student_id,null) end,
      'unblocked',case when i.category='khairkom_block' then quran_private.khairkom_is_unblocked(i.term_id,i.student_id) end,
      'nominated_now',case when i.category='khairkom_block' then exists(select 1 from public.khairkom_nominations n join public.khairkom_nomination_sets ns on ns.id=n.set_id
         where ns.term_id=i.term_id and ns.period_no=4 and n.nominated and n.student_id=i.student_id) end)
      order by (i.status='open') desc, i.created_at desc),'[]'::jsonb)
    from (select * from quran_private.platform_issues order by created_at desc limit 300) i
    join public.teacher_accounts t on t.username=i.teacher_username
    left join public.students s on s.id=i.student_id);
end; $$;

create or replace function public.resolve_platform_issue(p_id bigint, p_decision text, p_reply text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare i quran_private.platform_issues; answer text := nullif(btrim(coalesce(p_reply,'')),'');
begin
  if not quran_private.is_support_owner() then raise exception 'الرد متاح لمسؤول الدعم الفني فقط' using errcode='42501'; end if;
  if p_decision is null or p_decision not in ('unblock','reject','resolve') then raise exception 'اختر القرار' using errcode='23514'; end if;
  if answer is not null and char_length(answer)>1000 then raise exception 'الرد طويل جدًا' using errcode='23514'; end if;
  select * into i from quran_private.platform_issues where id=p_id for update;
  if not found then raise exception 'الرسالة غير موجودة'; end if;
  if i.status<>'open' then raise exception 'تم الرد على هذه الرسالة بالفعل. حدّث القائمة.' using errcode='40001'; end if;
  if p_decision='unblock' then
    if i.category<>'khairkom_block' then raise exception 'فك الحظر خاص ببلاغات ترشيحات خيركم' using errcode='23514'; end if;
    insert into quran_private.khairkom_unblocks(term_id,period_no,student_id,issue_id,created_by)
    values(i.term_id,4,i.student_id,i.id,auth.uid()) on conflict (term_id,period_no,student_id) do nothing;
    answer := coalesce(answer,'تمت المراجعة: الطالب لم يُرشَّح من قبل، وأصبح جاهزًا للترشيح الآن في الترشيح الرابع.');
    update quran_private.platform_issues set status='resolved' where id=i.id;
  elsif p_decision='reject' then
    if answer is null and i.category<>'khairkom_block' then raise exception 'اكتب الرد للمعلم' using errcode='23514'; end if;
    answer := coalesce(answer,'تمت المراجعة: الطالب مُرشَّح بالفعل في ترشيح سابق، لذلك لا يمكن ترشيحه مرة أخرى.');
    update quran_private.platform_issues set status='rejected' where id=i.id;
  else
    if answer is null then raise exception 'اكتب الرد للمعلم' using errcode='23514'; end if;
    update quran_private.platform_issues set status='resolved' where id=i.id;
  end if;
  update quran_private.platform_issues set reply=answer,teacher_seen=false,resolved_at=now(),resolved_by=auth.uid(),updated_at=now() where id=i.id;
  return jsonb_build_object('saved',true,'id',i.id,'decision',p_decision);
end; $$;

revoke all on function public.khairkom_round_four_status(uuid,text), public.khairkom_check_identity(uuid,text,uuid,text),
  public.submit_platform_issue(text,text,text,uuid,uuid,integer), public.my_platform_issues(text), public.mark_platform_issues_seen(text),
  public.platform_issues_open_count(), public.platform_issues_inbox(), public.resolve_platform_issue(bigint,text,text) from public, anon;
grant execute on function public.khairkom_round_four_status(uuid,text), public.khairkom_check_identity(uuid,text,uuid,text),
  public.submit_platform_issue(text,text,text,uuid,uuid,integer), public.my_platform_issues(text), public.mark_platform_issues_seen(text),
  public.platform_issues_open_count(), public.platform_issues_inbox(), public.resolve_platform_issue(bigint,text,text) to authenticated;

notify pgrst,'reload schema';
commit;
