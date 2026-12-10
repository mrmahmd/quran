-- Report periods (December 2026). Since 2026-12-10 the new period is called «الفترة الثالثة» (each month is a period). Applied 2026-12-09 (empty-draft fix 2026-12-10).
--
-- The first two months of a term are "الفترة الأولى" (their saved reports stay exactly as they are).
-- The third month is stored as "الفترة الثانية"; the fourth month is no longer used.
--
-- In the second period:
--  * memorization continues from the student's last point in the first period. The start is filled in
--    by the platform (quran_private.memorization_continuation) and the teacher writes where the student
--    reached. A different start needs a reason (relearn / moved / correction) and is shown to the school.
--  * revision is a list of whole surahs: {"none":false,"text":"…","surahs":[78,79,…]} (sorted, unique).
--
-- Enforcement is a trigger on monthly_entries; save_monthly is unchanged. A saved row is checked only
-- when it changes, so the one second-period report saved before this change stays readable.
-- Rollback: نسخ احتياطية/report-periods-before-2026-12-09.sql (outside the repository).
begin;

create or replace function quran_private.surah_ayat(p_surah integer) returns integer
language sql immutable set search_path='' as $$
 select (array[7,286,200,176,120,165,206,75,129,109,123,111,43,52,99,128,111,110,98,135,112,78,118,64,77,227,93,88,69,60,34,30,73,54,45,83,182,88,75,85,54,53,89,59,37,35,38,29,18,45,60,49,62,55,78,96,29,22,24,13,14,11,11,18,12,12,30,52,52,44,28,28,20,56,40,31,50,40,46,42,29,19,36,25,22,17,19,26,30,20,15,21,11,8,8,19,5,8,8,11,11,8,3,9,5,4,7,3,6,3,5,4,5,6])[p_surah];
$$;

create or replace function quran_private.surah_name(p_surah integer) returns text
language sql immutable set search_path='' as $$
 select (array['الفاتحة','البقرة','آل عمران','النساء','المائدة','الأنعام','الأعراف','الأنفال','التوبة','يونس','هود','يوسف','الرعد','إبراهيم','الحجر','النحل','الإسراء','الكهف','مريم','طه','الأنبياء','الحج','المؤمنون','النور','الفرقان','الشعراء','النمل','القصص','العنكبوت','الروم','لقمان','السجدة','الأحزاب','سبإ','فاطر','يس','الصافات','ص','الزمر','غافر','فصلت','الشورى','الزخرف','الدخان','الجاثية','الأحقاف','محمد','الفتح','الحجرات','ق','الذاريات','الطور','النجم','القمر','الرحمن','الواقعة','الحديد','المجادلة','الحشر','الممتحنة','الصف','الجمعة','المنافقون','التغابن','الطلاق','التحريم','الملك','القلم','الحاقة','المعارج','نوح','الجن','المزمل','المدثر','القيامة','الإنسان','المرسلات','النبإ','النازعات','عبس','التكوير','الانفطار','المطففين','الانشقاق','البروج','الطارق','الأعلى','الغاشية','الفجر','البلد','الشمس','الليل','الضحى','الشرح','التين','العلق','القدر','البينة','الزلزلة','العاديات','القارعة','التكاثر','العصر','الهمزة','الفيل','قريش','الماعون','الكوثر','الكافرون','النصر','المسد','الإخلاص','الفلق','الناس'])[p_surah];
$$;

-- A whole-surah revision list: numbers 1..114, ascending, no repeats.
create or replace function quran_private.valid_surah_list(p_list jsonb) returns boolean
language sql immutable set search_path='' as $$
 select case when jsonb_typeof(p_list) is distinct from 'array' or jsonb_array_length(p_list)>114 then false else not exists(
  select 1 from jsonb_array_elements(p_list) with ordinality x(v,i)
  where case when jsonb_typeof(v)<>'number' or v::text!~'^[0-9]{1,3}$' then true
   when (v::text)::integer not between 1 and 114 then true
   when i=1 then false
   when coalesce(p_list->>(i::integer-2),'')!~'^[0-9]{1,3}$' then true
   else (v::text)::integer<=(p_list->>(i::integer-2))::integer end) end;
$$;

-- 'asc' (towards An-Nas), 'desc' (towards Al-Fatiha) or null (one surah).
create or replace function quran_private.range_direction(p_range jsonb) returns text
language sql immutable set search_path='' as $$
 select case when (p_range->>'from_surah')::integer>(p_range->>'to_surah')::integer then 'desc'
  when (p_range->>'from_surah')::integer<(p_range->>'to_surah')::integer then 'asc' end;
$$;

-- The ayah after (surah, ayah). Within a surah the ayat are read forward in both directions.
create or replace function quran_private.ayah_after(p_surah integer,p_ayah integer,p_direction text) returns jsonb
language sql immutable set search_path='' as $$
 select case
  when p_ayah<quran_private.surah_ayat(p_surah) then jsonb_build_object('surah',p_surah,'ayah',p_ayah+1)
  when p_direction='asc' and p_surah<114 then jsonb_build_object('surah',p_surah+1,'ayah',1)
  when p_direction='desc' and p_surah>1 then jsonb_build_object('surah',p_surah-1,'ayah',1) end;
$$;

-- The student's records, newest first: TRANSFER-<old id> chain and student_previous_records.
create or replace function quran_private.student_history_ids(p_student uuid) returns uuid[]
language plpgsql stable security definer set search_path='' as $$
declare ids uuid[]:=array[p_student]; frontier uuid[]:=array[p_student]; found_ids uuid[]; hops integer:=0;
begin
 while hops<10 and cardinality(frontier)>0 loop
  select coalesce(array_agg(distinct x),'{}') into found_ids from (
   select substring(s.student_code from 10)::uuid x from public.students s
    where s.id=any(frontier) and s.student_code ~ '^TRANSFER-[0-9a-f-]{36}$'
   union select p.previous_id from quran_private.student_previous_records p where p.student_id=any(frontier)
  ) q where not x=any(ids);
  ids:=ids||found_ids; frontier:=found_ids; hops:=hops+1;
 end loop;
 return ids;
end;$$;

-- Where the student's second-period memorization starts.
-- state: auto (start known) · choose (finished a single surah, direction unknown: two options)
--        first (no memorization recorded in the first period) · complete (reached the end of the Quran)
create or replace function quran_private.memorization_continuation(p_student uuid,p_term uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare m0 date; m1 date; ids uuid[]; last_r jsonb; last_m date; other jsonb; dir text; s integer; a integer;
 last_point jsonb; nxt jsonb; options jsonb:='[]'; option_dir text;
begin
 select date_trunc('month',starts_on)::date into m0 from public.school_terms where id=p_term;
 if m0 is null then return null; end if;
 m1:=(m0+interval '1 month')::date;
 ids:=quran_private.student_history_ids(p_student);
 select e.memorization->'range',r.month_start into last_r,last_m
  from public.monthly_entries e join public.monthly_reports r on r.id=e.report_id
  where e.student_id=any(ids) and r.term_id=p_term and r.month_start in (m0,m1)
   and coalesce(e.memorization->>'absent','')<>'true' and e.memorization->>'none'='false'
   and jsonb_typeof(e.memorization->'range')='object'
   and quran_private.valid_monthly_amount(jsonb_build_object('none',false,'text','x','range',e.memorization->'range'))
  order by r.month_start desc,r.updated_at desc limit 1;
 if last_r is null then return jsonb_build_object('state','first'); end if;
 s:=(last_r->>'to_surah')::integer; a:=(last_r->>'to_ayah')::integer;
 last_point:=jsonb_build_object('surah',s,'ayah',a,'month',last_m);
 dir:=quran_private.range_direction(last_r);
 if dir is null then
  -- One surah in the last month: the earlier month shows the direction.
  select e.memorization->'range' into other
   from public.monthly_entries e join public.monthly_reports r on r.id=e.report_id
   where e.student_id=any(ids) and r.term_id=p_term and r.month_start in (m0,m1) and r.month_start<last_m
    and coalesce(e.memorization->>'absent','')<>'true' and e.memorization->>'none'='false'
    and jsonb_typeof(e.memorization->'range')='object'
    and quran_private.valid_monthly_amount(jsonb_build_object('none',false,'text','x','range',e.memorization->'range'))
   order by r.month_start desc,r.updated_at desc limit 1;
  if other is not null then
   dir:=coalesce(quran_private.range_direction(other),
    case when (other->>'to_surah')::integer>s then 'desc' when (other->>'to_surah')::integer<s then 'asc' end);
  end if;
 end if;
 if a<quran_private.surah_ayat(s) then
  return jsonb_build_object('state','auto','last',last_point,'direction',dir,'start',jsonb_build_object('surah',s,'ayah',a+1));
 end if;
 if dir is not null then
  nxt:=quran_private.ayah_after(s,a,dir);
  if nxt is null then return jsonb_build_object('state','complete','last',last_point,'direction',dir); end if;
  return jsonb_build_object('state','auto','last',last_point,'direction',dir,'start',nxt);
 end if;
 foreach option_dir in array array['desc','asc'] loop
  nxt:=quran_private.ayah_after(s,a,option_dir);
  if nxt is not null then options:=options||jsonb_build_array(nxt||jsonb_build_object('direction',option_dir)); end if;
 end loop;
 if jsonb_array_length(options)=1 then
  return jsonb_build_object('state','auto','last',last_point,'direction',options->0->>'direction','start',(options->0)-'direction');
 end if;
 return jsonb_build_object('state','choose','last',last_point,'options',options);
end;$$;

revoke all on function quran_private.student_history_ids(uuid) from public,anon,authenticated;
revoke all on function quran_private.memorization_continuation(uuid,uuid) from public,anon,authenticated;

-- For the teacher's page: the continuation of every active student of the ring.
create or replace function public.memorization_continuations(p_teacher text,p_term uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not quran_private.authorize_teacher(p_teacher) then raise exception 'ليس لديك صلاحية لهذه الحلقة' using errcode='42501'; end if;
 return coalesce((select jsonb_object_agg(s.id::text,quran_private.memorization_continuation(s.id,p_term))
  from public.students s where s.teacher_username=p_teacher and s.active),'{}'::jsonb);
end;$$;
revoke all on function public.memorization_continuations(text,uuid) from public,anon;
grant execute on function public.memorization_continuations(text,uuid) to authenticated;

-- A whole-surah revision is not "free text" (monthly-range-required.sql).
create or replace function quran_private.monthly_free_text(value jsonb) returns boolean
language sql immutable set search_path='' as $$
 select coalesce(value->>'none','')='false' and length(btrim(coalesce(value->>'text','')))>0
  and jsonb_typeof(value->'range') is distinct from 'object' and jsonb_typeof(value->'surahs') is distinct from 'array';
$$;

-- An empty draft card (nothing typed yet): no text and no range value.
create or replace function quran_private.amount_has_content(p_value jsonb) returns boolean
language sql immutable set search_path='' as $$
 select length(btrim(coalesce(p_value->>'text','')))>0
  or (jsonb_typeof(p_value->'range')='object' and exists(select 1 from jsonb_each(p_value->'range') x(k,v) where v<>'null'::jsonb));
$$;

create or replace function quran_private.guard_period_two_entry() returns trigger
language plpgsql security definer set search_path='' as $$
declare rep record; m0 date; old_mem jsonb; old_rev jsonb; nm text; mem jsonb:=new.memorization; rev jsonb:=new.revision;
 r jsonb; cont jsonb; src text; c jsonb; fs integer; fa integer; ts integer; ta integer; dir text; matched boolean:=false; opt jsonb;
begin
 if quran_private.control_bypass() then return new; end if;
 select x.term_id,x.month_start into rep from public.monthly_reports x where x.id=new.report_id;
 select date_trunc('month',starts_on)::date into m0 from public.school_terms where id=rep.term_id;
 if m0 is null or rep.month_start<>(m0+interval '2 months')::date then return new; end if;
 select e.memorization,e.revision into old_mem,old_rev from public.monthly_entries e where e.report_id=new.report_id and e.student_id=new.student_id;
 select full_name into nm from public.students where id=new.student_id;
 nm:=coalesce(nm,'');

 if rev is distinct from old_rev and coalesce(rev->>'absent','')<>'true' and rev->>'none'='false'
  and (jsonb_typeof(rev->'surahs')='array' or quran_private.amount_has_content(rev)) then
  if jsonb_typeof(rev->'surahs') is distinct from 'array' or not quran_private.valid_surah_list(rev->'surahs') then
   raise exception 'في الفترة الثالثة تُسجَّل المراجعة باختيار السور كاملة. راجع مراجعة الطالب: %',nm;
  end if;
  if length(btrim(rev->>'text'))>0 and jsonb_array_length(rev->'surahs')=0 then
   raise exception 'اختر سور المراجعة للطالب: %',nm;
  end if;
 end if;

 if mem is distinct from old_mem and coalesce(mem->>'absent','')<>'true' and mem->>'none'='false'
  and (mem ? 'continuation' or quran_private.amount_has_content(mem)) then
  r:=mem->'range'; cont:=mem->'continuation'; src:=cont->>'source';
  if jsonb_typeof(cont) is distinct from 'object' or src is null then
   raise exception 'بداية الحفظ في الفترة الثالثة تبدأ من آخر نقطة مسجّلة للطالب. حدّث الصفحة وأعد إدخال حفظ الطالب: %',nm;
  end if;
  fs:=nullif(r->>'from_surah','')::integer; fa:=nullif(r->>'from_ayah','')::integer;
  ts:=nullif(r->>'to_surah','')::integer; ta:=nullif(r->>'to_ayah','')::integer;
  c:=quran_private.memorization_continuation(new.student_id,rep.term_id);
  if src='auto' then
   if c->>'state'='auto' then
    matched:=fs=(c->'start'->>'surah')::integer and fa=(c->'start'->>'ayah')::integer;
    dir:=c->>'direction';
   elsif c->>'state'='choose' then
    for opt in select * from jsonb_array_elements(c->'options') loop
     if fs=(opt->>'surah')::integer and fa=(opt->>'ayah')::integer and cont->>'direction'=opt->>'direction' then matched:=true; dir:=opt->>'direction'; end if;
    end loop;
   end if;
   if not coalesce(matched,false) then
    raise exception 'بداية الحفظ لا تطابق آخر نقطة مسجّلة للطالب. حدّث الصفحة، أو اختر «البداية مختلفة» مع السبب: %',nm;
   end if;
   if dir is not null and ts is not null and ta is not null and not (
    (dir='asc' and (ts>fs or (ts=fs and ta>=fa))) or (dir='desc' and (ts<fs or (ts=fs and ta>=fa)))) then
    raise exception 'الطالب % يبدأ حفظه في الفترة الثالثة من سورة % آية % (%)، وسورة % آية % تسبق هذه البداية. اختر ما وصل إليه بعد نقطة البداية.',
     nm,quran_private.surah_name(fs),fa,case dir when 'desc' then 'من آخر المصحف إلى أوله' else 'من أول المصحف إلى آخره' end,quran_private.surah_name(ts),ta;
   end if;
  elsif src='first' then
   if coalesce(c->>'state','first') not in ('first','complete') then
    raise exception 'للطالب نقطة حفظ مسجّلة؛ ابدأ منها أو اختر سبب تغيير البداية: %',nm;
   end if;
  elsif src='manual' then
   if coalesce(cont->>'reason','') not in ('relearn','moved','correction') then
    raise exception 'اختر سبب تغيير بداية الحفظ للطالب: %',nm;
   end if;
  else
   raise exception 'بيانات بداية الحفظ غير صالحة للطالب: %',nm;
  end if;
  if fs is not null and fs=ts and ta<fa then
   raise exception 'في سورة % آية النهاية % قبل آية البداية % للطالب: %',quran_private.surah_name(fs),ta,fa,nm;
  end if;
 end if;
 return new;
end;$$;
revoke all on function quran_private.guard_period_two_entry() from public,anon,authenticated;
drop trigger if exists guard_period_two_entry on public.monthly_entries;
create trigger guard_period_two_entry before insert or update on public.monthly_entries
 for each row execute function quran_private.guard_period_two_entry();

commit;
