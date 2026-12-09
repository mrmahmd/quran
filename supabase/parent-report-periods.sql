-- Parent report: the second period (third month of the term) after the first two months. Applied 2026-12-10 with the page.
-- Apply together with the parent-report page that accepts three months (parent-report.mjs).
-- Rollback: نسخ احتياطية/parent_report_lookup-before-2026-12-09-periods.sql (outside the repository).
begin;
do $patch$
declare def text:=pg_get_functiondef('public.parent_report_lookup(text,text)'::regprocedure);
begin
 if position('interval ''2 month''' in def)>0 then return; end if;
 if position('(values(m),((m+interval ''1 month'')::date))' in def)=0 or position('''[null,null]''::jsonb' in def)=0 then
  raise exception 'parent_report_lookup changed; patch it by hand';
 end if;
 def:=replace(def,'(values(m),((m+interval ''1 month'')::date))','(values(m),((m+interval ''1 month'')::date),((m+interval ''2 month'')::date))');
 def:=replace(def,'''[null,null]''::jsonb','''[null,null,null]''::jsonb');
 execute def;
end;$patch$;

commit;
