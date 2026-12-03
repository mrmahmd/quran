-- Verify act-as-teacher.sql: only the flagged administration account acts for a teacher and reads the log;
-- another administration account and a teacher are refused. Rolls back.
rollback;
begin;
create temporary table act_ids as select
 (select auth_user_id from public.admin_accounts where can_act_as_teacher and active and auth_user_id is not null limit 1) as owner_user,
 (select auth_user_id from public.admin_accounts where active and not can_act_as_teacher and auth_user_id is not null limit 1) as other_admin,
 (select auth_user_id from public.teacher_accounts where username = 'quran06' and active) as teacher_user;
grant select on act_ids to authenticated;
do $$begin if exists(select 1 from act_ids where owner_user is null or teacher_user is null) then raise exception 'Missing test accounts'; end if; end;$$;

select set_config('request.jwt.claim.sub', (select owner_user::text from act_ids), true);
do $$begin if not quran_private.authorize_teacher('quran06') then raise exception 'Owner cannot act for a teacher'; end if; end;$$;
set local role authenticated;
do $$declare n int; before int; begin
 if not (public.my_admin_capabilities()->>'act_as_teacher')::boolean then raise exception 'Owner capability missing'; end if;
 select count(*) into before from public.teacher_access_log(200);
 perform public.log_teacher_dashboard_open('quran06');
 select count(*) into n from public.teacher_access_log(200);
 if n <> least(before + 1, 200) then raise exception 'Opening not logged'; end if;
 begin perform public.record_teacher_password_change(auth.uid(), 'quran06'); raise exception 'Password log callable by a user';
 exception when insufficient_privilege then null; end;
end;$$;
reset role;

select set_config('request.jwt.claim.sub', (select other_admin::text from act_ids), true);
do $$begin
 if (select other_admin from act_ids) is not null and quran_private.authorize_teacher('quran06') then raise exception 'Another administration account acts for a teacher'; end if;
end;$$;
set local role authenticated;
do $$declare failed boolean := false; begin
 if (select other_admin from act_ids) is null then return; end if;
 if (public.my_admin_capabilities()->>'act_as_teacher')::boolean then raise exception 'Another administration account has the capability'; end if;
 begin perform public.log_teacher_dashboard_open('quran06'); exception when others then failed := true; end;
 if not failed then raise exception 'Another administration account logged an opening'; end if;
end;$$;
reset role;

select set_config('request.jwt.claim.sub', (select teacher_user::text from act_ids), true);
do $$begin
 if not quran_private.authorize_teacher('quran06') then raise exception 'Teacher refused on his own ring'; end if;
 if quran_private.authorize_teacher('quran01') then raise exception 'Teacher accepted on another ring'; end if;
end;$$;
set local role authenticated;
do $$declare failed boolean := false; begin
 begin perform * from public.teacher_access_log(10); exception when others then failed := true; end;
 if not failed then raise exception 'A teacher read the log'; end if;
end;$$;
reset role;
rollback;
