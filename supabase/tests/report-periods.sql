-- Run on the installed project after report-periods.sql. Every change is rolled back.
begin;
create temp table period_test_results(name text, ok boolean, detail text);
do $$
declare t uuid; m2 date; st record; c jsonb; rep uuid; nxt jsonb; behind integer; mem jsonb; msg text;
 bad_surah integer; other_teacher text;
begin
 select id,(date_trunc('month',starts_on)+interval '2 months')::date into t,m2 from public.school_terms where active;
 -- A student going towards Al-Fatiha whose next start is the first ayah of a surah below 114.
 select s.id,s.teacher_username,s.full_name into st from public.students s
  where s.active and quran_private.memorization_continuation(s.id,t)->>'direction'='desc'
   and (quran_private.memorization_continuation(s.id,t)->'start'->>'ayah')::integer=1
   and (quran_private.memorization_continuation(s.id,t)->'start'->>'surah')::integer<110
   and not exists(select 1 from public.monthly_reports r where r.teacher_username=s.teacher_username and r.term_id=t and r.month_start=m2)
  limit 1;
 if st.id is null then raise exception 'No suitable student'; end if;
 c:=quran_private.memorization_continuation(st.id,t);
 nxt:=c->'start';
 behind:=(nxt->>'surah')::integer+2; -- two surahs behind the start, in a descending student
 insert into public.monthly_workflow_access(term_id,month_start,is_open) values(t,m2,true)
  on conflict(term_id,month_start) do update set is_open=true;
 insert into public.monthly_reports(teacher_username,term_id,month_start) values(st.teacher_username,t,m2) returning id into rep;

 mem:=jsonb_build_object('none',false,'text','x','range',jsonb_build_object('from_surah',(nxt->>'surah')::integer,'from_ayah',1,'to_surah',(nxt->>'surah')::integer-1,'to_ayah',1),
  'continuation',jsonb_build_object('source','auto','direction','desc','previous',c->'last'));
 insert into public.monthly_entries(report_id,teacher_username,student_id,memorization,revision,note)
  values(rep,st.teacher_username,st.id,mem,'{"none":false,"text":"سور: الناس","surahs":[114]}','');
 insert into period_test_results values('auto start, reached forward, surah revision',true,'');

 begin
  update public.monthly_entries set memorization=jsonb_set(mem,'{range,to_surah}',to_jsonb(behind)) where report_id=rep and student_id=st.id;
  insert into period_test_results values('reached behind the start is refused',false,'accepted');
 exception when others then
  get stacked diagnostics msg=message_text;
  insert into period_test_results values('reached behind the start is refused',position('تسبق هذه البداية' in msg)>0 and position(quran_private.surah_name(behind) in msg)>0,msg);
 end;

 begin
  update public.monthly_entries set memorization=jsonb_set(mem,'{range,from_surah}',to_jsonb((nxt->>'surah')::integer-1)) where report_id=rep and student_id=st.id;
  insert into period_test_results values('auto start must match the first period',false,'accepted');
 exception when others then
  get stacked diagnostics msg=message_text;
  insert into period_test_results values('auto start must match the first period',position('لا تطابق آخر نقطة' in msg)>0,msg);
 end;

 begin
  update public.monthly_entries set memorization=mem-'continuation' where report_id=rep and student_id=st.id;
  insert into period_test_results values('memorization without continuation is refused',false,'accepted');
 exception when others then
  get stacked diagnostics msg=message_text;
  insert into period_test_results values('memorization without continuation is refused',position('آخر نقطة في الفترة الأولى' in msg)>0,msg);
 end;

 begin
  update public.monthly_entries set memorization=jsonb_set(mem,'{continuation}','{"source":"first"}') where report_id=rep and student_id=st.id;
  insert into period_test_results values('"first" is refused for a student with a point',false,'accepted');
 exception when others then
  get stacked diagnostics msg=message_text;
  insert into period_test_results values('"first" is refused for a student with a point',position('نقطة حفظ في الفترة الأولى' in msg)>0,msg);
 end;

 begin
  update public.monthly_entries set memorization=jsonb_set(mem,'{continuation}','{"source":"manual"}') where report_id=rep and student_id=st.id;
  insert into period_test_results values('manual start without a reason is refused',false,'accepted');
 exception when others then
  get stacked diagnostics msg=message_text;
  insert into period_test_results values('manual start without a reason is refused',position('سبب' in msg)>0,msg);
 end;

 update public.monthly_entries set memorization=jsonb_set(jsonb_set(mem,'{continuation}','{"source":"manual","reason":"relearn"}'),'{range,to_surah}',to_jsonb(behind))
  where report_id=rep and student_id=st.id;
 insert into period_test_results values('manual start with a reason is accepted',true,'');

 begin
  update public.monthly_entries set revision='{"none":false,"text":"من سورة الناس آية 1 إلى سورة الناس آية 6","range":{"from_surah":114,"from_ayah":1,"to_surah":114,"to_ayah":6}}' where report_id=rep and student_id=st.id;
  insert into period_test_results values('revision with ayat is refused',false,'accepted');
 exception when others then
  get stacked diagnostics msg=message_text;
  insert into period_test_results values('revision with ayat is refused',position('باختيار السور' in msg)>0,msg);
 end;

 begin
  update public.monthly_entries set revision='{"none":false,"text":"x","surahs":[3,2]}' where report_id=rep and student_id=st.id;
  insert into period_test_results values('unsorted surah list is refused',false,'accepted');
 exception when others then
  insert into period_test_results values('unsorted surah list is refused',true,'');
 end;

 update public.monthly_entries set revision='{"none":true,"text":"","absent":true}',memorization='{"none":true,"text":"","absent":true}' where report_id=rep and student_id=st.id;
 insert into period_test_results values('absence is accepted',true,'');

 -- A row saved before the rule stays as it is when it is written again unchanged.
 update public.monthly_entries e set note=e.note from public.monthly_reports r
  where r.id=e.report_id and r.term_id=t and r.month_start=m2 and r.id<>rep;
 insert into period_test_results values('unchanged rows saved before the rule are kept',true,'');

 -- The first-period months are not checked by the second-period rule.
 update public.monthly_entries e set revision=e.revision from public.monthly_reports r
  where r.id=e.report_id and r.term_id=t and r.month_start<m2;
 insert into period_test_results values('first-period rows are untouched by the rule',true,'');
end;$$;
select name, ok, left(detail,160) detail from period_test_results;
rollback;
