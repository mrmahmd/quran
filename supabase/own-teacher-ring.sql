-- «حلقتي»: an administration account that may act as a teacher (act-as-teacher.sql) can be linked to the
-- teacher account it owns. The administration dashboard then shows a «حلقتي» button that opens that
-- ring directly, and the ring shows «لوحة الإدارة» to come back: one sign-in for both accounts.
-- Opening the ring uses the same act-as-teacher path (and the same audit log), nothing new is granted.
-- The teacher account itself is unchanged and can still sign in on its own (e.g. the phone app).
-- Applied: 16 December 2026.
-- The link is set once, outside this file (the repository is public):
--   update public.admin_accounts set own_teacher_username = '<quranNN>' where lower(email) = '<owner email>';
-- Rollback: restore my_admin_capabilities from student-control-center.sql, then
--   alter table public.admin_accounts drop column own_teacher_username;
begin;

alter table public.admin_accounts
  add column if not exists own_teacher_username text references public.teacher_accounts(username);

create or replace function public.my_admin_capabilities()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('act_as_teacher', quran_private.is_acting_admin(), 'support_inbox', quran_private.is_support_owner(),
    'student_control', quran_private.is_support_owner(),
    'own_teacher', case when quran_private.is_acting_admin() then (
      select jsonb_build_object('username', t.username, 'full_name', t.full_name, 'class_name', t.class_name, 'ring_name', t.ring_name)
      from public.admin_accounts a join public.teacher_accounts t on t.username = a.own_teacher_username and t.active
      where a.auth_user_id = auth.uid() and a.active) end);
$$;
revoke all on function public.my_admin_capabilities() from public, anon;
grant execute on function public.my_admin_capabilities() to authenticated;

commit;
