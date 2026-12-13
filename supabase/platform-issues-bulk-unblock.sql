-- «فك الحظر عن طلاب هذا المعلم» in «مشاكل المنصة» (after khairkom-fourth-round.sql).
-- From any open message a teacher sent, the support owner lists that teacher's students who are blocked
-- from round 4 of Khairkom (with the earlier nominations as evidence), ticks some or all of them and lifts
-- the block in one step. The teacher gets one reply naming the students; any other open message of the
-- same teacher about one of these students is closed with the same reply. Adds functions only: no table
-- or row changes until the owner uses it.

create or replace function public.platform_issue_blocked_students(p_id bigint)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare i quran_private.platform_issues; term uuid;
begin
  if not quran_private.is_support_owner() then raise exception 'متاح لمسؤول الدعم الفني فقط' using errcode='42501'; end if;
  select * into i from quran_private.platform_issues where id=p_id;
  if not found then raise exception 'الرسالة غير موجودة'; end if;
  term := coalesce(i.term_id, (select id from public.school_terms where active order by starts_on desc nulls last limit 1));
  if term is null then raise exception 'لا يوجد فصل دراسي نشط' using errcode='23514'; end if;
  return (select coalesce(jsonb_agg(x order by x->>'full_name'), '[]'::jsonb) from (
    select jsonb_build_object('student_id', s.id, 'full_name', s.full_name, 'source_class', s.source_class,
      'prior', m.prior, 'unblocked', quran_private.khairkom_is_unblocked(term, s.id)) x
    from public.students s
    cross join lateral (select quran_private.khairkom_prior_matches(term, s.id, null) prior) m
    where s.teacher_username = i.teacher_username and s.active and jsonb_array_length(coalesce(m.prior,'[]'::jsonb)) > 0) q);
end; $$;

create or replace function public.unblock_teacher_students(p_id bigint, p_students uuid[], p_reply text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare i quran_private.platform_issues; term uuid; ids uuid[]; names text; answer text := nullif(btrim(p_reply), '');
begin
  if not quran_private.is_support_owner() then raise exception 'متاح لمسؤول الدعم الفني فقط' using errcode='42501'; end if;
  if answer is not null and char_length(answer) > 1000 then raise exception 'الرد طويل جدًا' using errcode='23514'; end if;
  select * into i from quran_private.platform_issues where id=p_id for update;
  if not found then raise exception 'الرسالة غير موجودة'; end if;
  if i.status <> 'open' then raise exception 'تم الرد على هذه الرسالة بالفعل. حدّث القائمة.' using errcode='40001'; end if;
  term := coalesce(i.term_id, (select id from public.school_terms where active order by starts_on desc nulls last limit 1));
  if term is null then raise exception 'لا يوجد فصل دراسي نشط' using errcode='23514'; end if;

  -- only this teacher's active students who are really blocked
  select array_agg(s.id order by s.full_name), string_agg(s.full_name, '، ' order by s.full_name) into ids, names
  from public.students s
  where s.id = any(coalesce(p_students, '{}')) and s.teacher_username = i.teacher_username and s.active
    and jsonb_array_length(coalesce(quran_private.khairkom_prior_matches(term, s.id, null), '[]'::jsonb)) > 0;
  if ids is null then raise exception 'اختر طالبًا محظورًا واحدًا على الأقل من طلاب المعلم' using errcode='23514'; end if;

  insert into quran_private.khairkom_unblocks(term_id, period_no, student_id, issue_id, created_by)
  select term, 4, sid, i.id, auth.uid() from unnest(ids) sid
  on conflict (term_id, period_no, student_id) do nothing;

  answer := coalesce(answer, 'تمت المراجعة: فُكّ الحظر عن ' ||
    case when cardinality(ids) = 1 then 'الطالب ' || names || '، وأصبح جاهزًا'
         else 'الطلاب (' || cardinality(ids) || '): ' || names || '، وأصبحوا جاهزين' end
    || ' للترشيح الآن في الترشيح الرابع.');

  update quran_private.platform_issues
     set status='resolved', reply=answer, teacher_seen=false, resolved_at=now(), resolved_by=auth.uid(), updated_at=now()
   where status='open' and teacher_username=i.teacher_username and (id=i.id or student_id = any(ids));

  return jsonb_build_object('saved', true, 'id', i.id, 'unblocked', cardinality(ids), 'reply', answer);
end; $$;

revoke all on function public.platform_issue_blocked_students(bigint), public.unblock_teacher_students(bigint, uuid[], text) from public, anon;
grant execute on function public.platform_issue_blocked_students(bigint), public.unblock_teacher_students(bigint, uuid[], text) to authenticated;
