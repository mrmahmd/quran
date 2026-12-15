import { brandLockup, platformName, schoolName } from './brand.mjs';
import { formatTestParts, nominationGroups } from './khairkom-model.mjs?v=nasfirst';
import { levelLabel } from './khairkom-levels.mjs?v=1';
import {summarizeMonthlyTeachers} from './monthly-progress-model.mjs?v=periods3c';
import {mergeMonthlyRoster,rosterMonth} from './monthly-model.mjs?v=periods3c';
import {monthHistoryOnly,weekHistoryOnly} from './class-change.mjs?v=3';
import {buildMonthlyReadingTable} from './monthly-report-view.mjs?v=periods3c';

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[character]);
const dateText = value => value ? new Intl.DateTimeFormat('ar-EG', {day:'numeric', month:'long', year:'numeric', timeZone:'UTC'}).format(new Date(`${value}T00:00:00Z`)) : '—';
const printedAt = () => new Intl.DateTimeFormat('ar-EG', {dateStyle:'medium', timeStyle:'short', timeZone:'Asia/Riyadh'}).format(new Date());
const cell = (value, className = '') => `<td${className ? ` class="${className}"` : ''}>${escapeHtml(value ?? '—')}</td>`;
const empty = message => `<div class="report-empty">${escapeHtml(message)}</div>`;
function shell({kind, title, subtitle, term, period, stats, body, note}) {
  return `<article class="report-document report-${kind}" dir="rtl"><header class="report-hero"><div class="report-identity">${brandLockup()}</div><div class="report-label">${escapeHtml(kind === 'monthly' ? 'التقارير الشهرية' : kind === 'weekly' ? 'المتابعة الأسبوعية' : kind === 'champions' ? 'فرسان الأسبوع' : kind === 'levels' ? 'مستوى الطالب' : 'جمعية خيركم')}</div><h1>${escapeHtml(title)}</h1><p>${escapeHtml(subtitle)}</p><div class="report-meta"><span>${escapeHtml(term || 'الفصل الدراسي')}</span><span>${escapeHtml(period || 'جميع الفترات')}</span></div></header><div class="report-body"><section class="report-stats">${stats.map(([number,label,tone])=>`<div class="report-stat ${tone || ''}"><strong>${escapeHtml(number)}</strong><span>${escapeHtml(label)}</span></div>`).join('')}</section>${body}${note ? `<aside class="report-note">${escapeHtml(note)}</aside>` : ''}</div><footer class="report-footer"><span>${platformName} · ${schoolName}</span><span>أُعدّ في ${escapeHtml(printedAt())}</span></footer></article>`;
}
function table(headers, rows) {
  return `<div class="report-table-wrap"><table class="report-table"><thead><tr>${headers.map(header=>`<th scope="col">${escapeHtml(header)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
}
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
      return `<tr><td class="report-index">${index+1}</td><th scope="row">${escapeHtml(student.full_name)}</th>${cell(student.source_class || teacher.class_name)}${['memorization','revision','improvement','commitment'].map(field=>cell(done ? score[field] : '—')).join('')}${cell(done ? (score.bonus_memorization || 0)+(score.bonus_revision || 0) : '—')}<td class="${done?'report-total':''}"><bdi dir="ltr">${done?`${escapeHtml(score.total)} / 12`:'—'}</bdi></td>${cell(done ? 'تم التقييم' : 'بانتظار التقييم',done?'report-done':'report-wait')}</tr>`;
    });
    return `<section class="report-section"><div class="report-section-head"><div><span class="report-class">${escapeHtml(teacher.ring_name || teacher.class_name)}</span><h2>${escapeHtml(teacher.full_name)}</h2></div><div class="report-section-status">${review?.status==='submitted'?'✓ تقييم معتمد':'◷ بانتظار الاعتماد'}<small>${rated} من ${students.length} طلاب</small></div></div>${students.length ? table(['م','اسم الطالب','الفصل','الحفظ','المراجعة','التحسن','الالتزام','التميز','المجموع','الحالة'], rows) : empty('لم تُضف أسماء طلاب لهذه الحلقة بعد.')}</section>`;
  }).join('');
  return shell({kind:'weekly',title:teacherUsername?'تقرير تقييم الحلقة':'تقرير التقييم الأسبوعي المجمّع',subtitle:'تقييمات الطلاب كما سجّلها المعلمون؛ الشرطة تعني عدم وجود تقييم محفوظ.',term:term?.name,period:`الأسبوع ${weekNumber} · ${dateText(week)} إلى ${dateText(weekEnd)}`,stats:[[included.length,'الحلقات المشمولة','blue'],[totalStudents,'إجمالي الطلاب','cyan'],[totalRated,'طلاب تم تقييمهم','green'],[approved,'حلقات اعتمدت التقييم','gold']],body:sections || empty('لا توجد حلقات في هذه الفترة.'),note:'هذا التقرير للمتابعة الإدارية. فارس الأسبوع اختيار يدوي مستقل عن مجموع النقاط.'});
}
export function buildKhairkomReport({term, teachers, data, filterLabel, period = 1}) {
  const names = new Map((data?.students || []).map(s=>[s.id,s]));
  const owners = new Map(teachers.map(t=>[t.username,t]));
  const rows = data?.rows || [];
  const nominated = new Set(rows.map(r=>r.teacher_username));
  const body = nominationGroups(rows,period).map(group => {
    const memorization = group.type === 'memorization';
    const title = period >= 3 ? group.title : 'الأسماء وأجزاء الاختبار';
    const headers = ['م','الطالب المرشح','الفصل','رقم الهوية','المعلم'];
    const withLevel = !memorization && period === 4;
    if (memorization) headers.push('أجزاء الاختبار');
    if (withLevel) headers.push('مستوى تحسين التلاوة');
    const entries = group.rows.map((row,index)=>{
      const student=names.get(row.student_id), teacher=owners.get(row.teacher_username);
      return `<tr><td class="report-index">${index+1}</td><th scope="row">${escapeHtml(student?.full_name || 'طالب مؤرشف')}</th>${cell(student?.source_class || teacher?.class_name)}<td dir="ltr" class="report-id">${escapeHtml(row.identity_number || 'لم يُسجّل')}</td>${cell(teacher?.full_name || row.teacher_username)}${memorization?cell(formatTestParts(row.test_parts,period),'report-parts'):withLevel?cell(levelLabel(row.recitation_level),'report-parts'):''}</tr>`;
    });
    return `<section class="report-section"><div class="report-section-head"><div><span class="report-class">${group.rows.length} طالبًا</span><h2>${title}</h2></div></div>${entries.length?table(headers,entries):empty('لا توجد ترشيحات محفوظة في هذا القسم.')}</section>`;
  }).join('');
  return shell({kind:'khairkom',title:'المرشحون لاختبارات جمعية خيركم',subtitle:period===4?'تقرير موحّد يضم المرشحين وأرقام هوياتهم، والأجزاء المختارة لمرشحي الحفظ، ومستوى مسار تحسين التلاوة لمرشحي التلاوة.':'تقرير موحّد يضم المرشحين وأرقام هوياتهم والأجزاء المختارة لمرشحي الحفظ.',term:term?.name,period:filterLabel,stats:[[rows.length,'طلاب مرشحون','green'],[nominated.size,'معلمون رشحوا','blue'],[new Set(rows.map(r=>names.get(r.student_id)?.source_class || owners.get(r.teacher_username)?.class_name).filter(value=>value && value !== '—')).size,'فصول ضمن النتائج','gold']],body,note:'أرقام الهوية مخصصة للتقرير الإداري؛ يُرجى التعامل مع النسخة المحفوظة وفق سياسة المدرسة.'});
}
export function buildChampionsReport({term, week, weekNumber, weekEnd, champions}) {
  const rows = champions || [], chosen = rows.filter(row=>row.student_name);
  const pending = rows.filter(row=>!row.student_name);
  const body = rows.length ? `<section class="champions-register"><div class="champions-register-heading"><h2>المعلم وفارس حلقته</h2><span>★ اختيارات الأسبوع ${escapeHtml(weekNumber)}</span></div>${table(['م','المعلم','فارس الأسبوع المختار','الفصل / الحلقة'],rows.map((row,index)=>`<tr class="${row.student_name?'champion-chosen':'champion-pending'}"><td class="report-index">${index+1}</td><th scope="row">${escapeHtml(row.teacher_name || row.teacher_username)}</th><td class="champion-student"><span class="champion-medal" aria-hidden="true">${row.student_name?'★':'◷'}</span><strong>${escapeHtml(row.student_name || 'لم يُختر بعد')}</strong>${row.student_name && row.note ? `<small class="champion-choice-note">${escapeHtml(row.note)}</small>` : ''}</td><td><span class="champion-ring">${escapeHtml(row.ring_name || row.class_name || '—')}</span></td></tr>`))}</section>` : empty('لا توجد حلقات لهذا الأسبوع.');
  return shell({kind:'champions',title:'فرسان الأسبوع في حلقاتنا',subtitle:'نحتفي بالاجتهاد والتحسن · اختيارات المعلمين في تقرير موحّد',term:term?.name,period:`الأسبوع ${weekNumber} · ${dateText(week)} إلى ${dateText(weekEnd)}`,stats:[[chosen.length,'فارس اختاره معلمه','gold'],[rows.length,'حلقات مشمولة','blue'],[pending.length,'حلقات بانتظار الاختيار','purple']],body,note:'فارس الأسبوع اختيار يدوي للمعلم، مستقل عن ترتيب النقاط. الأسماء تعكس أحدث الاختيارات وقت إعداد التقرير.'});
}

export function buildTeacherProgressReport({term, week, weekNumber, weekEnd, progress}) {
  const task = (label, done, required = true) => `<div class="progress-report-task ${!required ? 'not-required' : done ? 'is-done' : 'is-pending'}"><span>${escapeHtml(label)}</span><strong>${!required ? 'غير مطلوب' : done ? '✓ أنجز' : '○ لم ينجز'}</strong></div>`;
  const rows = progress.rows.map((teacher, index) => `<article class="progress-report-teacher ${teacher.weeklyComplete ? 'is-complete' : ''}"><div class="progress-report-teacher-head"><span class="progress-report-index">${index + 1}</span><div><h2>${escapeHtml(teacher.full_name)}</h2><small>${escapeHtml(teacher.ring_name || teacher.class_name || 'حلقة قرآنية')}</small></div><b>${teacher.completionPercent}%</b></div><div class="progress-report-tasks">${task('التقييم الأسبوعي', teacher.evaluation)}${task('فارس الأسبوع', teacher.champion)}${task('ترشيحات الجمعية', teacher.khairkom, progress.khairkomRequired)}</div></article>`).join('');
  const columns = progress.total > 24 ? 5 : progress.total > 18 ? 4 : 3;
  return `<article class="report-document report-progress columns-${columns}" dir="rtl"><header class="progress-report-hero"><div class="progress-report-identity">${brandLockup()}</div><div class="progress-report-title"><span>متابعة الإدارة · تقرير مباشر</span><h1>إنجاز المعلمين في الأسبوع ${escapeHtml(weekNumber)}</h1><p>${escapeHtml(term?.name || 'الفصل الدراسي')} · ${dateText(week)} — ${dateText(weekEnd)}</p></div><div class="progress-report-score"><strong>${progress.taskPercent}%</strong><span>نسبة إنجاز المهام</span></div></header><div class="progress-report-body"><div class="progress-report-summary"><span><b>${progress.total}</b> معلمًا</span><span><b>${progress.completed.weekly}</b> أنجزوا المطلوب كاملًا</span><span><b>${progress.total - progress.completed.weekly}</b> لم يكملوا بعد</span><span><b>${progress.doneTasks}/${progress.total * progress.requiredTasks}</b> مهام منجزة</span></div><div class="progress-report-grid">${rows || '<p class="progress-report-empty">لا توجد حسابات معلمين نشطة لهذا التقرير.</p>'}</div><div class="progress-report-foot"><span>التقييم مكتمل عند اعتماده لجميع الطلاب، والفارس اختيار يدوي محفوظ.${progress.khairkomRequired ? ' تُحسب الجمعية بترشيح طالب واحد على الأقل.' : ' ترشيحات الجمعية مطلوبة في الأسبوع الرابع فقط.'}</span><span>أُعدّ في ${escapeHtml(printedAt())}</span></div></div></article>`;
}

export function buildMonthlyReport({term,label,teachers,data,teacherUsername}) {
 const selected=teacherUsername?teachers.filter(t=>t.username===teacherUsername):teachers;
 const progress=summarizeMonthlyTeachers(selected,data),status={complete:'مكتمل',draft:'تقرير جزئي',missing:'لا يوجد تقرير محفوظ',empty:'بلا طلاب'};
 const summary=table(['م','المعلم','الحلقة','المكتمل / الطلاب','نسبة الاكتمال','حالة التقرير'],progress.rows.map((t,i)=>`<tr>${cell(i+1)}<th scope="row">${escapeHtml(t.full_name)}</th>${cell(t.ring_name||t.class_name)}${cell(`${t.completed} / ${t.total}`)}${cell(`${t.percent}%`,'report-total')}${cell(status[t.status],t.status==='complete'?'report-done':'report-wait')}</tr>`));
 let details='';
 if(teacherUsername){const report=data.reports.find(r=>r.teacher_username===teacherUsername),entries=data.entries.filter(e=>e.report_id===report?.id&&e.teacher_username===teacherUsername),students=data.students.filter(s=>s.teacher_username===teacherUsername),rows=mergeMonthlyRoster(students,entries,[],{historyOnly:monthHistoryOnly(data.classChanges,teacherUsername,report?.month_start||data.month),month:rosterMonth(data.rosterExceptions,teacherUsername,report?.month_start||data.month)});
  details='<section class="monthly-report-detail"><h2>مقدار الحفظ والمراجعة لكل طالب</h2>'+buildMonthlyReadingTable({students,rows,className:selected[0]?.class_name,requireRange:(data.rangeRules||[]).some(rule=>rule.teacher_username===selected[0]?.username)})+'</section>';
 }
 const ring=progress.rows[0],stats=teacherUsername?[[ring?.total||0,'طلاب الحلقة','teal'],[ring?.completed||0,'بيانات مكتملة','gold'],[(ring?.total||0)-(ring?.completed||0),'بيانات تحتاج استكمالًا','purple']]:[[`${progress.percent}%`,'إنجاز المعلمين','teal'],[progress.completed,'معلمون انتهوا','gold'],[progress.partial,'تقارير جزئية','gold'],[progress.pending,'لم يحفظوا تقريرًا','purple']];
 return shell({kind:'monthly',title:teacherUsername?'تقرير الحفظ والمراجعة الشهري':'إنجاز المعلمين · التقرير الشهري',subtitle:teacherUsername?`${selected[0]?.full_name||''} · ${selected[0]?.ring_name||selected[0]?.class_name||''}`:'متابعة تقارير جميع الحلقات حسب آخر بيانات محفوظة.',term:term?.name,period:label,stats,body:teacherUsername?details:summary,note:teacherUsername?'مقادير الحفظ والمراجعة كما حفظها المعلم. تظهر البيانات الناقصة بوضوح، وتبقى بيانات الطلاب المؤرشفين المسجّلة في التقرير محفوظة.':'يُعدّ التقرير منتهيًا بعد حفظ بيانات جميع طلاب الحلقة. الطالب الغائب لا يمنع الاكتمال. الحلقات بلا طلاب لا تدخل في نسبة الإنجاز.'});
}

// «مستوى الطالب»: the school summary of one period, or one ring's students (teacherUsername).
const levelNames = {excellent:'ممتاز', average:'متوسط', struggling:'متعثر'};
const percent = value => `${Math.round(value * 100)}%`;
export function buildStudentLevelsReport({term, period, summary, follow = [], movement = null, ring = null}) {
  const periodText = period ? `${period.name} · ${dateText(period.starts_on)} إلى ${dateText(period.ends_on)}` : '';
  if (ring) {
    const rows = ring.students.map((student, index) => `<tr>${cell(index + 1)}<th scope="row">${escapeHtml(student.full_name)}</th>${cell(student.source_class || ring.teacher.class_name)}${cell(levelNames[student.level] || 'لم يُقدَّر', student.level ? `report-level-${student.level}` : 'report-wait')}${cell(student.note || '—')}</tr>`);
    const counts = ['excellent','average','struggling'].map(key => ring.students.filter(student => student.level === key).length);
    return shell({kind:'levels', title:`مستوى طلاب الحلقة · ${ring.teacher.full_name}`, subtitle:'تقدير المعلم لكل طالب في الفترة: ممتاز، متوسط، متعثر.', term:term?.name, period:periodText,
      stats:[[counts[0],'ممتاز','green'],[counts[1],'متوسط','gold'],[counts[2],'متعثر','purple'],[ring.students.filter(student => !student.level).length,'لم يُقدَّر','blue']],
      body: rows.length ? table(['م','اسم الطالب','الفصل','المستوى','ملاحظة المعلم'], rows) : empty('لا يوجد طلاب في هذه الحلقة.'),
      note:'للاستخدام الإداري. «متعثر» تقدير للمتابعة والدعم.'});
  }
  const rings = summary.rows.filter(row => row.status !== 'empty').map((row, index) => `<tr>${cell(index + 1)}<th scope="row">${escapeHtml(row.full_name)}</th>${cell(row.ring_name || row.class_name)}${cell(row.counts.excellent,'report-level-excellent')}${cell(row.counts.average,'report-level-average')}${cell(row.counts.struggling,'report-level-struggling')}${cell(`${row.rated} / ${row.total}`)}${cell(row.status === 'complete' ? 'مكتمل' : row.status === 'partial' ? 'جزئي' : 'لم يبدأ', row.status === 'complete' ? 'report-done' : 'report-wait')}</tr>`);
  const followRows = follow.map((row, index) => `<tr>${cell(index + 1)}<th scope="row">${escapeHtml(row.name)}</th>${cell(row.className || row.teacher?.class_name)}${cell(row.teacher?.full_name)}${cell(row.note)}</tr>`);
  const movementText = movement?.compared ? `<aside class="report-note">مقارنة بالفترة السابقة لـ ${movement.compared} طالبًا: تحسّن ${movement.improved} · ثبت ${movement.same} · تراجع ${movement.declined}.</aside>` : '';
  return shell({kind:'levels', title:'مستوى الطلاب على مستوى المدرسة', subtitle:'تقدير كل معلم لطلاب حلقته في الفترة: ممتاز، متوسط، متعثر.', term:term?.name, period:periodText,
    stats:[[percent(summary.percents.excellent),'ممتاز','green'],[percent(summary.percents.average),'متوسط','gold'],[percent(summary.percents.struggling),'متعثر','purple'],[`${summary.teachersComplete} / ${summary.teachersTotal}`,'معلمون أكملوا','blue']],
    body:`<h2 class="report-subtitle">الحلقات</h2>${rings.length ? table(['م','المعلم','الحلقة','ممتاز','متوسط','متعثر','المُقدَّرون','الحالة'], rings) : empty('لم يُسجَّل أي تقدير بعد.')}${movementText}<h2 class="report-subtitle">قائمة المتابعة · الطلاب المتعثرون (${follow.length})</h2>${followRows.length ? table(['م','اسم الطالب','الفصل','المعلم','سبب التعثر'], followRows) : empty('لا يوجد طلاب متعثرون في هذه الفترة.')}`,
    note:'للاستخدام الإداري. النسب من الطلاب المُقدَّرين.'});
}