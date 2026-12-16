-- «حلقتي» as the real teacher identity (follows own-teacher-ring.sql).
-- The edge function school-account (action switch_own_teacher) receives the administration account's
-- own access token, and calls this function with the user id that Auth verified. It returns the linked
-- teacher account only when that administration account is active, may act as a teacher
-- (can_act_as_teacher) and is linked to an active quranNN account; every switch is written to
-- quran_private.admin_audit. Only the service role may call it. One direction only: nothing lets a
-- teacher session reach the administration account.
-- Applied: 16 December 2026.
-- Rollback: drop function public.begin_own_teacher_switch(uuid); and restore the check below without
--   'switch_to_own_teacher' (after deleting those audit rows).
begin;

alter table quran_private.admin_audit drop constraint admin_audit_action_check;
alter table quran_private.admin_audit add constraint admin_audit_action_check
  check (action = any (array['open_teacher_dashboard','set_teacher_password','switch_to_own_teacher']));

create or replace function public.begin_own_teacher_switch(p_admin uuid)
returns table(username text, auth_user_id uuid)
language plpgsql security definer set search_path = '' as $$
declare t record;
begin
  select tt.username, tt.auth_user_id into t
    from public.admin_accounts a
    join public.teacher_accounts tt on tt.username = a.own_teacher_username
   where a.auth_user_id = p_admin and a.active and a.can_act_as_teacher
     and tt.active and tt.auth_user_id is not null and tt.username ~ '^quran[0-9]{2}$';
  if not found then return; end if;
  insert into quran_private.admin_audit(admin_user, action, teacher_username) values (p_admin, 'switch_to_own_teacher', t.username);
  return query select t.username, t.auth_user_id;
end;$$;
revoke all on function public.begin_own_teacher_switch(uuid) from public, anon, authenticated;
grant execute on function public.begin_own_teacher_switch(uuid) to service_role;

commit;
