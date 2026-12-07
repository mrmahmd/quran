-- Exceptions to the join-date rule of monthly-joined-students.sql: in a listed month, every active student
-- of the teacher counts in his report, whatever day the student was added to the platform.
-- First row: Wael Shokry (quran07, 4B). His whole ring was entered on 2026-10-26, but the ring worked in
-- September and the administration wants a September report for it (decided 2026-12-07).
-- The page reads the table (rosterMonth in dist/assets/monthly-model.mjs). Applied 2026-12-07.
begin;
create table if not exists public.monthly_roster_exceptions (
 teacher_username text not null references public.teacher_accounts(username),
 month_start date not null check (extract(day from month_start) = 1),
 reason text not null default '',
 created_at timestamptz not null default now(),
 primary key (teacher_username, month_start)
);
alter table public.monthly_roster_exceptions enable row level security;
revoke all on public.monthly_roster_exceptions from public, anon, authenticated;
grant select on public.monthly_roster_exceptions to authenticated;
grant all on public.monthly_roster_exceptions to service_role;
-- No student data in it: every signed-in account may read it (the monthly overview lists all rings).
drop policy if exists monthly_roster_exceptions_read on public.monthly_roster_exceptions;
create policy monthly_roster_exceptions_read on public.monthly_roster_exceptions for select to authenticated using (true);

insert into public.monthly_roster_exceptions (teacher_username, month_start, reason)
values ('quran07', '2026-09-01', 'الحلقة عملت في سبتمبر، وأُدخل طلابها في المنصة يوم ٢٦ أكتوبر')
on conflict do nothing;

-- save_monthly: only the month_end line changes (an exception month has no join-date limit).
do $patch$
declare def text;
begin
 select pg_get_functiondef('quran_private.save_monthly(text,uuid,date,jsonb,integer)'::regprocedure) into def;
 if position('monthly_roster_exceptions' in def) = 0 then
  def := replace(def,
   'month_end timestamptz:=((p_month+interval ''1 month'')::timestamp at time zone ''Asia/Riyadh'');',
   'month_end timestamptz:=case when exists(select 1 from public.monthly_roster_exceptions x where x.teacher_username=p_teacher and x.month_start=p_month) then ''infinity''::timestamptz else ((p_month+interval ''1 month'')::timestamp at time zone ''Asia/Riyadh'') end;');
  if position('monthly_roster_exceptions' in def) = 0 then raise exception 'save_monthly is not the expected version'; end if;
  execute def;
 end if;
end $patch$;
commit;
