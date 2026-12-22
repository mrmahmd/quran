-- «لوحة الإدارة» for the teacher account that an administration account is linked to (follows own-teacher-switch.sql).
-- Answers one question for the signed-in teacher: is this account linked to an active administration account?
-- It only decides whether the button is shown. It opens nothing: without the administration session already waiting
-- on the device, the button asks for the administration account's own user name and password.
-- Applied: 22 December 2026.
-- Rollback: drop function public.has_linked_admin();
begin;
create or replace function public.has_linked_admin() returns boolean
language sql stable security definer set search_path = '' as $$
 select auth.uid() is not null and exists(select 1 from public.teacher_accounts t
   join public.admin_accounts a on a.own_teacher_username = t.username
  where t.auth_user_id = auth.uid() and t.active and a.active and a.can_act_as_teacher);
$$;
revoke all on function public.has_linked_admin() from public, anon;
grant execute on function public.has_linked_admin() to authenticated;
commit;
