import {mergeMonthlyRoster,monthlyProgress,rosterMonth} from './monthly-model.mjs?v=periods1';
import {monthHistoryOnly} from './class-change.mjs?v=3';
import {recordedAyahRanges} from './quran-juz.mjs?v=periods1';
import {periodTwoFlags} from './period-two-model.mjs?v=periods1';

const ayat = value => { const r = value && !value.none ? recordedAyahRanges(value) : null; return r ? r.reduce((n,[a,b])=>n+b-a+1,0) : 0; };
// data.classChanges (optional): months before a teacher's class change count only the students saved in them.
export function summarizeMonthlyTeachers(teachers, data) {
 const rows=teachers.filter(t=>t.active!==false).map(teacher=>{
  const report=data.reports.find(r=>r.teacher_username===teacher.username);
  const entries=data.entries.filter(e=>e.report_id===report?.id&&e.teacher_username===teacher.username);
  const students=data.students.filter(s=>s.teacher_username===teacher.username);
  const requireRange=(data.rangeRules||[]).some(rule=>rule.teacher_username===teacher.username); // rules for the month shown
  const month=report?.month_start||data.month,historyOnly=monthHistoryOnly(data.classChanges,teacher.username,month);
  const merged=[...mergeMonthlyRoster(students,entries,[],{historyOnly,month:rosterMonth(data.rosterExceptions,teacher.username,month)}).values()];
  const progress=monthlyProgress(merged,{requireRange,periodTwo:!!data.periodTwo});
  const status=!progress.total?'empty':!report?'missing':progress.complete?'complete':'draft';
  // Second period: ayat totals and the students the administration should look at.
  let period=null;
  if(data.periodTwo){
   const names=new Map(students.map(s=>[s.id,s.full_name]));
   const review=[];let memorization=0,revision=0;
   for(const row of merged){const m=ayat(row.memorization);memorization+=m;revision+=ayat(row.revision);
    const flags=periodTwoFlags(row,{ayatCount:m});if(flags.length)review.push({student_id:row.student_id,name:names.get(row.student_id)||'',flags});}
   period={memorization,revision,review};
  }
  return {...teacher,...progress,status,period,updated_at:report?.updated_at||null};
 });
 const assigned=rows.filter(r=>r.status!=='empty'),completed=assigned.filter(r=>r.status==='complete').length;
 return {rows,total:assigned.length,completed,remaining:assigned.length-completed,
  partial:assigned.filter(r=>r.status==='draft').length,
  pending:assigned.filter(r=>r.status==='missing').length,empty:rows.length-assigned.length,
  review:assigned.filter(r=>r.period?.review.length).length,
  percent:assigned.length?Math.floor(completed*100/assigned.length):0};
}

// The first period as one unit: a teacher is done when every month that has students is complete.
export function combinePeriodSummaries(first, second) {
 const other=new Map(second.rows.map(r=>[r.username,r]));
 const rows=first.rows.map(a=>{
  const parts=[a,other.get(a.username)].filter(r=>r&&r.status!=='empty');
  if(!parts.length)return {...a,status:'empty',period:null};
  const completed=parts.reduce((n,r)=>n+r.completed,0),total=parts.reduce((n,r)=>n+r.total,0);
  const status=parts.every(r=>r.status==='complete')?'complete':parts.every(r=>r.status==='missing')?'missing':'draft';
  return {...a,status,completed,total,remaining:total-completed,complete:status==='complete',percent:total?Math.floor(completed*100/total):0,period:null};
 });
 const assigned=rows.filter(r=>r.status!=='empty'),completed=assigned.filter(r=>r.status==='complete').length;
 return {rows,total:assigned.length,completed,remaining:assigned.length-completed,
  partial:assigned.filter(r=>r.status==='draft').length,
  pending:assigned.filter(r=>r.status==='missing').length,empty:rows.length-assigned.length,review:0,
  percent:assigned.length?Math.floor(completed*100/assigned.length):0};
}
