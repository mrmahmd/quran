// What each downloaded report says. How it looks is in report-sheet.mjs, the same for all of them.
import { formatTestParts, nominationGroups } from './khairkom-model.mjs?v=nasfirst';
import { levelLabel } from './khairkom-levels.mjs?v=1';
import { compareByClass } from './class-order.mjs?v=1';
import {summarizeMonthlyTeachers} from './monthly-progress-model.mjs?v=periods3c';
import {mergeMonthlyRoster,monthlyAbsent,monthlyProblem,rosterMonth} from './monthly-model.mjs?v=periods3c';
import {monthHistoryOnly,weekHistoryOnly} from './class-change.mjs?v=3';
import { escapeHtml, reportArticle, reportCell as cell, reportChip as chip, reportEmpty as empty, reportMeter as meter, reportTable as table } from './report-sheet.mjs?v=1';

const dateText = value => value ? new Intl.DateTimeFormat('ar-EG', {day:'numeric', month:'long', timeZone:'UTC'}).format(new Date(`${value}T00:00:00Z`)) : '—';
const chipCell = (text, tone) => `<td>${chip(text, tone)}</td>`;
const no = index => cell(index + 1, 'rs-no');
const name = value => `<th scope="row">${escapeHtml(value)}</th>`;
const weekMeta = (term, weekNumber, week, weekEnd) => [term?.name || 'الفصل الدراسي', `الأسبوع ${weekNumber}`, `${dateText(week)} إلى ${dateText(weekEnd)}`];
const section = (title, side, content) => `<section class="rs-section"><div class="rs-section-head"><h2>${escapeHtml(title)}</h2><span>${escapeHtml(side)}</span></div>${content}</section>`;
// classChanges (optional): a week before a teacher's class change lists only the students rated in it.
export function buildWeeklyReport({term, week, weekNumber, weekEnd, teachers, overview, teacherUsername, classChanges = []}) {
  const included = teacherUsername ? teachers.filter(t=>t.username===teacherUsername) : teachers;
  const studentRows = overview?.students || [], reviews = overview?.reviews || [], evaluations = overview?.evaluations || [];
  let totalStudents = 0, totalRated = 0, approved = 0;
  const sections = included.map(teacher => {
    const review = reviews.find(r=>r.teacher_username===teacher.username && r.week_start===week);
    const relevant = evaluations.filter(e=>e.review_id===review?.id);
    const byStudent = new Map(relevant.map(e=>[e.student_id,e]));
    const historyOnly = weekHistoryOnly(classChanges, teacher.username, week);
    const students = studentRows.filter(s=>s.teacher_username===teacher.username && ((s.active && !historyOnly) || byStudent.has(s.id)));
    const rated = students.filter(s=>byStudent.get(s.id)?.total != null).length;
    totalStudents += students.length; totalRated += rated; if (review?.status === 'submitted') approved++;
    const rows = students.map((student,index)=>{
      const score=byStudent.get(student.id), done=score?.total != null;
      return `<tr>${no(index)}${name(student.full_name)}${cell(student.source_class || teacher.class_name)}${['memorization','revision','improvement','commitment'].map(field=>cell(done ? score[field] : '—')).join('')}${cell(done ? (score.bonus_memorization || 0)+(score.bonus_revision || 0) : '—')}${cell(done ? score.total : '—','rs-big')}${done ? chipCell('مكتمل','green') : chipCell('لم يُقيَّم','gold')}</tr>`;
    });
    return section(`${teacher.full_name} · ${teacher.ring_name || teacher.class_name}`, `${review?.status==='submitted' ? 'معتمد' : 'لم يُعتمد بعد'}، تم تقييم ${rated} من ${students.length} طلاب`,
      students.length ? table([['م',5],['اسم الطالب',26,'start'],['الفصل',8],['الحفظ',8],['المراجعة',10],['التحسن',9],['الالتزام',9],['التميز',8],['من 12',7],['الحالة',10]], rows) : empty('لم تُضف أسماء طلاب لهذه الحلقة بعد.'));
  }).join('');
  return reportArticle({tone:'green',kicker:'متابعة الأسبوع',title:teacherUsername?'تقرير تقييم الحلقة':'التقييم الأسبوعي للحلقات',meta:weekMeta(term,weekNumber,week,weekEnd),
    stats:[[included.length,'الحلقات','blue'],[totalStudents,'الطلاب','purple'],[totalRated,'طلاب تم تقييمهم','green'],[approved,'حلقات اعتمدت التقييم','gold']],body:sections || empty('لا توجد حلقات في هذه الفترة.'),note:'الشرطة تعني أن التقييم لم يُحفظ بعد. فارس الأسبوع اختيار يدوي مستقل عن مجموع النقاط.'});
}
export function buildKhairkomReport({term, teachers, data, filterLabel, period = 1}) {
  const names = new Map((data?.students || []).map(s=>[s.id,s]));
  const owners = new Map(teachers.map(t=>[t.username,t]));
  const rows = data?.rows || [];
  const nominated = new Set(rows.map(r=>r.teacher_username));
  const body = nominationGroups(rows,period).map(group => {
    const memorization = group.type === 'memorization';
    const title = period >= 3 ? group.title : 'الأسماء وأجزاء الاختبار';
    const withLevel = !memorization && period === 4, last = memorization || withLevel;
    const columns = [['م',5],['الطالب المرشح',memorization?23:last?27:36,'start'],['الفصل',memorization?7:8],['رقم الهوية',15],['المعلم',memorization?16:last?21:36,'start']];
    if (memorization) columns.push(['أجزاء الاختبار',34,'start']);
    if (withLevel) columns.push(['مستوى تحسين التلاوة',24]);
    const entries = group.rows.map((row,index)=>{
      const student=names.get(row.student_id), teacher=owners.get(row.teacher_username);
      return `<tr>${no(index)}${name(student?.full_name || 'طالب مؤرشف')}${cell(student?.source_class || teacher?.class_name)}<td class="rs-id" dir="ltr">${escapeHtml(row.identity_number || 'لم يُسجّل')}</td>${cell(teacher?.full_name || row.teacher_username,'rs-start')}${memorization?cell(formatTestParts(row.test_parts,period),'rs-parts'):withLevel?cell(levelLabel(row.recitation_level)):''}</tr>`;
    });
    return section(title, `${group.rows.length} طالبًا`, entries.length?table(columns,entries):empty('لا توجد ترشيحات محفوظة في هذا القسم.'));
  }).join('');
  return reportArticle({tone:'aqua',kicker:'جمعية خيركم',title:'المرشحون لاختبارات خيركم',meta:[term?.name || 'الفصل الدراسي',filterLabel || 'كل الترشيحات'],stats:[[rows.length,'طلاب مرشحون','green'],[nominated.size,'معلمون رشّحوا','blue'],[new Set(rows.map(r=>names.get(r.student_id)?.source_class || owners.get(r.teacher_username)?.class_name).filter(value=>value && value !== '—')).size,'فصول ضمن النتائج','gold']],body,note:'أرقام الهوية مخصصة للتقرير الإداري؛ يُرجى التعامل مع النسخة المحفوظة وفق سياسة المدرسة.'});
}
export function buildChampionsReport({term, week, weekNumber, weekEnd, champions}) {
  const rows = [...(champions || [])].sort((a,b)=>compareByClass({...a,full_name:a.teacher_name},{...b,full_name:b.teacher_name})), chosen = rows.filter(row=>row.student_name), notes = rows.some(row=>row.student_name && row.note);
  const columns = [['م',5],['الحلقة',12],['المعلم',notes?24:35,'start'],['فارس الأسبوع',notes?27:48,'start']];
  if (notes) columns.push(['سبب الاختيار',32,'start']);
  const body = rows.length ? table(columns,rows.map((row,index)=>`<tr class="${row.student_name?'champion-chosen':'champion-pending'}">${no(index)}${cell(row.ring_name || row.class_name)}${cell(row.teacher_name || row.teacher_username,'rs-start')}<td class="rs-start">${row.student_name?`<b class="rs-big">${escapeHtml(row.student_name)}</b>`:chip('لم يُختر بعد','coral')}</td>${notes?cell(row.student_name && row.note ? row.note : '','rs-start rs-small'):''}</tr>`)) : empty('لا توجد حلقات لهذا الأسبوع.');
  return reportArticle({tone:'gold',onePage:true,kicker:'نحتفي بالاجتهاد والتحسن',title:'فرسان الأسبوع في حلقاتنا',meta:weekMeta(term,weekNumber,week,weekEnd),stats:[[chosen.length,'فارسًا اختارهم معلموهم','gold'],[rows.length,'حلقات','blue'],[rows.length-chosen.length,'حلقات لم تختر بعد','coral']],body,note:'فارس الأسبوع اختيار يدوي للمعلم، مستقل عن ترتيب النقاط.'});
}

export function buildTeacherProgressReport({term, week, weekNumber, weekEnd, progress}) {
  const task = (done, required = true) => !required ? chipCell('غير مطلوب','grey') : done ? chipCell('أنجز','green') : chipCell('لم ينجز','coral');
  const rows = progress.rows.map((teacher, index) => `<tr class="progress-row">${no(index)}${name(teacher.full_name)}${cell(teacher.ring_name || teacher.class_name)}${task(teacher.evaluation)}${task(teacher.champion)}${task(teacher.khairkom, progress.khairkomRequired)}${meter(teacher.completionPercent)}</tr>`);
  return reportArticle({tone:'green',onePage:true,kicker:'متابعة الأسبوع',title:'إنجاز المعلمين',meta:weekMeta(term,weekNumber,week,weekEnd),
    stats:[[`${progress.taskPercent}%`,'نسبة إنجاز المهام','green'],[progress.completed.weekly,'معلمون أكملوا المطلوب','blue'],[progress.total - progress.completed.weekly,'معلمون لم يكملوا بعد','coral'],[`${progress.doneTasks} من ${progress.total * progress.requiredTasks}`,'مهام منجزة','gold']],
    body:rows.length ? table([['م',5],['المعلم',25,'start'],['الحلقة',11],['التقييم الأسبوعي',14],['فارس الأسبوع',13],['ترشيحات خيركم',14],['الإنجاز',18]],rows) : empty('لا توجد حسابات معلمين نشطة لهذا التقرير.'),
    note:`يكتمل التقييم عند اعتماده لجميع الطلاب، والفارس اختيار يدوي محفوظ.${progress.khairkomRequired ? ' تُحسب الجمعية بترشيح طالب واحد على الأقل.' : ' ترشيحات الجمعية مطلوبة في الأسبوع الرابع فقط.'}`});
}

// The saved text as the teacher wrote it: nothing is parsed or inferred.
function amountText(value, kind) {
  if (value?.absent === true) return 'غائب — لم يحضر';
  if (value?.none === true) return kind === 'memorization' ? 'لا يوجد حفظ' : 'لا توجد مراجعة';
  return value?.text?.trim() || 'لم يُسجّل بعد';
}
export function buildMonthlyReport({term,label,teachers,data,teacherUsername}) {
 const selected=teacherUsername?teachers.filter(t=>t.username===teacherUsername):teachers;
 const progress=summarizeMonthlyTeachers(selected,data);
 const common={tone:'purple',kicker:'تقارير الفترة'};
 if(teacherUsername){
  const teacher=selected[0],report=data.reports.find(r=>r.teacher_username===teacherUsername),entries=data.entries.filter(e=>e.report_id===report?.id&&e.teacher_username===teacherUsername),students=data.students.filter(s=>s.teacher_username===teacherUsername),rows=mergeMonthlyRoster(students,entries,[],{historyOnly:monthHistoryOnly(data.classChanges,teacherUsername,report?.month_start||data.month),month:rosterMonth(data.rosterExceptions,teacherUsername,report?.month_start||data.month)});
  const requireRange=(data.rangeRules||[]).some(rule=>rule.teacher_username===teacher?.username),ring=progress.rows[0];
  const lines=students.filter(s=>rows.has(s.id)).map((student,index)=>{const row=rows.get(student.id),absent=monthlyAbsent(row),missing=!!monthlyProblem(row,{requireRange});
   return `<tr>${no(index)}<th scope="row">${escapeHtml(student.full_name)}${student.active===false?'<br><span class="rs-small">مؤرشف</span>':''}</th>${cell(student.source_class||teacher?.class_name)}${cell(amountText(row.memorization,'memorization'),'rs-start')}${cell(amountText(row.revision,'revision'),'rs-start')}${absent?chipCell('غائب','grey'):missing?chipCell('بيانات ناقصة','coral'):chipCell('مكتمل','green')}${cell(row.note||'—','rs-small')}</tr>`;});
  return reportArticle({...common,title:'تقرير الحفظ والمراجعة',subtitle:`${teacher?.full_name||''} · ${teacher?.ring_name||teacher?.class_name||''}`,meta:[term?.name||'الفصل الدراسي',label],
   stats:[[ring?.total||0,'طلاب الحلقة','blue'],[ring?.completed||0,'بيانات مكتملة','green'],[(ring?.total||0)-(ring?.completed||0),'تحتاج استكمالًا','coral']],
   body:lines.length?table([['م',5],['الطالب',20,'start'],['الفصل',7],['الحفظ',21,'start'],['المراجعة',21,'start'],['الحالة',13],['ملاحظة المعلم',13]],lines):empty('لا يوجد طلاب في هذه الحلقة.'),note:'المقادير كما حفظها المعلم. بيانات الطلاب المؤرشفين المسجّلة في التقرير تبقى محفوظة.'});
 }
 const status={complete:['مكتمل','green'],draft:['بدأ ولم يكمل','gold'],missing:['لم يبدأ','coral'],empty:['بلا طلاب','grey']};
 return reportArticle({...common,onePage:true,title:'إنجاز المعلمين في الفترة',meta:[term?.name||'الفصل الدراسي',label],
  stats:[[`${progress.percent}%`,'إنجاز المعلمين','purple'],[progress.completed,'معلمون انتهوا','green'],[progress.partial,'تقارير جزئية','gold'],[progress.pending,'لم يحفظوا تقريرًا','coral']],
  body:table([['م',5],['المعلم',30,'start'],['الحلقة',12],['المكتمل من الطلاب',17],['نسبة الاكتمال',20],['حالة التقرير',16]],progress.rows.map((t,i)=>`<tr>${no(i)}${name(t.full_name)}${cell(t.ring_name||t.class_name)}${cell(`${t.completed} من ${t.total}`)}${meter(t.percent)}${chipCell(...status[t.status])}</tr>`)),
  note:'يكتمل التقرير بعد حفظ بيانات جميع طلاب الحلقة. الطالب الغائب لا يمنع الاكتمال، والحلقات بلا طلاب لا تدخل في النسبة.'});
}

// «مستوى الطالب»: the school summary of one period, or one ring's students (teacherUsername).
const levelNames = {excellent:'ممتاز', average:'متوسط', struggling:'متعثر'};
const percent = value => `${Math.round(value * 100)}%`;
export function buildStudentLevelsReport({term, period, summary, follow = [], movement = null, ring = null}) {
  const common = {tone:'purple', kicker:'مستوى الطلاب', meta:[term?.name || 'الفصل الدراسي', ...(period ? [period.name, `${dateText(period.starts_on)} إلى ${dateText(period.ends_on)}`] : [])]};
  const tones = {excellent:'green', average:'gold', struggling:'coral'};
  if (ring) {
    const rows = ring.students.map((student, index) => `<tr>${no(index)}${name(student.full_name)}${cell(student.source_class || ring.teacher.class_name)}${chipCell(levelNames[student.level] || 'لم يُقدَّر', tones[student.level] || 'grey')}${cell(student.note || '—', 'rs-start rs-small')}</tr>`);
    const counts = ['excellent','average','struggling'].map(key => ring.students.filter(student => student.level === key).length);
    return reportArticle({...common, title:'مستوى طلاب الحلقة', subtitle:`${ring.teacher.full_name} · ${ring.teacher.ring_name || ring.teacher.class_name || ''}`,
      stats:[[counts[0],'ممتاز','green'],[counts[1],'متوسط','gold'],[counts[2],'متعثر','coral'],[ring.students.filter(student => !student.level).length,'لم يُقدَّر','blue']],
      body: rows.length ? table([['م',5],['اسم الطالب',33,'start'],['الفصل',10],['المستوى',14],['ملاحظة المعلم',38,'start']], rows) : empty('لا يوجد طلاب في هذه الحلقة.'),
      note:'للاستخدام الإداري. «متعثر» تقدير للمتابعة والدعم.'});
  }
  const rings = summary.rows.filter(row => row.status !== 'empty').map((row, index) => `<tr>${no(index)}${name(row.full_name)}${cell(row.ring_name || row.class_name)}${cell(row.counts.excellent)}${cell(row.counts.average)}${cell(row.counts.struggling)}${cell(`${row.rated} من ${row.total}`)}${row.status === 'complete' ? chipCell('مكتمل','green') : row.status === 'partial' ? chipCell('جزئي','gold') : chipCell('لم يبدأ','coral')}</tr>`);
  const followRows = follow.map((row, index) => `<tr>${no(index)}${name(row.name)}${cell(row.className || row.teacher?.class_name)}${cell(row.teacher?.full_name,'rs-start')}${cell(row.note,'rs-start rs-small')}</tr>`);
  const movementText = movement?.compared ? `<aside class="rs-note">مقارنة بالفترة السابقة لـ ${movement.compared} طالبًا: تحسّن ${movement.improved} · ثبت ${movement.same} · تراجع ${movement.declined}.</aside>` : '';
  return reportArticle({...common, onePage:true,title:'مستوى الطلاب في المدرسة',
    stats:[[percent(summary.percents.excellent),'ممتاز','green'],[percent(summary.percents.average),'متوسط','gold'],[percent(summary.percents.struggling),'متعثر','coral'],[`${summary.teachersComplete} من ${summary.teachersTotal}`,'معلمون أكملوا','blue']],
    body:`${section('الحلقات', `${rings.length} حلقة`, rings.length ? table([['م',5],['المعلم',28,'start'],['الحلقة',11],['ممتاز',9],['متوسط',9],['متعثر',9],['تم تقديرهم',15],['الحالة',14]], rings) : empty('لم يُسجَّل أي تقدير بعد.'))}${movementText}${section('قائمة المتابعة: الطلاب المتعثرون', `${follow.length} طالبًا`, followRows.length ? table([['م',5],['اسم الطالب',29,'start'],['الفصل',9],['المعلم',23,'start'],['سبب التعثر',34,'start']], followRows) : empty('لا يوجد طلاب متعثرون في هذه الفترة.'))}`,
    note:'للاستخدام الإداري. النسب من الطلاب الذين تم تقديرهم.'});
}
