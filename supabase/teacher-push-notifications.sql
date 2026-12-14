-- تنبيهات الجوال للمعلمين (تجربة): الإدارة ترسل رسالة لمعلم، فتصل تنبيهًا على جواله من تطبيق dist/app/.
-- جدولان جديدان فقط في quran_private، ولا يلمس أي جدول موجود ولا أي بيانات طلاب:
--   push_subscriptions: عنوان التنبيهات لكل جهاز فعّل عليه المعلم التنبيهات.
--   teacher_messages:   الرسائل المرسلة (صندوق رسائل المعلم + سجل الإدارة: وصلت/قُرئت).
-- الإرسال الفعلي من الدالة الطرفية send-teacher-push، ومفاتيح VAPID في جدول quran_private.push_vapid (تولّدها الدالة).
-- طُبّق: ١٤ ديسمبر ٢٠٢٦.
-- الرجوع: drop table quran_private.teacher_messages, quran_private.push_subscriptions, quran_private.push_vapid cascade; ثم حذف الدوال أدناه.
begin;

create table quran_private.push_subscriptions (
  id bigint generated always as identity primary key,
  teacher_username text not null references public.teacher_accounts(username) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and length(endpoint) <= 1000),
  p256dh text not null check (length(p256dh) between 20 and 200),
  auth text not null check (length(auth) between 8 and 100),
  user_agent text check (length(user_agent) <= 400),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index push_subscriptions_teacher on quran_private.push_subscriptions(teacher_username);
alter table quran_private.push_subscriptions enable row level security;

create table quran_private.teacher_messages (
  id bigint generated always as identity primary key,
  teacher_username text not null references public.teacher_accounts(username) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 80),
  body text not null check (length(btrim(body)) between 1 and 500),
  sent_by uuid not null,
  created_at timestamptz not null default now(),
  devices integer not null default 0,
  delivered integer not null default 0,
  read_at timestamptz
);
create index teacher_messages_teacher on quran_private.teacher_messages(teacher_username, created_at desc);
alter table quran_private.teacher_messages enable row level security;

-- المعلم صاحب الجلسة الحالية (أو null).
create function quran_private.caller_teacher() returns text
language sql stable security definer set search_path = '' as $$
 select username from public.teacher_accounts where auth_user_id = auth.uid() and active;
$$;
revoke all on function quran_private.caller_teacher() from public, anon;
grant execute on function quran_private.caller_teacher() to authenticated;

-- ===== المعلم (من التطبيق) =====
create function public.push_register(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_teacher text := quran_private.caller_teacher();
begin
 if v_teacher is null then raise exception 'التنبيهات لحسابات المعلمين فقط' using errcode = '42501'; end if;
 insert into quran_private.push_subscriptions(teacher_username, endpoint, p256dh, auth, user_agent)
 values (v_teacher, p_endpoint, p_p256dh, p_auth, left(p_user_agent, 400))
 on conflict (endpoint) do update set teacher_username = excluded.teacher_username, p256dh = excluded.p256dh,
   auth = excluded.auth, user_agent = excluded.user_agent, last_seen_at = now();
 -- أقصى ٥ أجهزة للمعلم: يُحذف الأقدم.
 delete from quran_private.push_subscriptions where teacher_username = v_teacher and id not in (
   select id from quran_private.push_subscriptions where teacher_username = v_teacher order by last_seen_at desc limit 5);
end;$$;

create function public.push_unregister(p_endpoint text) returns void
language sql security definer set search_path = '' as $$
 delete from quran_private.push_subscriptions where endpoint = p_endpoint and teacher_username = quran_private.caller_teacher();
$$;

create function public.my_teacher_messages(p_limit integer default 50)
returns table(id bigint, title text, body text, created_at timestamptz, read_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare v_teacher text := quran_private.caller_teacher();
begin
 if v_teacher is null then raise exception 'صندوق الرسائل لحسابات المعلمين فقط' using errcode = '42501'; end if;
 return query select m.id, m.title, m.body, m.created_at, m.read_at from quran_private.teacher_messages m
  where m.teacher_username = v_teacher order by m.created_at desc limit least(greatest(coalesce(p_limit, 50), 1), 200);
end;$$;

create function public.mark_teacher_message_read(p_id bigint) returns void
language sql security definer set search_path = '' as $$
 update quran_private.teacher_messages set read_at = now()
 where id = p_id and read_at is null and teacher_username = quran_private.caller_teacher();
$$;

-- ===== الإدارة (حساب الإدارة المخوّل فقط) =====
create function public.teacher_push_overview()
returns table(teacher_username text, devices integer, last_sent_at timestamptz, last_read_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
 if not quran_private.is_acting_admin() then raise exception 'هذه الصلاحية لحساب الإدارة المخوّل فقط' using errcode = '42501'; end if;
 return query select t.username,
   (select count(*)::integer from quran_private.push_subscriptions s where s.teacher_username = t.username),
   (select max(m.created_at) from quran_private.teacher_messages m where m.teacher_username = t.username),
   (select m.read_at from quran_private.teacher_messages m where m.teacher_username = t.username order by m.created_at desc limit 1)
  from public.teacher_accounts t where t.active;
end;$$;

create function public.teacher_push_history(p_teacher text, p_limit integer default 10)
returns table(id bigint, title text, body text, created_at timestamptz, devices integer, delivered integer, read_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
 if not quran_private.is_acting_admin() then raise exception 'هذه الصلاحية لحساب الإدارة المخوّل فقط' using errcode = '42501'; end if;
 return query select m.id, m.title, m.body, m.created_at, m.devices, m.delivered, m.read_at from quran_private.teacher_messages m
  where m.teacher_username = p_teacher order by m.created_at desc limit least(greatest(coalesce(p_limit, 10), 1), 50);
end;$$;

-- ===== الدالة الطرفية فقط (service_role) =====
-- تسجّل الرسالة وتعيد عناوين أجهزة المعلم.
create function public.push_create_message(p_admin uuid, p_teacher text, p_title text, p_body text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id bigint; v_subs jsonb;
begin
 if not exists(select 1 from public.admin_accounts where auth_user_id = p_admin and active and can_act_as_teacher) then
   raise exception 'هذه الصلاحية لحساب الإدارة المخوّل فقط' using errcode = '42501'; end if;
 if not exists(select 1 from public.teacher_accounts where username = p_teacher and active) then
   raise exception 'المعلم غير نشط' using errcode = 'P0002'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('endpoint', endpoint, 'p256dh', p256dh, 'auth', auth)), '[]'::jsonb) into v_subs
  from quran_private.push_subscriptions where teacher_username = p_teacher;
 insert into quran_private.teacher_messages(teacher_username, title, body, sent_by, devices)
 values (p_teacher, btrim(p_title), btrim(p_body), p_admin, jsonb_array_length(v_subs)) returning id into v_id;
 return jsonb_build_object('id', v_id, 'subscriptions', v_subs);
end;$$;

-- تسجّل عدد الأجهزة التي وصلها التنبيه، وتحذف العناوين المنتهية (الجهاز ألغى التنبيهات).
create function public.push_record_result(p_id bigint, p_delivered integer, p_gone text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
 update quran_private.teacher_messages set delivered = greatest(coalesce(p_delivered, 0), 0) where id = p_id;
 delete from quran_private.push_subscriptions where endpoint = any(coalesce(p_gone, '{}'));
end;$$;

revoke all on function public.push_register(text, text, text, text), public.push_unregister(text),
  public.my_teacher_messages(integer), public.mark_teacher_message_read(bigint),
  public.teacher_push_overview(), public.teacher_push_history(text, integer),
  public.push_create_message(uuid, text, text, text), public.push_record_result(bigint, integer, text[]) from public, anon;
grant execute on function public.push_register(text, text, text, text), public.push_unregister(text),
  public.my_teacher_messages(integer), public.mark_teacher_message_read(bigint),
  public.teacher_push_overview(), public.teacher_push_history(text, integer) to authenticated;
revoke all on function public.push_create_message(uuid, text, text, text), public.push_record_result(bigint, integer, text[]) from authenticated;
grant execute on function public.push_create_message(uuid, text, text, text), public.push_record_result(bigint, integer, text[]) to service_role;

-- ===== مفاتيح VAPID =====
-- تولّدها الدالة الطرفية بنفسها أول مرة وتحفظها هنا، فلا يمر المفتاح السري على أحد ولا يُكتب في الكود.
create table quran_private.push_vapid (
  singleton boolean primary key default true check (singleton),
  public_key text not null,
  private_key text not null,
  created_at timestamptz not null default now()
);
alter table quran_private.push_vapid enable row level security;

create function public.push_vapid_keys() returns jsonb
language sql stable security definer set search_path = '' as $$
 select jsonb_build_object('public_key', public_key, 'private_key', private_key) from quran_private.push_vapid where singleton;
$$;

create function public.push_vapid_store(p_public text, p_private text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
 insert into quran_private.push_vapid(public_key, private_key) values (p_public, p_private) on conflict (singleton) do nothing;
 return (select jsonb_build_object('public_key', public_key, 'private_key', private_key) from quran_private.push_vapid where singleton);
end;$$;

revoke all on function public.push_vapid_keys(), public.push_vapid_store(text, text) from public, anon, authenticated;
grant execute on function public.push_vapid_keys(), public.push_vapid_store(text, text) to service_role;

commit;
