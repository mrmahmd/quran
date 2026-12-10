-- Reasons for "حذف من الحلقة" requests (applied 2026-12-10).
--  * The teacher must give a reason: other_ring (moved to another ring) · left_school · mistake (added by
--    mistake / duplicate) · other (text required). An optional note is kept with every reason.
--  * The administrator sees the reason. For other_ring, approval asks which teacher's ring receives the
--    student and TRANSFERS him (same rule as control_transfer_students: a student with history keeps his
--    old record archived with the old teacher, and a new TRANSFER-<old id> record starts in the new ring,
--    so the old teacher keeps his achievement and the parent report shows the whole journey).
--    The administrator may instead choose "archive only" (p_archive_only) when the new ring is unknown.
--  * Every transfer is written to quran_private.student_control_log.
-- Requests sent before this change have no reason and are decided as before (archive).
-- Rollback: «نسخ احتياطية/roster-requests-before-reasons-2026-12-10.sql» (outside the repository).
begin;

alter table public.roster_change_requests
 add column if not exists reason text check (reason in ('other_ring','left_school','mistake','other')),
 add column if not exists reason_note text not null default '' check (length(reason_note)<=300),
 add column if not exists transfer_to text references public.teacher_accounts(username);

drop function if exists public.request_roster_status(uuid,boolean);
drop function if exists quran_private.request_roster_status(uuid,boolean);
drop function if exists public.decide_roster_request(uuid,boolean,text);
drop function if exists quran_private.decide_roster_request(uuid,boolean,text);

create function quran_private.request_roster_status(p_student uuid,p_active boolean,p_reason text default null,p_reason_note text default '') returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor public.teacher_accounts; student public.students; req public.roster_change_requests;
 rsn text:=nullif(btrim(coalesce(p_reason,'')),''); note text:=btrim(coalesce(p_reason_note,''));
begin
 select * into actor from public.teacher_accounts where auth_user_id=auth.uid() and active for share;
 if not found or auth.uid() is null then raise exception 'الحساب غير متاح' using errcode='42501'; end if;
 select * into student from public.students where id=p_student for update;
 if not found or (student.teacher_username<>actor.username and not quran_private.is_roster_manager()) then raise exception 'ليس لديك صلاحية لهذا الطالب' using errcode='42501'; end if;
 if p_active is null or p_active=student.active then raise exception 'حالة الطالب تغيرت؛ حدّث القائمة' using errcode='23514'; end if;
 if not exists(select 1 from public.teacher_accounts where username=student.teacher_username and active) then raise exception 'المعلم غير نشط' using errcode='23514'; end if;
 if length(note)>300 then raise exception 'سبب الحذف أطول من ٣٠٠ حرف' using errcode='23514'; end if;
 if p_active then rsn:=null; note:='';
 else
  if rsn is null then raise exception 'اختر سبب حذف الطالب. إذا لم تظهر الأسباب حدّث الصفحة.' using errcode='23514'; end if;
  if rsn not in ('other_ring','left_school','mistake','other') then raise exception 'سبب الحذف غير معروف' using errcode='23514'; end if;
  if rsn='other' and note='' then raise exception 'اكتب سبب حذف الطالب' using errcode='23514'; end if;
 end if;
 insert into public.roster_change_requests(teacher_username,requested_by,kind,student_id,student_name,student_code,source_class,reason,reason_note)
 values(student.teacher_username,auth.uid(),case when p_active then 'restore' else 'archive' end,student.id,student.full_name,student.student_code,student.source_class,rsn,note) returning * into req;
 return to_jsonb(req);
end;$$;
create function public.request_roster_status(p_student uuid,p_active boolean,p_reason text default null,p_reason_note text default '') returns jsonb
language sql security invoker set search_path='' as $$select quran_private.request_roster_status(p_student,p_active,p_reason,p_reason_note);$$;

create function quran_private.decide_roster_request(p_request uuid,p_approve boolean,p_note text default '',p_transfer_to text default null,p_archive_only boolean default false) returns jsonb
language plpgsql security definer set search_path='' as $$
declare req public.roster_change_requests; student public.students; owner public.teacher_accounts; target public.teacher_accounts;
 moving boolean:=false; target_name text:=nullif(btrim(coalesce(p_transfer_to,'')),''); history boolean;
begin
 if auth.uid() is null or not exists(select 1 from public.admin_accounts where auth_user_id=auth.uid() and active) then raise exception 'مراجعة الطلبات متاحة للإدارة فقط' using errcode='42501'; end if;
 if p_approve is null or length(coalesce(p_note,''))>500 then raise exception 'راجع قرار الطلب والملاحظة' using errcode='23514'; end if;
 select * into req from public.roster_change_requests where id=p_request for update;
 if not found or req.status<>'pending' then raise exception 'تمت مراجعة الطلب بالفعل؛ حدّث القائمة' using errcode='40001'; end if;
 if p_approve and req.kind='archive' and req.reason='other_ring' and not coalesce(p_archive_only,false) then
  if target_name is null then raise exception 'اختر الحلقة التي ينتقل إليها الطالب %، أو اختر «حذف فقط بدون نقل»',req.student_name using errcode='23514'; end if;
  moving:=true;
 elsif target_name is not null then raise exception 'النقل متاح فقط لطلبات «انتقل لحلقة أخرى»' using errcode='23514';
 end if;
 if p_approve then
  select * into owner from public.teacher_accounts where username=req.teacher_username and active for share;
  if not found then raise exception 'المعلم غير نشط؛ يمكن رفض الطلب أو مراجعته لاحقًا' using errcode='23514'; end if;
  if moving then
   select * into target from public.teacher_accounts where username=target_name and active for share;
   if not found then raise exception 'اختر معلمًا نشطًا لنقل الطالب' using errcode='23514'; end if;
   if target.username=owner.username then raise exception 'اختر حلقة غير حلقة المعلم الحالي' using errcode='23514'; end if;
   -- Same lock order everywhere would be ideal; lock both rings by name order to avoid deadlocks.
   perform pg_advisory_xact_lock(hashtextextended('own-roster:'||least(owner.username,target.username),0));
   perform pg_advisory_xact_lock(hashtextextended('own-roster:'||greatest(owner.username,target.username),0));
  else
   perform pg_advisory_xact_lock(hashtextextended('own-roster:'||owner.username,0));
  end if;
  if req.kind='add' then
   if exists(select 1 from public.students s where s.teacher_username=owner.username and ((req.student_code is not null and s.student_code=req.student_code) or (req.student_code is null and btrim(s.full_name)=req.student_name))) then raise exception 'الطالب أصبح موجودًا في الحلقة؛ راجع الطلب' using errcode='23505'; end if;
   insert into public.students(teacher_username,full_name,student_code,source_class,active) values(owner.username,req.student_name,req.student_code,owner.class_name,true) returning * into student;
  else
   select * into student from public.students where id=req.student_id and teacher_username=req.teacher_username for update;
   if not found or student.active<>(req.kind='archive') then raise exception 'حالة الطالب أو حلقته تغيرت؛ ارفض الطلب القديم بعد مراجعته' using errcode='23514'; end if;
   if moving then
    -- Same rule as public.control_transfer_students.
    history:=quran_private.student_has_history(student.id);
    if history then
     update public.students set active=false where id=student.id;
     insert into public.students(teacher_username,full_name,student_code,active,source_class,memorization_note)
     values(target.username,student.full_name,'TRANSFER-'||student.id::text,true,student.source_class,student.memorization_note);
    elsif student.student_code is not null and exists(select 1 from public.students where teacher_username=target.username and student_code=student.student_code) then
     update public.students set teacher_username=target.username,student_code=null where id=student.id;
    else
     update public.students set teacher_username=target.username where id=student.id;
    end if;
    insert into quran_private.student_control_log(actor,action,student_ids,student_name,from_teacher,to_teacher,reason,details)
    values(auth.uid(),'transfer',array[student.id],student.full_name,owner.username,target.username,
     left('طلب المعلم: انتقل لحلقة أخرى'||case when req.reason_note<>'' then ' — '||req.reason_note else '' end,300),
     jsonb_build_object('kept_history',history,'roster_request',req.id));
   else
    -- A later name correction is retained. Approval changes the active state only.
    update public.students set active=(req.kind='restore') where id=student.id returning * into student;
   end if;
  end if;
 end if;
 update public.roster_change_requests set status=case when p_approve then 'approved' else 'rejected' end,decided_at=now(),decided_by=auth.uid(),admin_note=coalesce(btrim(p_note),''),
  student_id=case when p_approve and req.kind='add' then student.id else student_id end,
  transfer_to=case when moving then target.username end
 where id=req.id returning * into req;
 return to_jsonb(req);
end;$$;
create function public.decide_roster_request(p_request uuid,p_approve boolean,p_note text default '',p_transfer_to text default null,p_archive_only boolean default false) returns jsonb
language sql security invoker set search_path='' as $$select quran_private.decide_roster_request(p_request,p_approve,p_note,p_transfer_to,p_archive_only);$$;

revoke all on function quran_private.request_roster_status(uuid,boolean,text,text),public.request_roster_status(uuid,boolean,text,text),quran_private.decide_roster_request(uuid,boolean,text,text,boolean),public.decide_roster_request(uuid,boolean,text,text,boolean) from public,anon,authenticated;
grant execute on function quran_private.request_roster_status(uuid,boolean,text,text),public.request_roster_status(uuid,boolean,text,text),quran_private.decide_roster_request(uuid,boolean,text,text,boolean),public.decide_roster_request(uuid,boolean,text,text,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
