-- One administration account (flag can_act_as_teacher) may open any teacher's dashboard and work in it,
-- and may set a new password for a teacher (edge function teacher-password). Every opening and every
-- password change is recorded in quran_private.admin_audit.
-- Saving on behalf of a teacher (authorize_teacher) is now limited to that account; the other
-- administration accounts keep everything else (they never saved teacher data from their dashboard).
-- Applied: 3 December 2026.
-- The flag is set once, outside this file (the repository is public):
--   update public.admin_accounts set can_act_as_teacher = true where lower(email) = '<owner email>';
begin;

alter table public.admin_accounts add column can_act_as_teacher boolean not null default false;

create function quran_private.is_acting_admin() returns boolean
language sql stable security definer set search_path = '' as $$
 select auth.uid() is not null and exists(select 1 from public.admin_accounts
   where auth_user_id = auth.uid() and active and can_act_as_teacher);
$$;
revoke all on function quran_private.is_acting_admin() from public, anon;
grant execute on function quran_private.is_acting_admin() to authenticated;

-- The ring's teacher, or the administration account allowed to act as a teacher.
create or replace function quran_private.authorize_teacher(p_teacher text) returns boolean
language sql stable set search_path = '' as $$
 select auth.uid() is not null and (
  exists(select 1 from public.teacher_accounts where username = p_teacher and auth_user_id = auth.uid() and active)
  or quran_private.is_acting_admin());
$$;

-- Khairkom nominations: also the acting administration.
do $$
declare def text := pg_get_functiondef('quran_private.save_khairkom_nominations_period(integer,text,uuid,jsonb,integer)'::regprocedure);
 old text := 'if auth.uid() is null or not exists(select 1 from public.teacher_accounts t where t.username=p_teacher and t.auth_user_id=auth.uid() and t.active) then';
 new text := 'if auth.uid() is null or not (exists(select 1 from public.teacher_accounts t where t.username=p_teacher and t.auth_user_id=auth.uid() and t.active) or quran_private.is_acting_admin()) then';
begin
 if position(old in def) = 0 then raise exception 'save_khairkom_nominations_period changed; review before applying'; end if;
 execute replace(def, old, new);
end;$$;

-- Mohamed al-Nimr's weekly report: also the acting administration.
create policy nimr_weekly_report_acting_admin on public.nimr_weekly_reports for all to authenticated
 using ((select quran_private.is_acting_admin()))
 with check ((select quran_private.is_acting_admin()) and exists(select 1 from public.school_terms t
   where t.id = nimr_weekly_reports.term_id and nimr_weekly_reports.week_start <= t.ends_on and nimr_weekly_reports.week_start + 6 >= t.starts_on));

create table quran_private.admin_audit (
 id bigint generated always as identity primary key,
 at timestamptz not null default now(),
 admin_user uuid not null,
 action text not null check (action in ('open_teacher_dashboard', 'set_teacher_password')),
 teacher_username text not null references public.teacher_accounts(username)
);
revoke all on quran_private.admin_audit from public, anon, authenticated;

create function public.my_admin_capabilities() returns jsonb
language sql stable security definer set search_path = '' as $$
 select jsonb_build_object('act_as_teacher', quran_private.is_acting_admin());
$$;
revoke all on function public.my_admin_capabilities() from public, anon;
grant execute on function public.my_admin_capabilities() to authenticated;

create function public.log_teacher_dashboard_open(p_teacher text) returns void
language plpgsql security definer set search_path = '' as $$
begin
 if not quran_private.is_acting_admin() then raise exception 'هذه الصلاحية لحساب الإدارة المخوّل فقط' using errcode = '42501'; end if;
 if not exists(select 1 from public.teacher_accounts where username = p_teacher and active) then raise exception 'المعلم غير نشط'; end if;
 insert into quran_private.admin_audit(admin_user, action, teacher_username) values (auth.uid(), 'open_teacher_dashboard', p_teacher);
end;$$;
revoke all on function public.log_teacher_dashboard_open(text) from public, anon;
grant execute on function public.log_teacher_dashboard_open(text) to authenticated;

-- Called only by the edge function (service role) after a password change.
create function public.record_teacher_password_change(p_admin uuid, p_teacher text) returns void
language sql security definer set search_path = '' as $$
 insert into quran_private.admin_audit(admin_user, action, teacher_username) values (p_admin, 'set_teacher_password', p_teacher);
$$;
revoke all on function public.record_teacher_password_change(uuid, text) from public, anon, authenticated;
grant execute on function public.record_teacher_password_change(uuid, text) to service_role;

create function public.teacher_access_log(p_limit integer default 50)
returns table(at timestamptz, action text, teacher_username text, teacher_name text)
language plpgsql stable security definer set search_path = '' as $$
begin
 if not quran_private.is_acting_admin() then raise exception 'هذه الصلاحية لحساب الإدارة المخوّل فقط' using errcode = '42501'; end if;
 return query select a.at, a.action, a.teacher_username, t.full_name from quran_private.admin_audit a
  join public.teacher_accounts t on t.username = a.teacher_username
  order by a.at desc limit least(greatest(coalesce(p_limit, 50), 1), 200);
end;$$;
revoke all on function public.teacher_access_log(integer) from public, anon;
grant execute on function public.teacher_access_log(integer) to authenticated;

commit;
