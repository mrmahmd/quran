import {mergeMonthlyRoster,monthlyProgress,rosterMonth} from './monthly-model.mjs?v=except1';
import {monthHistoryOnly} from './class-change.mjs?v=3';
// data.classChanges (optional): months before a teacher's class change count only the students saved in them.
export function summarizeMonthlyTeachers(teachers, data) {
 const rows=teachers.filter(t=>t.active!==false).map(teacher=>{
  const report=data.reports.find(r=>r.teacher_username===teacher.username);
  const entries=data.entries.filter(e=>e.report_id===report?.id&&e.teacher_username===teacher.username);
  const students=data.students.filter(s=>s.teacher_username===teacher.username);
  const requireRange=(data.rangeRules||[]).some(rule=>rule.teacher_username===teacher.username); // rules for the month shown
  const month=report?.month_start||data.month,historyOnly=monthHistoryOnly(data.classChanges,teacher.username,month);
  const progress=monthlyProgress(mergeMonthlyRoster(students,entries,[],{historyOnly,month:rosterMonth(data.rosterExceptions,teacher.username,month)}).values(),{requireRange});
  const status=!progress.total?'empty':!report?'missing':progress.complete?'complete':'draft';
  return {...teacher,...progress,status,updated_at:report?.updated_at||null};
 });
 const assigned=rows.filter(r=>r.status!=='empty'),completed=assigned.filter(r=>r.status==='complete').length;
 return {rows,total:assigned.length,completed,remaining:assigned.length-completed,
  partial:assigned.filter(r=>r.status==='draft').length,
  pending:assigned.filter(r=>r.status==='missing').length,empty:rows.length-assigned.length,
  percent:assigned.length?Math.floor(completed*100/assigned.length):0};
}
