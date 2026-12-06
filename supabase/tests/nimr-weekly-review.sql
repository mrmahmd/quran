-- Verify nimr-weekly-review.sql: draft → submitted → returned → resubmitted → accepted, text locks,
-- stale revisions, and who may do what. Run in a transaction that rolls back.
do $test$
declare
  term uuid := gen_random_uuid();
  owner_uid uuid; other_uid uuid; reviewer_uid uuid; viewer_uid uuid;
  r public.nimr_weekly_reports;
  failed boolean;
  n integer;
begin
  select auth_user_id into strict owner_uid from public.teacher_accounts
    where username = 'quran17' and active and auth_user_id is not null;
  select auth_user_id into strict other_uid from public.teacher_accounts
    where username <> 'quran17' and active and auth_user_id is not null limit 1;
  select a.auth_user_id into strict reviewer_uid from public.admin_accounts a
    where a.active and a.auth_user_id is not null and not a.can_act_as_teacher
      and not exists(select 1 from quran_private.dashboard_viewers v where v.user_id = a.auth_user_id) limit 1;
  select v.user_id into viewer_uid from quran_private.dashboard_viewers v limit 1;
  insert into public.school_terms(id, name, starts_on, ends_on)
    values (term, 'TEST NIMR WEEKLY REVIEW', '2026-11-01', '2026-11-30');

  execute 'set local role authenticated';

  -- Al-Nimr writes and sends.
  perform set_config('request.jwt.claim.sub', owner_uid::text, true);
  insert into public.nimr_weekly_reports(term_id, week_start, body) values (term, '2026-11-01', '## التقرير');
  update public.nimr_weekly_reports set body = '## التقرير الأول' where term_id = term and week_start = '2026-11-01';
  select * into r from public.nimr_weekly_reports where term_id = term and week_start = '2026-11-01';
  if r.status <> 'draft' or r.revision <> 2 then raise exception 'New report should be a draft at revision 2'; end if;

  failed := false;
  begin perform public.submit_nimr_weekly_report(term, '2026-11-01', 1); exception when no_data_found then failed := true; end;
  if not failed then raise exception 'Stale revision was sent'; end if;

  r := public.submit_nimr_weekly_report(term, '2026-11-01', 2);
  if r.status <> 'submitted' or r.revision <> 2 or r.submitted_at is null then raise exception 'Submit failed'; end if;

  failed := false;
  begin update public.nimr_weekly_reports set body = 'بعد الإرسال' where term_id = term and week_start = '2026-11-01';
  exception when insufficient_privilege then failed := true; end;
  if not failed then raise exception 'Sent text was editable'; end if;

  failed := false;
  begin perform public.submit_nimr_weekly_report(term, '2026-11-01', 2); exception when no_data_found then failed := true; end;
  if not failed then raise exception 'Sent twice'; end if;

  failed := false;
  begin update public.nimr_weekly_reports set status = 'accepted' where term_id = term and week_start = '2026-11-01';
  exception when insufficient_privilege then failed := true; end;
  if not failed then raise exception 'Owner changed the status directly'; end if;

  failed := false;
  begin perform public.review_nimr_weekly_report(term, '2026-11-01', 2, 'accepted');
  exception when insufficient_privilege then failed := true; end;
  if not failed then raise exception 'Owner approved his own report'; end if;

  -- Another teacher: nothing.
  perform set_config('request.jwt.claim.sub', other_uid::text, true);
  failed := false;
  begin perform public.review_nimr_weekly_report(term, '2026-11-01', 2, 'accepted');
  exception when insufficient_privilege then failed := true; end;
  if not failed then raise exception 'A teacher reviewed the report'; end if;
  if exists(select 1 from public.nimr_weekly_report_messages where term_id = term)
  then raise exception 'A teacher read the exchange'; end if;

  -- A read-only viewer cannot review.
  if viewer_uid is not null then
    perform set_config('request.jwt.claim.sub', viewer_uid::text, true);
    failed := false;
    begin perform public.review_nimr_weekly_report(term, '2026-11-01', 2, 'accepted');
    exception when insufficient_privilege then failed := true; end;
    if not failed then raise exception 'A dashboard viewer reviewed the report'; end if;
  end if;

  -- The administration opens it and asks for a revision.
  perform set_config('request.jwt.claim.sub', reviewer_uid::text, true);
  perform public.mark_nimr_weekly_report_seen(term, '2026-11-01');
  if (select seen_at from public.nimr_weekly_reports where term_id = term and week_start = '2026-11-01') is null
  then raise exception 'Opening was not recorded'; end if;
  failed := false;
  begin perform public.review_nimr_weekly_report(term, '2026-11-01', 2, 'returned', '   ');
  exception when invalid_parameter_value then failed := true; end;
  if not failed then raise exception 'Returned without a reply'; end if;
  r := public.review_nimr_weekly_report(term, '2026-11-01', 2, 'returned', 'أضف أسماء الطلاب المتميزين');
  if r.status <> 'returned' or r.decided_at is null or r.owner_seen_at is not null then raise exception 'Return failed'; end if;

  -- Al-Nimr reads the reply, edits and sends again.
  perform set_config('request.jwt.claim.sub', owner_uid::text, true);
  perform public.mark_nimr_weekly_report_seen(term, '2026-11-01');
  if (select owner_seen_at from public.nimr_weekly_reports where term_id = term and week_start = '2026-11-01') is null
  then raise exception 'Owner reading was not recorded'; end if;
  update public.nimr_weekly_reports set body = '## التقرير بعد التعديل' where term_id = term and week_start = '2026-11-01';
  r := public.submit_nimr_weekly_report(term, '2026-11-01', 3);
  if r.status <> 'submitted' or r.seen_at is not null then raise exception 'Resubmit failed'; end if;

  -- The administration approves the new text only.
  perform set_config('request.jwt.claim.sub', reviewer_uid::text, true);
  failed := false;
  begin perform public.review_nimr_weekly_report(term, '2026-11-01', 2, 'accepted');
  exception when no_data_found then failed := true; end;
  if not failed then raise exception 'Approved an older text'; end if;
  r := public.review_nimr_weekly_report(term, '2026-11-01', 3, 'accepted', 'جزاك الله خيرًا');
  if r.status <> 'accepted' then raise exception 'Approval failed'; end if;
  select count(*) into n from public.nimr_weekly_report_messages where term_id = term;
  if n <> 4 then raise exception 'Expected 4 messages, found %', n; end if;

  -- Approved text stays locked.
  perform set_config('request.jwt.claim.sub', owner_uid::text, true);
  failed := false;
  begin update public.nimr_weekly_reports set body = 'تعديل بعد الاعتماد' where term_id = term and week_start = '2026-11-01';
  exception when insufficient_privilege then failed := true; end;
  if not failed then raise exception 'Approved text was editable'; end if;
  if (select string_agg(kind, ',' order by id) from public.nimr_weekly_report_messages where term_id = term)
     <> 'submitted,returned,submitted,accepted' then raise exception 'Owner cannot read the exchange in order'; end if;

  if has_table_privilege('anon', 'public.nimr_weekly_report_messages', 'SELECT')
  then raise exception 'Anonymous access exposed'; end if;
  execute 'reset role';
end;
$test$;
