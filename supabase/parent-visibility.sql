-- Parent report visibility per period (December 2026).
-- The administration decides when each period appears on the parent report page:
--   * monthly_workflow_access.parent_visible: one value per term month (period).
--   * public.set_month_parent_visible(term, month, visible): administration only.
--   * public.parent_report_lookup returns a period only while it is visible to parents.
-- Starting values: every existing period is visible, except the third and fourth months of the active term.
-- Backup before applying: quran_private.backup_parent_visibility_20261210 (workflow rows + the old lookup function).
-- Rollback: نسخ احتياطية/parent-visibility-before-2026-12-10.sql (outside the repository).
begin;

create table if not exists quran_private.backup_parent_visibility_20261210 as
  select 'workflow'::text as kind, to_jsonb(w) as data from public.monthly_workflow_access w
  union all
  select 'parent_report_lookup', to_jsonb(pg_get_functiondef('public.parent_report_lookup(text,text)'::regprocedure));
revoke all on quran_private.backup_parent_visibility_20261210 from public, anon, authenticated;

alter table public.monthly_workflow_access add column if not exists parent_visible boolean not null default false;
update public.monthly_workflow_access set parent_visible = true;
update public.monthly_workflow_access w set parent_visible = false
  from public.school_terms t
  where t.id = w.term_id and t.active
    and w.month_start >= (date_trunc('month', t.starts_on) + interval '2 months')::date;

create or replace function public.set_month_parent_visible(p_term uuid, p_month date, p_visible boolean)
returns void language plpgsql security definer set search_path to '' as $function$
begin
  if auth.uid() is null or not exists(select 1 from public.admin_accounts where auth_user_id = auth.uid() and active) then
    raise exception 'إدارة المدرسة فقط تستطيع إظهار التقرير لأولياء الأمور أو إخفاءه' using errcode = '42501';
  end if;
  if p_visible is null or p_month is null or extract(day from p_month) <> 1 or not exists(
    select 1 from public.school_terms where id = p_term and active and p_month >= date_trunc('month', starts_on)::date
      and p_month < (date_trunc('month', starts_on) + interval '4 months')::date
  ) then raise exception 'اختر فترة من الفصل الدراسي النشط'; end if;
  perform pg_advisory_xact_lock(hashtextextended('monthly-access' || p_term::text || p_month::text, 0));
  insert into public.monthly_workflow_access(term_id, month_start, parent_visible, updated_by) values (p_term, p_month, p_visible, auth.uid())
  on conflict (term_id, month_start) do update set parent_visible = excluded.parent_visible, updated_at = now(), updated_by = excluded.updated_by;
end;$function$;
revoke all on function public.set_month_parent_visible(uuid, date, boolean) from public, anon;
grant execute on function public.set_month_parent_visible(uuid, date, boolean) to authenticated;

do $patch$
declare def text := pg_get_functiondef('public.parent_report_lookup(text,text)'::regprocedure);
  old text := 'where a.student_id=any(ids) and r.term_id=cfg.term_id and r.month_start=p.d ';
begin
  if position('parent_visible' in def) > 0 then return; end if;
  if position(old in def) = 0 then raise exception 'parent_report_lookup changed; patch it by hand'; end if;
  def := replace(def, old, old || 'and exists(select 1 from public.monthly_workflow_access w where w.term_id=cfg.term_id and w.month_start=p.d and w.parent_visible) ');
  execute def;
end;$patch$;

commit;
