-- Mohamed al-Nimr's weekly report becomes an exchange with the administration (run after
-- nimr-weekly-report.sql and act-as-teacher.sql).
--   draft (مسودة) → submitted (مُرسل) → accepted (معتمد) | returned (يحتاج تعديل) → submitted …
-- The status columns are never written directly: only the functions below change them.
-- While a report is submitted or accepted its text is locked; a returned report opens again.
-- Every submission and every decision is kept in nimr_weekly_report_messages.
-- The report already saved for the week of 29 November 2026 counts as sent (the administration
-- reviews it in the new way); any other existing report stays a draft.
-- Applied: 6 December 2026.
begin;
set local lock_timeout = '5s';

alter table public.nimr_weekly_reports
  add column status text not null default 'draft'
    check (status in ('draft', 'submitted', 'accepted', 'returned')),
  add column submitted_at timestamptz,   -- last time it was sent
  add column seen_at timestamptz,        -- the administration opened the sent report
  add column decided_at timestamptz,     -- last approval or return
  add column owner_seen_at timestamptz;  -- al-Nimr opened the administration's last decision

-- Al-Nimr (quran17), or the administration account allowed to act as a teacher.
create function quran_private.is_nimr_report_owner() returns boolean
language sql stable security definer set search_path = '' as $$
 select auth.uid() is not null and (
  exists(select 1 from public.teacher_accounts
    where username = 'quran17' and active and auth_user_id = auth.uid())
  or quran_private.is_acting_admin());
$$;
revoke all on function quran_private.is_nimr_report_owner() from public, anon;
grant execute on function quran_private.is_nimr_report_owner() to authenticated;

-- Any active administration account except the read-only dashboard viewers.
create function quran_private.is_nimr_report_reviewer() returns boolean
language sql stable security definer set search_path = '' as $$
 select auth.uid() is not null
  and exists(select 1 from public.admin_accounts where active and auth_user_id = auth.uid())
  and not quran_private.is_dashboard_viewer();
$$;
revoke all on function quran_private.is_nimr_report_reviewer() from public, anon;
grant execute on function quran_private.is_nimr_report_reviewer() to authenticated;

-- The revision counts text changes only (status changes keep it), and sent or approved text is locked.
create or replace function quran_private.revise_nimr_weekly_report()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if new.body is distinct from old.body then
    if old.status in ('submitted', 'accepted') then
      raise exception 'التقرير مُرسل للإدارة؛ لا يُعدَّل حتى تردّ عليه' using errcode = '42501';
    end if;
    new.revision := old.revision + 1;
    new.updated_at := now();
  end if;
  return new;
end;
$$;

create table public.nimr_weekly_report_messages (
  id bigint generated always as identity primary key,
  term_id uuid not null,
  week_start date not null,
  kind text not null check (kind in ('submitted', 'accepted', 'returned')),
  body text check (body is null or (char_length(body) <= 5000 and body ~ '[^[:space:]]')),
  revision integer not null,
  author_user uuid not null,
  at timestamptz not null default now(),
  foreign key (term_id, week_start) references public.nimr_weekly_reports(term_id, week_start) on delete cascade,
  check (kind <> 'returned' or body is not null)
);
create index nimr_weekly_report_messages_week on public.nimr_weekly_report_messages(term_id, week_start, at);
alter table public.nimr_weekly_report_messages enable row level security;
revoke all on public.nimr_weekly_report_messages from public, anon, authenticated;
grant select on public.nimr_weekly_report_messages to authenticated;
create policy nimr_weekly_report_messages_read on public.nimr_weekly_report_messages
for select to authenticated
using ((select quran_private.is_nimr_report_owner())
  or exists(select 1 from public.admin_accounts where active and auth_user_id = (select auth.uid())));

-- Al-Nimr sends the text he sees (p_revision) to the administration.
create function public.submit_nimr_weekly_report(p_term uuid, p_week date, p_revision integer)
returns public.nimr_weekly_reports
language plpgsql security definer set search_path = '' as $$
declare r public.nimr_weekly_reports;
begin
  if not quran_private.is_nimr_report_owner() then
    raise exception 'إرسال التقرير لصاحب التقرير فقط' using errcode = '42501';
  end if;
  update public.nimr_weekly_reports
     set status = 'submitted', submitted_at = now(), seen_at = null
   where term_id = p_term and week_start = p_week and revision = p_revision
     and status in ('draft', 'returned')
  returning * into r;
  if not found then
    raise exception 'احفظ التقرير أولًا، أو تحقّق أنه لم يُرسل من نافذة أخرى' using errcode = 'P0002';
  end if;
  insert into public.nimr_weekly_report_messages(term_id, week_start, kind, revision, author_user)
  values (p_term, p_week, 'submitted', r.revision, auth.uid());
  return r;
end;
$$;
revoke all on function public.submit_nimr_weekly_report(uuid, date, integer) from public, anon;
grant execute on function public.submit_nimr_weekly_report(uuid, date, integer) to authenticated;

-- The administration approves (optional note) or returns with a reply (required) the text it read.
create function public.review_nimr_weekly_report(p_term uuid, p_week date, p_revision integer,
  p_decision text, p_note text default null)
returns public.nimr_weekly_reports
language plpgsql security definer set search_path = '' as $$
declare
  r public.nimr_weekly_reports;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not quran_private.is_nimr_report_reviewer() then
    raise exception 'مراجعة التقرير لحسابات الإدارة فقط' using errcode = '42501';
  end if;
  if p_decision not in ('accepted', 'returned') then
    raise exception 'قرار غير صحيح' using errcode = '22023';
  end if;
  if p_decision = 'returned' and v_note is null then
    raise exception 'اكتب ردّك قبل الإرسال' using errcode = '22023';
  end if;
  if char_length(coalesce(v_note, '')) > 5000 then
    raise exception 'الرد أطول من المسموح' using errcode = '22023';
  end if;
  update public.nimr_weekly_reports
     set status = p_decision, decided_at = now(), owner_seen_at = null, seen_at = coalesce(seen_at, now())
   where term_id = p_term and week_start = p_week and revision = p_revision and status = 'submitted'
  returning * into r;
  if not found then
    raise exception 'تغيّر التقرير أو تمت مراجعته من نافذة أخرى؛ أعد فتحه' using errcode = 'P0002';
  end if;
  insert into public.nimr_weekly_report_messages(term_id, week_start, kind, body, revision, author_user)
  values (p_term, p_week, p_decision, v_note, r.revision, auth.uid());
  return r;
end;
$$;
revoke all on function public.review_nimr_weekly_report(uuid, date, integer, text, text) from public, anon;
grant execute on function public.review_nimr_weekly_report(uuid, date, integer, text, text) to authenticated;

-- Opening a report: the administration marks a sent report as read; al-Nimr marks the last decision as read.
create function public.mark_nimr_weekly_report_seen(p_term uuid, p_week date)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if quran_private.is_nimr_report_reviewer() then
    update public.nimr_weekly_reports set seen_at = now()
     where term_id = p_term and week_start = p_week and status = 'submitted' and seen_at is null;
  end if;
  if quran_private.is_nimr_report_owner() then
    update public.nimr_weekly_reports set owner_seen_at = now()
     where term_id = p_term and week_start = p_week and status in ('accepted', 'returned') and owner_seen_at is null;
  end if;
end;
$$;
revoke all on function public.mark_nimr_weekly_report_seen(uuid, date) from public, anon;
grant execute on function public.mark_nimr_weekly_report_seen(uuid, date) to authenticated;

-- One time: the 29 November 2026 report was already handed in, so it arrives as sent.
with sent as (
  update public.nimr_weekly_reports set status = 'submitted', submitted_at = updated_at
   where week_start = '2026-11-29' and status = 'draft'
  returning term_id, week_start, revision, updated_at
)
insert into public.nimr_weekly_report_messages(term_id, week_start, kind, revision, author_user, at)
select s.term_id, s.week_start, 'submitted', s.revision, t.auth_user_id, s.updated_at
  from sent s join public.teacher_accounts t on t.username = 'quran17' and t.auth_user_id is not null;

notify pgrst, 'reload schema';
commit;
