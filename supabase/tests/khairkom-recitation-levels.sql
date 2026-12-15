-- Run inside a transaction after khairkom-recitation-levels.sql, then roll back.
do $test$
declare t uuid:=gen_random_uuid(); s_recite uuid:=gen_random_uuid(); s_memo uuid:=gen_random_uuid();
  owner_name text; owner_uid uuid; other_name text; other_uid uuid; admin_uid uuid;
  saved jsonb; data jsonb; before_row jsonb; after_row jsonb; set_version integer; rejected boolean;
  payload jsonb;
begin
 select username,auth_user_id into owner_name,owner_uid from public.teacher_accounts where active and auth_user_id is not null order by username limit 1;
 select username,auth_user_id into other_name,other_uid from public.teacher_accounts where active and auth_user_id is not null and username<>owner_name order by username limit 1;
 select auth_user_id into admin_uid from public.admin_accounts where active and auth_user_id is not null limit 1;
 perform set_config('request.jwt.claim.sub','',true);
 insert into public.school_terms(id,name,starts_on,ends_on,active,khairkom_fourth_round_open)
   values(t,'TEST KHAIRKOM LEVELS - ROLLBACK',current_date-14,current_date+30,true,true);
 insert into public.students(id,teacher_username,full_name,active) values
   (s_recite,owner_name,'TEST RECITATION NOMINEE',true),(s_memo,owner_name,'TEST MEMORIZATION NOMINEE',true);

 perform set_config('request.jwt.claim.sub',owner_uid::text,true);
 execute 'set local role authenticated';
 -- Round 4 open: a recitation nominee needs a level.
 rejected:=false; begin
   perform public.save_khairkom_nominations_period(4,owner_name,t,jsonb_build_array(
     jsonb_build_object('student_id',s_recite,'nomination_type','recitation','identity_number','1234567801','test_parts','[]'::jsonb)),0);
 exception when others then rejected:=true; end;
 if not rejected then raise exception 'Recitation without a level accepted'; end if;
 payload:=jsonb_build_array(
   jsonb_build_object('student_id',s_recite,'nomination_type','recitation','identity_number','1234567801','test_parts','[]'::jsonb,'recitation_level',3),
   jsonb_build_object('student_id',s_memo,'nomination_type','memorization','identity_number','1234567802','test_parts',jsonb_build_array(30),'recitation_level',5));
 saved:=public.save_khairkom_nominations_period(4,owner_name,t,payload,0);
 if (select recitation_level from public.khairkom_nominations where set_id=(saved->>'id')::uuid and student_id=s_recite)<>3 then raise exception 'Level not saved'; end if;
 if (select recitation_level from public.khairkom_nominations where set_id=(saved->>'id')::uuid and student_id=s_memo) is not null then raise exception 'Memorization kept a level'; end if;
 execute 'reset role';

 -- Round 4 closed, level window closed: the teacher cannot write.
 update public.school_terms set khairkom_fourth_round_open=false where id=t;
 perform set_config('request.jwt.claim.sub',owner_uid::text,true);
 execute 'set local role authenticated';
 rejected:=false; begin
   perform public.save_khairkom_recitation_levels(t,owner_name,jsonb_build_array(jsonb_build_object('student_id',s_recite,'level',7)));
 exception when insufficient_privilege then rejected:=true; end;
 if not rejected then raise exception 'Level written while the window is closed'; end if;
 execute 'reset role';

 -- Level window open, round 4 still closed: level only.
 update public.school_terms set khairkom_recitation_levels_open=true where id=t;
 select to_jsonb(n) into before_row from public.khairkom_nominations n where set_id=(saved->>'id')::uuid and student_id=s_recite;
 select version into set_version from public.khairkom_nomination_sets where id=(saved->>'id')::uuid;
 perform set_config('request.jwt.claim.sub',owner_uid::text,true);
 execute 'set local role authenticated';
 data:=public.save_khairkom_recitation_levels(t,owner_name,jsonb_build_array(jsonb_build_object('student_id',s_recite,'level',7)));
 if (data->>'changed')::integer<>1 then raise exception 'Level change not counted'; end if;
 rejected:=false; begin
   perform public.save_khairkom_recitation_levels(t,owner_name,jsonb_build_array(jsonb_build_object('student_id',s_recite,'level',15)));
 exception when check_violation then rejected:=true; end;
 if not rejected then raise exception 'Level 15 accepted'; end if;
 rejected:=false; begin
   perform public.save_khairkom_recitation_levels(t,owner_name,jsonb_build_array(jsonb_build_object('student_id',s_memo,'level',2)));
 exception when check_violation then rejected:=true; end;
 if not rejected then raise exception 'Level set on a memorization nominee'; end if;
 rejected:=false; begin
   perform public.save_khairkom_nominations_period(4,owner_name,t,payload,set_version);
 exception when others then rejected:=true; end;
 if not rejected then raise exception 'Closed round 4 accepted a full save'; end if;
 execute 'reset role';
 select to_jsonb(n) into after_row from public.khairkom_nominations n where set_id=(saved->>'id')::uuid and student_id=s_recite;
 if (before_row - 'recitation_level' - 'updated_at')<>(after_row - 'recitation_level' - 'updated_at') or (after_row->>'recitation_level')::integer<>7 then
   raise exception 'Level window changed more than the level';
 end if;
 if (select version from public.khairkom_nomination_sets where id=(saved->>'id')::uuid)<>set_version then raise exception 'Set version changed'; end if;

 -- Another teacher cannot write this ring.
 perform set_config('request.jwt.claim.sub',other_uid::text,true);
 execute 'set local role authenticated';
 rejected:=false; begin
   perform public.save_khairkom_recitation_levels(t,owner_name,jsonb_build_array(jsonb_build_object('student_id',s_recite,'level',4)));
 exception when insufficient_privilege then rejected:=true; end;
 if not rejected then raise exception 'Cross teacher level write accepted'; end if;
 rejected:=false; begin perform public.set_khairkom_recitation_levels_open(t,false); exception when insufficient_privilege then rejected:=true; end;
 if not rejected then raise exception 'Teacher toggled the level window'; end if;
 execute 'reset role';

 -- The administration writes at any time; the log keeps both changes; the report carries the level.
 update public.school_terms set khairkom_recitation_levels_open=false where id=t;
 perform set_config('request.jwt.claim.sub',admin_uid::text,true);
 execute 'set local role authenticated';
 perform public.save_khairkom_recitation_levels(t,owner_name,jsonb_build_array(jsonb_build_object('student_id',s_recite,'level',9)));
 data:=public.khairkom_report_snapshot_period(4,t);
 if not exists(select 1 from jsonb_array_elements(data->'rows') r where r->>'student_id'=s_recite::text and r->>'recitation_level'='9') then
   raise exception 'Report has no level';
 end if;
 if public.set_khairkom_recitation_levels_open(t,true) is not true then raise exception 'Admin toggle failed'; end if;
 execute 'reset role';
 if (select count(*) from quran_private.khairkom_recitation_level_log where set_id=(saved->>'id')::uuid)<>2 then raise exception 'Level log incomplete'; end if;
 if not (select by_admin from quran_private.khairkom_recitation_level_log where set_id=(saved->>'id')::uuid order by id desc limit 1) then raise exception 'Admin change not marked'; end if;
 if has_function_privilege('anon','public.save_khairkom_recitation_levels(uuid,text,jsonb)','EXECUTE') then raise exception 'Anonymous access exposed'; end if;
 perform set_config('request.jwt.claim.sub','',true);
 raise notice 'khairkom-recitation-levels: all checks passed';
end;
$test$;
