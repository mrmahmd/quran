-- Verify «مستوى الطالب» (student-levels.sql): periods, saving, the struggling note, the closed period,
-- versions and ring isolation; then roll everything back.
rollback;
begin;
create temporary table level_ids as select
 (select auth_user_id from public.admin_accounts where active and auth_user_id is not null order by created_at limit 1) as admin_user,
 (select auth_user_id from public.teacher_accounts where username = 'quran06' and active) as teacher_user,
 (select id from public.school_terms where active order by starts_on desc limit 1) as term_id,
 (select array_agg(id order by full_name) from (select id, full_name from public.students where teacher_username = 'quran06' and active order by full_name limit 3) s) as own,
 (select id from public.students where teacher_username = 'quran01' and active order by full_name limit 1) as other,
 null::uuid as period_id;
grant select, update on level_ids to authenticated;

-- Administration creates the period.
select set_config('request.jwt.claim.sub', (select admin_user::text from level_ids), true);
set local role authenticated;
update level_ids set period_id = (public.save_level_period(null, term_id, 'اختبار الفترة', '2026-09-27', '2026-11-30', true)->>'id')::uuid;
reset role;

-- The teacher saves his ring.
select set_config('request.jwt.claim.sub', (select teacher_user::text from level_ids), true);
set local role authenticated;
do $$
declare ids level_ids; sheet jsonb; failed boolean;
begin
 select * into ids from level_ids;
 if ids.period_id is null or ids.own is null or array_length(ids.own, 1) < 3 then raise exception 'Missing test data'; end if;
 sheet := public.save_student_levels('quran06', ids.period_id, jsonb_build_array(
   jsonb_build_object('student_id', ids.own[1], 'level', 'excellent', 'note', ''),
   jsonb_build_object('student_id', ids.own[2], 'level', 'average', 'note', '')), 0);
 if (sheet->>'version')::int <> 1 then raise exception 'First save should give version 1'; end if;
 if (select count(*) from public.student_levels where period_id = ids.period_id) <> 2 then raise exception 'Saved levels not readable by the teacher'; end if;

 failed := false;
 begin perform public.save_student_levels('quran06', ids.period_id, jsonb_build_array(jsonb_build_object('student_id', ids.own[3], 'level', 'struggling', 'note', '  ')), 1);
 exception when others then failed := true; end;
 if not failed then raise exception 'Struggling without a note was accepted'; end if;

 sheet := public.save_student_levels('quran06', ids.period_id, jsonb_build_array(jsonb_build_object('student_id', ids.own[3], 'level', 'struggling', 'note', 'غياب متكرر')), 1);
 if (sheet->>'version')::int <> 2 then raise exception 'Second save should give version 2'; end if;

 failed := false;
 begin perform public.save_student_levels('quran06', ids.period_id, jsonb_build_array(jsonb_build_object('student_id', ids.own[1], 'level', 'average', 'note', '')), 1);
 exception when others then failed := true; end;
 if not failed then raise exception 'A stale version was accepted'; end if;

 failed := false;
 begin perform public.save_student_levels('quran06', ids.period_id, jsonb_build_array(jsonb_build_object('student_id', ids.other, 'level', 'excellent', 'note', '')), 2);
 exception when others then failed := true; end;
 if not failed then raise exception 'A student of another ring was accepted'; end if;

 failed := false;
 begin perform public.save_student_levels('quran01', ids.period_id, jsonb_build_array(jsonb_build_object('student_id', ids.other, 'level', 'excellent', 'note', '')), 0);
 exception when others then failed := true; end;
 if not failed then raise exception 'A teacher saved another ring'; end if;

 failed := false;
 begin perform public.save_level_period(null, ids.term_id, 'فترة من معلم', '2026-09-27', '2026-11-30', true);
 exception when others then failed := true; end;
 if not failed then raise exception 'A teacher created a period'; end if;

 -- Clearing a rating removes it.
 sheet := public.save_student_levels('quran06', ids.period_id, jsonb_build_array(jsonb_build_object('student_id', ids.own[2], 'level', null, 'note', '')), 2);
 if exists(select 1 from public.student_levels where period_id = ids.period_id and student_id = ids.own[2]) then raise exception 'Cleared rating still saved'; end if;
end;$$;
reset role;

-- The administration closes the period: the teacher can no longer save, the administration still can.
select set_config('request.jwt.claim.sub', (select admin_user::text from level_ids), true);
set local role authenticated;
select public.save_level_period(period_id, term_id, 'اختبار الفترة', '2026-09-27', '2026-11-30', false) from level_ids;
reset role;
select set_config('request.jwt.claim.sub', (select teacher_user::text from level_ids), true);
set local role authenticated;
do $$
declare ids level_ids; failed boolean := false;
begin
 select * into ids from level_ids;
 begin perform public.save_student_levels('quran06', ids.period_id, jsonb_build_array(jsonb_build_object('student_id', ids.own[1], 'level', 'average', 'note', '')), 3);
 exception when others then failed := true; end;
 if not failed then raise exception 'Saved into a closed period'; end if;
end;$$;
reset role;

-- Another teacher cannot read this ring's ratings.
select set_config('request.jwt.claim.sub', (select auth_user_id::text from public.teacher_accounts where username = 'quran01'), true);
set local role authenticated;
do $$begin
 if exists(select 1 from public.student_levels) then raise exception 'Another ring''s ratings are visible'; end if;
end;$$;
reset role;
rollback;
