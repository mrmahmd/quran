// صفحة «ترشيحات خيركم» عند الإدارة (ومن له صلاحية عرض التقرير): شريط التحكم بالدورة، ثم لوحة الإنجاز،
// ثم بطاقات المعلمين (الإدارة فقط)، ثم قائمة المرشحين بفلاترها. ملف عرض فقط: الأحداث في dashboard.mjs.
import { foldSection } from './fold-section.mjs?v=1';
import { nominationGroups, nominationRoundLabels, juzName, testPartLabel, formatTestParts, openRound } from './khairkom-model.mjs?v=nasfirst';
import { levelChip, levelInfo, missingLevels, validLevel } from './khairkom-levels.mjs?v=1';

const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const num = value => new Intl.NumberFormat('ar-EG').format(value);
const nNominees = n => n === 0 ? 'لا مرشحين' : n === 1 ? 'مرشح واحد' : n === 2 ? 'مرشحان' : `${num(n)} ${n <= 10 ? 'مرشحين' : 'مرشحًا'}`;
const nTeachers = n => n === 1 ? 'معلم واحد' : n === 2 ? 'معلمان' : `${num(n)} ${n >= 3 && n <= 10 ? 'معلمين' : 'معلمًا'}`;
const percentOf = (part, whole) => whole ? Math.min(100, Math.round(part * 100 / whole)) : 0;

export const TEACHER_FILTERS = [
  { key: 'all', label: 'الكل' },
  { key: 'pending', label: 'لم ينجز' },
  { key: 'done', label: 'أنجز' },
  { key: 'empty', label: 'بلا مرشحين' },
];
const STATUS_ORDER = { pending: 0, done: 1, empty: 2 };

// One line per teacher: reviewed or not, how many nominees (memorization / recitation), out of how many active students.
export function teacherNominationStats({ teachers = [], rows = [], sets = [], students = [], period = 1 }) {
  const reviewed = new Set(sets.map(row => row.teacher_username));
  const ringSize = new Map();
  for (const student of students) if (student.active !== false) ringSize.set(student.teacher_username, (ringSize.get(student.teacher_username) || 0) + 1);
  return teachers.map((teacher, order) => {
    const own = rows.filter(row => row.teacher_username === teacher.username);
    const [memo, recite] = nominationGroups(own, period);
    const done = reviewed.has(teacher.username), total = own.length, size = ringSize.get(teacher.username) || 0;
    return {
      username: teacher.username, full_name: teacher.full_name, ring: teacher.ring_name || teacher.class_name || '',
      done, total, memorization: memo.rows.length, recitation: recite?.rows.length || 0, ringSize: size,
      missingLevels: period === 4 ? missingLevels(own).length : 0,
      percent: percentOf(total, size), status: !done ? 'pending' : total ? 'done' : 'empty', order,
    };
  });
}

export function filterTeacherStats(stats, { status = 'all', search = '' } = {}) {
  const query = search.trim();
  return stats
    .filter(row => status === 'all' || row.status === status)
    .filter(row => !query || row.full_name.includes(query) || row.ring.includes(query))
    .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.order - b.order);
}

export function reminderText({ name, ring, round }) {
  return `السلام عليكم ورحمة الله وبركاته، أستاذ ${name} 🌿\n`
    + `نذكّركم بمراجعة ترشيحات جمعية خيركم (${round}) لحلقة ${ring} وحفظها في منصة يسرناه.\n`
    + 'إن لم يكن في الحلقة مرشحون فنرجو تأكيد ذلك من الصفحة نفسها حتى تُحسب المراجعة.\n'
    + 'جزاكم الله خيرًا.';
}

function levelsBar({ admin, levelsOpen, termActive, rows }) {
  const recite = rows.filter(r => Array.isArray(r.test_parts) && r.test_parts.length === 0 && !r.external);
  const missing = missingLevels(rows).length;
  return `<div class="kx-state kx-levels-state ${levelsOpen ? 'is-open' : 'is-closed'}"><i></i><div><strong>استكمال مستوى التلاوة · ${levelsOpen ? 'مفتوح للمعلمين' : 'مغلق'}</strong><small>${recite.length ? `مرشحو التلاوة: حُدّد مستوى ${num(recite.length - missing)} من ${num(recite.length)}${missing ? ` · الباقي ${num(missing)}` : ' · اكتملت ✓'}.` : 'لا يوجد مرشحون للتلاوة بعد.'} ${levelsOpen ? 'يحدّد المعلم المستوى فقط، والترشيح نفسه يبقى مغلقًا.' : 'الإدارة تستطيع تحديد المستوى من جدول التلاوة.'}</small></div>${admin ? `<button class="kx-switch ${levelsOpen ? '' : 'closed'}" id="toggle-khairkom-levels" type="button" role="switch" aria-checked="${levelsOpen}" ${termActive ? '' : 'disabled'}>${levelsOpen ? '🔒 إغلاق الاستكمال' : '🔓 فتح استكمال المستوى'}</button>` : ''}</div>`;
}

function controlBar({ period, rounds, admin, open, termActive, levels = '' }) {
  const pills = rounds.map(p => `<button type="button" role="tab" class="kx-round ${p === period ? 'is-on' : ''}" aria-selected="${p === period}" data-khairkom-period-pick="${p}"><small>الدورة</small>${esc(nominationRoundLabels[p].replace('الترشيح ', ''))}</button>`).join('');
  const label = nominationRoundLabels[period];
  const state = period === 1
    ? '<div class="kx-state is-week"><i></i><div><strong>مرتبط بالأسبوع الرابع</strong><small>يُفتح ويُغلق مع أسابيع الفصل.</small></div></div>'
    : `<div class="kx-state ${open ? 'is-open' : 'is-closed'}"><i></i><div><strong>${open ? 'مفتوح للمعلمين' : 'مغلق'}</strong><small>${open ? 'يستطيع المعلمون حفظ الترشيحات الآن.' : 'المعلمون يستعرضون المحفوظ فقط.'}</small></div>${admin ? `<button class="kx-switch ${open ? '' : 'closed'}" id="toggle-khairkom-round" type="button" role="switch" aria-checked="${open}" ${termActive ? '' : 'disabled'}>${open ? '🔒 إغلاق' : '🔓 فتح'} ${esc(label)}</button>` : ''}</div>`;
  return `<section class="kx-control"><div class="kx-rounds" role="tablist" aria-label="دورة ترشيحات خيركم">${pills}</div>${state}${levels}</section>`;
}

function overviewPanel({ stats, rows, period, teachersCount }) {
  const doneCount = stats.filter(row => row.status !== 'pending').length;
  const pct = percentOf(doneCount, teachersCount);
  const [memo, recite] = nominationGroups(rows, period);
  const tile = (tone, value, label, hint) => `<div class="kx-tile is-${tone}"><b>${num(value)}</b><span>${label}</span>${hint ? `<small>${hint}</small>` : ''}</div>`;
  return `<section class="kx-overview">
    <div class="kx-ring" style="--p:${pct}" role="img" aria-label="نسبة الإنجاز ${pct}٪"><div><b>${num(pct)}<small>٪</small></b><span>نسبة الإنجاز</span></div></div>
    <div class="kx-overview-text"><p class="kx-eyebrow">إنجاز ${esc(nominationRoundLabels[period])}</p><h3>${num(doneCount)} من ${nTeachers(teachersCount)} راجعوا ترشيحاتهم</h3><div class="kx-bar"><i style="width:${pct}%"></i></div><p>يُحسب المعلم منجزًا إذا حفظ ترشيحاته، أو أكّد أنه لا يوجد مرشحون في حلقته.</p></div>
    <div class="kx-tiles">
      ${tile('teal', memo.rows.length, 'مرشحو الحفظ')}
      ${openRound(period) ? tile('violet', recite.rows.length, 'مرشحو تحسين التلاوة', period === 4 && recite.rows.length ? (missingLevels(recite.rows).length ? `⚠ ${num(missingLevels(recite.rows).length)} بلا مستوى` : '✓ المستويات مكتملة') : '') : tile('violet', rows.length, 'إجمالي المرشحين')}
      ${tile('green', doneCount, 'معلمون أنجزوا')}
      ${tile('amber', teachersCount - doneCount, 'لم ينجزوا بعد', teachersCount - doneCount ? 'تجدهم أول القائمة' : 'الكل أنجز 🎉')}
    </div></section>`;
}

function teacherCard(row, { canMessage, activeTeacher }) {
  const badge = { done: '✓ أنجز', pending: '○ لم ينجز', empty: '— بلا مرشحين' }[row.status];
  const split = row.total ? `<span class="kx-split"><span class="is-memo">حفظ ${num(row.memorization)}</span>${row.recitation ? `<span class="is-recite">تلاوة ${num(row.recitation)}</span>` : ''}</span>` : '';
  const meter = row.status === 'pending' ? (row.ringSize ? `<div class="kx-meter"><div><span>${num(row.ringSize)} طالبًا في الحلقة</span></div></div>` : '')
    : row.ringSize
    ? `<div class="kx-meter"><div><span>${nNominees(row.total)} من ${num(row.ringSize)} طالبًا</span><b>${num(row.percent)}٪</b></div><div class="kx-bar"><i style="width:${row.percent}%"></i></div></div>`
    : `<div class="kx-meter"><div><span>${nNominees(row.total)}</span></div></div>`;
  const note = row.status === 'pending' ? '<p class="kx-note">لم يحفظ ترشيحاته في هذه الدورة بعد.</p>' : row.status === 'empty' ? '<p class="kx-note">أكّد أنه لا يوجد مرشحون في حلقته.</p>'
    : row.missingLevels ? `<p class="kx-note">⚠ لم يحدّد مستوى التلاوة لـ ${nNominees(row.missingLevels)}.</p>` : '';
  const actions = [
    row.total ? `<button type="button" class="kx-link ${activeTeacher === row.username ? 'is-on' : ''}" data-kx-show-teacher="${esc(row.username)}">${activeTeacher === row.username ? '✕ إلغاء العرض' : '👁 عرض مرشحيه'}</button>` : '',
    row.status === 'pending' && canMessage(row.username) ? `<button type="button" class="kx-wa" data-kx-remind="${esc(row.username)}">📲 تذكير واتساب</button>` : '',
  ].join('');
  return `<article class="kx-card is-${row.status}"><header><div><strong>${esc(row.full_name)}</strong><small><bdi>${esc(row.ring)}</bdi></small></div><span class="kx-badge">${badge}</span></header>${meter}${split}${note}${actions ? `<footer>${actions}</footer>` : ''}</article>`;
}

function teachersSection({ stats, teacherFilter, teacherSearch, canMessage, activeTeacher }) {
  const counts = Object.fromEntries(TEACHER_FILTERS.map(f => [f.key, f.key === 'all' ? stats.length : stats.filter(r => r.status === f.key).length]));
  const visible = filterTeacherStats(stats, { status: teacherFilter, search: teacherSearch });
  const chips = TEACHER_FILTERS.map(f => `<button type="button" class="kx-chip is-${f.key} ${teacherFilter === f.key ? 'is-on' : ''}" data-kx-teacher-filter="${f.key}">${f.label}<b>${num(counts[f.key])}</b></button>`).join('');
  const summary = `لم ينجز <b>${num(counts.pending)}</b> · أنجز ${num(counts.done)} · بلا مرشحين ${num(counts.empty)}`;
  return foldSection('khairkom-teachers', 'إنجاز كل معلم', summary, `<div class="kx-fold kx-teachers">
    <div class="kx-tools"><div class="kx-chips">${chips}</div><label class="kx-search"><span aria-hidden="true">⌕</span><input type="search" data-kx-teacher-search value="${esc(teacherSearch)}" placeholder="ابحث باسم المعلم أو الحلقة" aria-label="بحث في المعلمين"></label></div>
    ${visible.length ? `<div class="kx-grid">${visible.map(row => teacherCard(row, { canMessage, activeTeacher })).join('')}</div>` : '<p class="kx-empty">لا يوجد معلمون مطابقون.</p>'}
  </div>`);
}

function nomineesSection({ data, rows, allRows, period, filters, tab, owners, identityEditor, canManage, filterLabel, canSetLevels }) {
  const studentNames = new Map(data.students.map(s => [s.id, s]));
  const teacherNames = new Map(owners.map(t => [t.username, t]));
  const classes = [...new Set(data.students.map(s => s.source_class || teacherNames.get(s.teacher_username)?.class_name || '').filter(Boolean))].sort();
  const usedParts = [...new Set([...allRows.flatMap(row => row.test_parts || []), ...filters.parts])].sort((a, b) => (b === 31) - (a === 31) || a - b);
  const groups = nominationGroups(rows, period);
  const current = groups.find(g => g.type === tab) || groups[0];
  const anyFilter = filters.teacher || filters.className || filters.parts.length;
  const tabs = groups.length > 1 ? `<div class="kx-tabs" role="tablist">${groups.map(g => `<button type="button" role="tab" class="${g.type === current.type ? 'is-on' : ''}" aria-selected="${g.type === current.type}" data-kx-tab="${g.type}">${g.title}<b>${num(g.rows.length)}</b></button>`).join('')}</div>` : '';
  const memorization = current.type === 'memorization';
  const withLevel = !memorization && period === 4;
  const levelCell = row => {
    const level = levelInfo(row.recitation_level);
    const button = canSetLevels && !row.external ? `<button type="button" class="kx-level-btn" data-kx-level="${esc(row.set_id)}" data-nomination-student="${esc(row.student_id)}">${validLevel(row.recitation_level) ? '✎ تغيير' : '＋ تحديد المستوى'}</button>` : '';
    return `<td><div class="kx-level-cell">${levelChip(row.recitation_level)}${level ? `<span class="lv-syllabus">${esc(level.syllabus)}</span>` : ''}${button}</div></td>`;
  };
  const chip = part => `<button type="button" class="kx-part ${filters.parts.includes(part) ? 'is-on' : ''}" data-kx-part="${part}" title="${esc(testPartLabel(part, period))}">${part === 31 ? 'من الناس للضحى' : `${num(part)}<small>${esc(juzName(part).replace('جزء ', ''))}</small>`}</button>`;
  const table = current.rows.length ? `<div class="kx-table-wrap"><table class="kx-table"><thead><tr><th>م</th><th>الطالب المرشح</th><th>الفصل</th><th>رقم الهوية</th><th>المعلم</th>${memorization ? '<th>أجزاء الاختبار</th>' : withLevel ? '<th>مستوى تحسين التلاوة</th>' : ''}</tr></thead><tbody>${current.rows.map((row, index) => {
    const owner = teacherNames.get(row.teacher_username), student = studentNames.get(row.student_id);
    return `<tr><td class="kx-idx">${num(index + 1)}</td><th scope="row">${esc(student?.full_name || 'طالب مؤرشف')}</th><td><bdi dir="ltr">${esc(student?.source_class || owner?.class_name || '—')}</bdi></td><td><span class="kx-id ${row.identity_number ? '' : 'is-missing'}"><bdi dir="ltr">${esc(row.identity_number || 'لم يُسجّل')}</bdi></span>${identityEditor && canManage ? `<button class="kx-edit" data-edit-nomination="${esc(row.set_id)}" data-nomination-student="${esc(row.student_id)}" title="تعديل المرشح">✎ تعديل</button>` : ''}</td><td>${esc(owner?.full_name || row.teacher_username)}</td>${memorization ? `<td><span class="kx-parts">${esc(formatTestParts(row.test_parts, period))}</span></td>` : withLevel ? levelCell(row) : ''}</tr>`;
  }).join('')}</tbody></table></div>` : `<p class="kx-empty">${anyFilter ? 'لا توجد نتائج مطابقة للفلاتر.' : 'لا يوجد مرشحون في هذا القسم بعد.'}</p>`;
  const summary = `<b>${num(rows.length)}</b> ${anyFilter ? 'مرشحًا مطابقًا للفلاتر' : 'مرشحًا'}${groups.length > 1 ? ` · حفظ ${num(groups[0].rows.length)} · تلاوة ${num(groups[1].rows.length)}` : ''}`;
  return foldSection('khairkom-list', 'المرشحون واختباراتهم', summary, `<div class="kx-fold kx-nominees" id="kx-nominees">
    <div class="kx-filter-head"><p class="kx-filter-label">${esc(filterLabel)}</p>${anyFilter ? '<button class="kx-reset" id="reset-nomination-filters" type="button">✕ إلغاء الفلاتر</button>' : ''}</div>
    <div class="kx-filters">
      <label>المعلم<select data-nomination-filter="teacher"><option value="">جميع المعلمين</option>${owners.map(t => `<option value="${esc(t.username)}" ${filters.teacher === t.username ? 'selected' : ''}>${esc(t.full_name)}</option>`).join('')}</select></label>
      <label>الفصل<select data-nomination-filter="className"><option value="">جميع الفصول</option>${classes.map(c => `<option ${filters.className === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
      ${usedParts.length ? `<label>مطابقة الأجزاء<select data-nomination-filter="mode"><option value="all" ${filters.mode === 'all' ? 'selected' : ''}>كل الأجزاء المحددة معًا</option><option value="any" ${filters.mode === 'any' ? 'selected' : ''}>أي جزء منها</option></select></label>` : ''}
    </div>
    ${usedParts.length ? `<div class="kx-parts-filter"><span>أجزاء الاختبار</span><div>${usedParts.map(chip).join('')}</div></div>` : ''}
    ${tabs}${table}
  </div>`);
}

export function khairkomAdminMarkup(o) {
  const { admin, data, rows, period, rounds, open, termActive, nominationAdder, canManage } = o;
  const teachers = data.teachers;
  const stats = teacherNominationStats({ teachers, rows: data.rows || [], sets: data.sets || [], students: o.ringStudents || [], period });
  const nominatedTeachers = new Set(rows.map(r => r.teacher_username)).size;
  const buttons = [
    nominationAdder && canManage ? '<button class="kx-btn is-solid" id="add-supervised-nominee" type="button">＋ إضافة طالب</button>' : '',
    '<button class="kx-btn" id="refresh-khairkom" type="button">↻ تحديث</button>',
    admin && period !== 1 ? '<button class="kx-btn" id="preview-khairkom-teachers" type="button">▤ تقرير الإنجاز PDF</button>' : '',
    '<button class="kx-btn is-gold" id="print-khairkom" type="button">⎙ تقرير المرشحين PDF</button>',
  ].join('');
  return `<div class="kx">
    <header class="kx-hero"><div><p class="kx-kicker">جمعية خيركم · ${esc(nominationRoundLabels[period])}</p><h2>ترشيحات خيركم</h2><p>${num((data.rows || []).length)} ${(data.rows || []).length === 1 ? 'طالب مرشح' : 'طالبًا مرشحًا'} من ${nTeachers(nominatedTeachers)} · التقرير يُجمَع تلقائيًا من لوحات المعلمين.</p></div><div class="kx-actions">${buttons}</div></header>
    ${controlBar({ period, rounds, admin, open, termActive, levels: period === 4 ? levelsBar({ admin, levelsOpen: o.levelsOpen, termActive, rows: data.rows || [] }) : '' })}
    ${overviewPanel({ stats, rows: data.rows || [], period, teachersCount: teachers.length })}
    ${admin ? teachersSection({ stats, teacherFilter: o.teacherFilter, teacherSearch: o.teacherSearch, canMessage: o.canMessage, activeTeacher: o.filters.teacher }) : ''}
    ${nomineesSection({ data, rows, allRows: data.rows || [], period, filters: o.filters, tab: o.tab, owners: teachers, identityEditor: o.identityEditor, canManage, filterLabel: o.filterLabel, canSetLevels: o.canSetLevels })}
  </div>`;
}
