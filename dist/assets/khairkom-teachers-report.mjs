import { compareByClass } from './class-order.mjs?v=1';
import { nominationRoundLabels } from './khairkom-model.mjs?v=nasfirst';
import { escapeHtml, reportArticle, reportCell, reportChip, reportEmpty, reportTable } from './report-sheet.mjs?v=1';


export function khairkomAchievement(snapshot) {
  // A saved review counts as done even when the teacher confirmed no nominees.
  // This is the same criterion used by the dashboard's achievement summary.
  const reviewed = new Set((snapshot.sets || []).map(row => row.teacher_username));
  const nominees = new Map();
  for (const row of snapshot.rows || []) {
    if (row.nominated === false) continue;
    if (!nominees.has(row.teacher_username)) nominees.set(row.teacher_username,new Set());
    nominees.get(row.teacher_username).add(row.student_id);
  }
  const collator = new Intl.Collator('ar');
  const teachers = [...new Map((snapshot.teachers || []).map(teacher => [teacher.username,teacher])).values()]
    .map(teacher => ({username:teacher.username,name:teacher.full_name || teacher.username,
      className:teacher.ring_name || teacher.class_name || '—',classRaw:teacher.class_name,done:reviewed.has(teacher.username),
      count:nominees.get(teacher.username)?.size || 0}))
    .sort((a,b) => compareByClass({class_name:a.classRaw,full_name:a.name},{class_name:b.classRaw,full_name:b.name}) || collator.compare(a.name,b.name));
  const done = teachers.filter(teacher=>teacher.done), pending = teachers.filter(teacher=>!teacher.done);
  return {done,pending,total:teachers.length,percent:teachers.length?Math.round(done.length*100/teachers.length):0};
}

export function khairkomTeacherPage({rows,summary,section,termName,roundLabel = nominationRoundLabels[2]}) {
  const complete = section === 'done';
  return reportArticle({tone:'aqua',kicker:'جمعية خيركم',onePage:true,title:'إنجاز المعلمين في الترشيح',subtitle:complete?'المعلمون الذين أنجزوا':'المعلمون الذين لم ينجزوا',meta:[termName || 'الفصل الدراسي',roundLabel],
    stats:[[summary.done.length,'معلمون أنجزوا','green'],[summary.pending.length,'معلمون لم ينجزوا','coral'],[`${summary.percent}%`,'نسبة الإنجاز','purple']],
    body:rows.length ? reportTable([['م',6],['اسم المعلم',36,'start'],['الحلقة',16],['حالة الإنجاز',28],['المرشحون',14]],rows.map((row,index)=>`<tr>${reportCell(index+1,'rs-no')}<th scope="row">${escapeHtml(row.name)}</th>${reportCell(row.className)}<td>${row.done?reportChip(row.count?'حفظ الترشيحات':'راجع بلا مرشحين','green'):reportChip('لم يحفظ المراجعة بعد','coral')}</td>${reportCell(row.count,'rs-big')}</tr>`)) : reportEmpty(complete?'لم يُنجز أي معلم المراجعة حتى الآن.':'أنجز جميع المعلمين مراجعة الترشيحات.'),
    note:`يُحتسب الإنجاز عند حفظ الترشيحات أو تأكيد المراجعة بلا مرشحين. إجمالي المعلمين: ${summary.total}.`});
}

// Two parts, each on pages of its own: who finished, then who did not. A part without names is left out.
export function khairkomTeachersMarkup({term,snapshot,roundLabel}) {
  const summary = khairkomAchievement(snapshot);
  return ['done','pending'].filter(section=>summary[section].length || (section==='done' && !summary.total)).map(section=>khairkomTeacherPage({rows:summary[section],summary,section,termName:term?.name,roundLabel})).join('');
}
