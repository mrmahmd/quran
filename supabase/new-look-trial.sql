-- تجربة الشكل الجديد: مغلقة، أو لمعلمين تختارهم الإدارة، أو للجميع. والمعلم يختار الشكل ويرسل رأيه.
-- لا يمس هذا الملف أي جدول قائم، ويبدأ والتجربة مغلقة. الرجوع عنه: new-look-trial-undo.sql.
-- لا يُطبَّق على مشروع المدرسة قبل الموافقة على الإطلاق.
begin;
create table public.new_look_settings (
 id boolean primary key default true check (id),
 audience text not null default 'none' check (audience in ('none','invited','all')),
 updated_at timestamptz not null default now(),
 updated_by uuid references auth.users(id)
);
insert into public.new_look_settings(id) values(true);
create table public.new_look_teachers (
 teacher_username text primary key references public.teacher_accounts(username),
 invited boolean not null default false,
 look text not null default 'old' check (look in ('new','old')),
 rating smallint check (rating between 1 and 3),
 note text not null default '' check (length(note) <= 500),
 tried_at timestamptz,
 rated_at timestamptz,
 updated_at timestamptz not null default now()
);
alter table public.new_look_settings enable row level security;
alter table public.new_look_teachers enable row level security;
revoke all on public.new_look_settings, public.new_look_teachers from public, anon, authenticated;
grant select on public.new_look_settings, public.new_look_teachers to authenticated;
-- الإدارة وحدها تقرأ القائمة والآراء؛ المعلم يسأل new_look_allowed عن نفسه فقط.
create policy new_look_settings_read on public.new_look_settings for select to authenticated using (
 exists(select 1 from public.admin_accounts a where a.auth_user_id = (select auth.uid()) and a.active));
create policy new_look_teachers_read on public.new_look_teachers for select to authenticated using (
 exists(select 1 from public.admin_accounts a where a.auth_user_id = (select auth.uid()) and a.active));

create function public.new_look_allowed() returns boolean
language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.teacher_accounts t cross join public.new_look_settings s
  where t.auth_user_id = auth.uid() and t.active and (s.audience = 'all' or s.audience = 'invited'
   and exists(select 1 from public.new_look_teachers n where n.teacher_username = t.username and n.invited)));
$$;

create function public.set_new_look_audience(p_audience text) returns text
language plpgsql security definer set search_path = '' as $$
begin
 if auth.uid() is null or not exists(select 1 from public.admin_accounts where auth_user_id = auth.uid() and active) then
  raise exception 'إدارة المدرسة فقط تفتح تجربة الشكل الجديد أو تغلقها' using errcode = '42501';
 end if;
 if p_audience is null or p_audience not in ('none','invited','all') then raise exception 'حدد من تُفتح له التجربة'; end if;
 update public.new_look_settings set audience = p_audience, updated_at = now(), updated_by = auth.uid() where id;
 return p_audience;
end $$;

create function public.set_new_look_invited(p_teacher text, p_invited boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
 if auth.uid() is null or not exists(select 1 from public.admin_accounts where auth_user_id = auth.uid() and active) then
  raise exception 'إدارة المدرسة فقط تدعو المعلمين إلى التجربة' using errcode = '42501';
 end if;
 if p_invited is null or not exists(select 1 from public.teacher_accounts where username = p_teacher and active) then raise exception 'اختر معلمًا نشطًا'; end if;
 insert into public.new_look_teachers(teacher_username, invited) values(p_teacher, p_invited)
 on conflict (teacher_username) do update set invited = excluded.invited, updated_at = now();
 return p_invited;
end $$;

create function public.save_new_look(p_look text, p_rating smallint default null, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare me text; opinion boolean;
begin
 select username into me from public.teacher_accounts where auth_user_id = auth.uid() and active;
 if me is null then raise exception 'الاختيار متاح للمعلمين فقط' using errcode = '42501'; end if;
 if p_look is null or p_look not in ('new','old') then raise exception 'اختر أحد الشكلين'; end if;
 if p_look = 'new' and not public.new_look_allowed() then raise exception 'تجربة الشكل الجديد مغلقة الآن' using errcode = '42501'; end if;
 if p_rating is not null and p_rating not between 1 and 3 then raise exception 'اختر رأيك'; end if;
 if length(coalesce(p_note, '')) > 500 then raise exception 'الملاحظة أطول من ٥٠٠ حرف'; end if;
 opinion := p_rating is not null or btrim(coalesce(p_note, '')) <> '';
 insert into public.new_look_teachers as n(teacher_username, look, rating, note, tried_at, rated_at)
 values(me, p_look, p_rating, btrim(coalesce(p_note, '')), case when p_look = 'new' then now() end, case when opinion then now() end)
 on conflict (teacher_username) do update set look = excluded.look, rating = coalesce(excluded.rating, n.rating),
  note = case when p_note is null then n.note else excluded.note end, tried_at = coalesce(n.tried_at, excluded.tried_at),
  rated_at = coalesce(excluded.rated_at, n.rated_at), updated_at = now();
end $$;
revoke all on function public.new_look_allowed(), public.set_new_look_audience(text), public.set_new_look_invited(text, boolean), public.save_new_look(text, smallint, text) from public, anon;
grant execute on function public.new_look_allowed(), public.set_new_look_audience(text), public.set_new_look_invited(text, boolean), public.save_new_look(text, smallint, text) to authenticated;
commit;
