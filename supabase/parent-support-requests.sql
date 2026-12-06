-- Parent support requests ("طلب دعم فني" on parent-report.html).
-- Applied 6 December 2026.
--
-- A parent whose iqama number shows no report sends the student's name and number (and optionally the
-- class, a phone number and a note). Requests are stored in quran_private and are visible ONLY to the
-- administration accounts listed in quran_private.support_inbox_owners (the platform owner's account).
-- From the inbox the owner can link the number to the right student directly; the lookup then works.
--
-- Abuse limits: 3 requests per client per hour, 120 per hour in total; one open request per number.
begin;

create table if not exists quran_private.support_inbox_owners (
  auth_user_id uuid primary key references auth.users(id) on delete cascade
);

create table if not exists quran_private.parent_support_requests (
  id bigint generated always as identity primary key,
  student_name text not null check (char_length(student_name) between 3 and 120),
  iqama text not null check (iqama ~ '^[0-9]{10}$'),
  class_name text check (class_name is null or char_length(class_name) <= 12),
  phone text check (phone is null or phone ~ '^\+?[0-9]{8,15}$'),
  note text check (note is null or char_length(note) <= 500),
  iqama_was_linked boolean not null default false,
  status text not null default 'new' check (status in ('new', 'done')),
  linked_student_id uuid references public.students(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid
);
create index if not exists parent_support_requests_open on quran_private.parent_support_requests (status, created_at desc);

create table if not exists quran_private.parent_support_limits (
  client_hash bytea primary key,
  window_start timestamptz not null,
  attempts integer not null
);

alter table quran_private.support_inbox_owners enable row level security;
alter table quran_private.parent_support_requests enable row level security;
alter table quran_private.parent_support_limits enable row level security;

create or replace function quran_private.is_support_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
    and exists (select 1 from quran_private.support_inbox_owners o where o.auth_user_id = auth.uid())
    and exists (select 1 from public.admin_accounts a where a.auth_user_id = auth.uid() and a.active);
$$;

-- The parent's form (anonymous).
create or replace function public.submit_parent_support(p_name text, p_iqama text, p_class text default null, p_phone text default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  cfg quran_private.parent_report_settings%rowtype;
  t timestamptz := date_trunc('hour', now());
  client text; k bytea; used integer; existing bigint; new_id bigint; linked boolean;
  nm text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  iq text := translate(btrim(coalesce(p_iqama, '')), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789');
  cls text := nullif(upper(regexp_replace(coalesce(p_class, ''), '[^0-9A-Za-z]', '', 'g')), '');
  ph text := nullif(translate(regexp_replace(coalesce(p_phone, ''), '[\s-]', '', 'g'), '٠١٢٣٤٥٦٧٨٩', '0123456789'), '');
  nt text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if char_length(nm) < 3 or char_length(nm) > 120 then return jsonb_build_object('status', 400, 'field', 'name'); end if;
  if iq !~ '^[0-9]{10}$' then return jsonb_build_object('status', 400, 'field', 'iqama'); end if;
  if ph is not null and ph !~ '^\+?[0-9]{8,15}$' then return jsonb_build_object('status', 400, 'field', 'phone'); end if;
  if cls is not null and char_length(cls) > 12 then cls := left(cls, 12); end if;
  if nt is not null then nt := left(nt, 500); end if;

  select * into cfg from quran_private.parent_report_settings where singleton;
  client := split_part(coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', 'unknown'), ',', 1);
  delete from quran_private.parent_support_limits where window_start < t;
  foreach k in array array[decode('', 'hex'), extensions.hmac(convert_to(left(btrim(client), 128), 'UTF8'), cfg.hash_key, 'sha256')] loop
    used := null;
    insert into quran_private.parent_support_limits as b values (k, t, 1)
      on conflict (client_hash) do update set window_start = t,
        attempts = case when b.window_start = t then b.attempts + 1 else 1 end
      where b.window_start < t or b.attempts < case when length(k) = 0 then 120 else 3 end
      returning attempts into used;
    if used is null then return jsonb_build_object('status', 429); end if;
  end loop;

  linked := exists (select 1 from quran_private.parent_report_links l
    where l.iqama_hash = extensions.hmac(convert_to(iq, 'UTF8'), cfg.hash_key, 'sha256'));

  select id into existing from quran_private.parent_support_requests where iqama = iq and status = 'new' order by id desc limit 1;
  if existing is not null then
    update quran_private.parent_support_requests
       set student_name = nm, class_name = coalesce(cls, class_name), phone = coalesce(ph, phone),
           note = coalesce(nt, note), iqama_was_linked = linked, updated_at = now()
     where id = existing;
    return jsonb_build_object('status', 200, 'ref', existing, 'updated', true);
  end if;
  insert into quran_private.parent_support_requests (student_name, iqama, class_name, phone, note, iqama_was_linked)
    values (nm, iq, cls, ph, nt, linked) returning id into new_id;
  return jsonb_build_object('status', 200, 'ref', new_id, 'updated', false);
end;$$;

-- The owner's inbox.
create or replace function public.support_inbox()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare cfg quran_private.parent_report_settings%rowtype;
begin
  if not quran_private.is_support_owner() then raise exception 'هذا القسم لحساب مسؤول المنصة فقط' using errcode = '42501'; end if;
  select * into cfg from quran_private.parent_report_settings where singleton;
  return coalesce((select jsonb_agg(row order by (row->>'status') = 'done', (row->>'created_at') desc) from (
    select jsonb_build_object(
      'id', r.id, 'student_name', r.student_name, 'iqama', r.iqama, 'class_name', r.class_name, 'phone', r.phone,
      'note', r.note, 'status', r.status, 'created_at', r.created_at, 'resolved_at', r.resolved_at,
      'iqama_was_linked', r.iqama_was_linked,
      'current', (select jsonb_build_object('id', s.id, 'name', s.full_name, 'active', s.active, 'teacher', t.full_name, 'class', coalesce(s.source_class, t.class_name))
                  from quran_private.parent_report_links l join public.students s on s.id = l.student_id
                  left join public.teacher_accounts t on t.username = s.teacher_username
                  where l.iqama_hash = extensions.hmac(convert_to(r.iqama, 'UTF8'), cfg.hash_key, 'sha256')),
      'linked_student', (select s.full_name from public.students s where s.id = r.linked_student_id)
    ) as row from quran_private.parent_support_requests r
    where r.status = 'new' or r.resolved_at > now() - interval '60 days'
  ) x), '[]'::jsonb);
end;$$;

create or replace function public.support_inbox_open_count()
returns integer language sql stable security definer set search_path = '' as $$
  select case when quran_private.is_support_owner()
    then (select count(*)::integer from quran_private.parent_support_requests where status = 'new') else 0 end;
$$;

create or replace function public.support_find_students(p_query text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare q text; words text[];
begin
  if not quran_private.is_support_owner() then raise exception 'هذا القسم لحساب مسؤول المنصة فقط' using errcode = '42501'; end if;
  q := translate(btrim(coalesce(p_query, '')), 'أإآٱىة', 'اااايه');
  words := array_remove(regexp_split_to_array(regexp_replace(q, '\s+', ' ', 'g'), ' '), '');
  if coalesce(array_length(words, 1), 0) = 0 then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(x) from (
    select jsonb_build_object('id', s.id, 'name', s.full_name, 'teacher', t.full_name, 'class', coalesce(s.source_class, t.class_name),
      'linked', exists (select 1 from quran_private.parent_report_links l where l.student_id = s.id)) x
    from public.students s left join public.teacher_accounts t on t.username = s.teacher_username
    where s.active and (select bool_and(translate(replace(s.full_name, ' ', ''), 'أإآٱىة', 'اااايه') like '%' || replace(w, ' ', '') || '%') from unnest(words) w)
    order by s.full_name limit 15) y), '[]'::jsonb);
end;$$;

-- Link the request's number to a student (replacing any previous link of that number or that student),
-- then close the request. A student who moved rings is linked through the record that holds his history.
create or replace function public.support_link_student(p_request bigint, p_student uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare cfg quran_private.parent_report_settings%rowtype; req quran_private.parent_support_requests%rowtype;
  target uuid := p_student; prev uuid; h bytea; hops integer := 0;
begin
  if not quran_private.is_support_owner() then raise exception 'هذا القسم لحساب مسؤول المنصة فقط' using errcode = '42501'; end if;
  select * into req from quran_private.parent_support_requests where id = p_request for update;
  if not found then raise exception 'الطلب غير موجود'; end if;
  if not exists (select 1 from public.students where id = p_student and active) then raise exception 'اختر طالبًا نشطًا'; end if;
  select * into cfg from quran_private.parent_report_settings where singleton;
  -- Walk back from TRANSFER-<old id> records to the oldest record of the chain.
  loop
    select substring(student_code from 10)::uuid into prev from public.students
      where id = target and student_code ~ '^TRANSFER-[0-9a-f-]{36}$';
    exit when prev is null or hops >= 5;
    target := prev; hops := hops + 1;
  end loop;
  h := extensions.hmac(convert_to(req.iqama, 'UTF8'), cfg.hash_key, 'sha256');
  delete from quran_private.parent_report_links where iqama_hash = h or student_id = target;
  insert into quran_private.parent_report_links (iqama_hash, student_id) values (h, target);
  update quran_private.parent_support_requests
     set status = 'done', linked_student_id = p_student, resolved_at = now(), resolved_by = auth.uid(), updated_at = now()
   where id = p_request;
  return jsonb_build_object('ok', true);
end;$$;

create or replace function public.support_set_status(p_request bigint, p_status text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not quran_private.is_support_owner() then raise exception 'هذا القسم لحساب مسؤول المنصة فقط' using errcode = '42501'; end if;
  if p_status not in ('new', 'done') then raise exception 'حالة غير صالحة'; end if;
  update quran_private.parent_support_requests
     set status = p_status, updated_at = now(),
         resolved_at = case when p_status = 'done' then now() end,
         resolved_by = case when p_status = 'done' then auth.uid() end
   where id = p_request;
  if not found then raise exception 'الطلب غير موجود'; end if;
  return jsonb_build_object('ok', true);
end;$$;

create or replace function public.my_admin_capabilities()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('act_as_teacher', quran_private.is_acting_admin(), 'support_inbox', quran_private.is_support_owner());
$$;

revoke all on function public.submit_parent_support(text, text, text, text, text) from public;
grant execute on function public.submit_parent_support(text, text, text, text, text) to anon, authenticated;
revoke all on function public.support_inbox() from public, anon;
revoke all on function public.support_inbox_open_count() from public, anon;
revoke all on function public.support_find_students(text) from public, anon;
revoke all on function public.support_link_student(bigint, uuid) from public, anon;
revoke all on function public.support_set_status(bigint, text) from public, anon;
grant execute on function public.support_inbox(), public.support_inbox_open_count(), public.support_find_students(text),
  public.support_link_student(bigint, uuid), public.support_set_status(bigint, text) to authenticated;
revoke all on function quran_private.is_support_owner() from public, anon;

-- The platform owner's account (mr.mahmd).
insert into quran_private.support_inbox_owners (auth_user_id)
  select id from auth.users where lower(email) = 'mr.mahmd@gmail.com' on conflict do nothing;
commit;
