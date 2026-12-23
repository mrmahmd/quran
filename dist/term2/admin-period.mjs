// تقارير الفترة عند الإدارة: الإنجاز، والحفظ والمراجعة، والمقارنة، ومستوى الطلاب في صفحة واحدة.
// الحسابات من نفس وحدات الشكل الحالي، فالأرقام واحدة في الشكلين.
import { isPeriodTwo, mergeMonthlyRoster, monthlyAbsent, monthlyLabel, monthlyProblem, reportMonths, rosterMonth } from '../assets/monthly-model.mjs';
import { summarizeMonthlyTeachers } from '../assets/monthly-progress-model.mjs';
import { amountSummary, openMonthlyEditor } from '../assets/monthly-editor.mjs?v=4';
import { periodWeeks } from '../assets/period-one-model.mjs';
import { ayatByMonth, buildMonthlyComparison, comparisonKinds, hasRecordedComparison, memorizationOutlierLimit, summarizeMonthlyComparison } from '../assets/monthly-comparison-model.mjs';
import { buildJuzReport, juzCategories } from '../assets/monthly-juz-report.mjs';
import { classChangeFor, monthBeforeChange, monthHistoryOnly } from '../assets/class-change.mjs';
import { LEVELS, followUpList, levelLabel, levelMovement, mergeLevelRoster, summarizeLevels } from '../assets/student-levels-model.mjs';
import { notePlaceholder, teacherComparisonText, whatsappLink, whatsappNumber } from '../assets/whatsapp-message.mjs';

export const PERIOD_TABS = { monthlyProgress: 'الإنجاز', monthly: 'الحفظ والمراجعة', monthlyComparison: 'المقارنة', levels: 'مستوى الطلاب' };
const KINDS = Object.keys(comparisonKinds);
const byName = (a, b) => a.localeCompare(b, 'ar', { numeric: true });

// One ring's report as it is saved: who belongs to it, each amount, and whether it is complete.
export function reportRows({ data, username, month, term }) {
  const report = data.reports.find(r => r.teacher_username === username) || null;
  const entries = data.entries.filter(e => e.report_id === report?.id && e.teacher_username === username);
  const options = { requireRange: (data.rangeRules || []).some(r => r.teacher_username === username), periodTwo: isPeriodTwo(term, month) };
  const own = data.students.filter(s => s.teacher_username === username);
  const merged = mergeMonthlyRoster(own, entries, [], { historyOnly: monthHistoryOnly(data.classChanges, username, month), month: rosterMonth(data.rosterExceptions, username, month) });
  const rows = own.filter(s => merged.has(s.id)).map(student => { const row = merged.get(student.id); return { student, row, state: monthlyAbsent(row) ? 'absent' : monthlyProblem(row, options) ? 'missing' : 'complete' }; });
  return { report, options, rows: rows.sort((a, b) => byName(a.student.full_name, b.student.full_name)) };
}
// The two periods compared: periods of different lengths by their average ayat a week, the first two by their totals.
export function comparisonScope(term, mode) {
  const months = reportMonths(term), weeks = periodWeeks(term), at = mode === 'p23' && months[2] ? 1 : 0;
  return { months: [months[at], months[at + 1]], weeks: at ? [weeks[1], weeks[2]] : null, names: [at, at + 1].map(k => monthlyLabel(term, months[k])) };
}
export function schoolComparison({ school, teachers, weeks }) {
  return teachers.map(teacher => {
    const own = school.students.filter(s => s.teacher_username === teacher.username), [first, second] = school.entries.map(list => list.filter(e => e.teacher_username === teacher.username));
    if (!first.length && !second.length) return null;
    return { teacher, both: !!first.length && !!second.length, changes: summarizeMonthlyComparison(own, first, second, buildMonthlyComparison(own, first, second, { weeks }), { weeks }).changes };
  }).filter(Boolean).sort((a, b) => (b.changes.memorization.rate ?? -99) - (a.changes.memorization.rate ?? -99));
}

// The level period shown first: the open one of today, else the last that has begun.
export function currentLevelPeriod(periods, now = new Date().toISOString().slice(0, 10)) {
  return periods.find(p => p.is_open && p.starts_on <= now && p.ends_on >= now) || periods.filter(p => p.starts_on <= now).at(-1) || periods[0] || null;
}

export function createAdminPeriod({ api, state, ui }) {
  const { ar, esc, i, per, meter, head, pressed, students, teachersN, monthSelect, confirm, ask, buttons, toast, errorText, failed, render, day } = ui;
  let focus = 'all', show = 'all', sort = 'name', ring = '', mode = '', skip = false, levelId = '', levelRing = '', levelView = 'rings', making = '';
  let data = null, problem = '', asked = '', turn = 0, on = false, phones = new Map();

  const tab = () => state().section, overview = () => ['monthlyProgress', 'monthly'].includes(tab());
  const number = value => ar(Math.round(value)), tenth = value => ar(Math.round(value * 10) / 10);
  const modeNow = () => mode || (isPeriodTwo(state().term, state().month) ? 'p23' : 'p12');
  const ringNow = () => ring || state().school[0]?.username || '';
  const key = () => { const { term, month } = state(); return [term.id, overview() ? `o|${month}` : tab() === 'levels' ? `l|${levelId}` : `c|${modeNow()}|${ring}`].join('|'); };
  const label = () => monthlyLabel(state().term, state().month);
  const title = t => esc(t.ring_name || t.class_name || '');
  const box = (text, retry) => `<div class="wkno"><p role="status">${esc(text)}</p>${retry ? '<button class="btn" data-a="pdRetry">أعد المحاولة</button>' : ''}</div>`;
  const loading = () => problem ? box(problem, true) : box('جارٍ التحميل…');
  const pdf = (id, text) => `<button class="btn" data-a="pdPdf" data-v="${id}" ${making ? 'disabled' : ''}>${making === id ? 'جارٍ تجهيز الملف…' : text}</button>`;
  const seg = (action, items, now, name) => `<div class="seg" role="group" aria-label="${name}">${items.map(([v, t]) => `<button data-a="${action}" data-v="${v}" ${pressed(now === v)}>${t}</button>`).join('')}</div>`;
  const before = (username, month) => { const change = classChangeFor(data?.classChanges, username); return monthBeforeChange(change, month) ? ` <small class="was">طلاب ${esc(change.class_before)} وقتها</small>` : ''; };
  function picker(school = false) {
    const list = [...(school ? [{ username: '', ring: 'المدرسة كلها', name: '' }] : []), ...state().school], now = school ? ring : ringNow(), at = list.findIndex(r => r.username === now), to = k => list[(at + k + list.length) % list.length]?.username || '';
    return `<div class="rgp"><button class="btn x" data-a="pdRing" data-v="${esc(to(-1))}" aria-label="الحلقة السابقة">‹</button><select id="pdring" aria-label="الحلقة">${list.map(r => `<option value="${esc(r.username)}" ${r.username === now ? 'selected' : ''}>${esc(r.ring)}${r.name ? `، ${esc(r.name)}` : ''}</option>`).join('')}</select><button class="btn x" data-a="pdRing" data-v="${esc(to(1))}" aria-label="الحلقة التالية">›</button></div>`;
  }
  const split = (aside, main) => `<div class="wkg"><aside class="wka" tabindex="0" aria-label="الملخص">${aside}</aside><div class="wkm">${main}</div></div>`;
  const facts = rows => `<dl>${rows.map(([t, v]) => `<div><dt>${t}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
  const table = (name, heads, rows, none, cls = '') => `<div class="rep wkt pdt ${cls}" tabindex="0" aria-label="${name}"><table><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('') || `<tr><td class="none" colspan="${heads.length}">${none}</td></tr>`}</tbody></table></div>`;

  // ---------- الإنجاز ----------
  const STATUS = { complete: ['y', 'مكتمل'], draft: ['m', 'لم يكتمل'], missing: ['', 'لم يبدأ'] };
  function progressTab() {
    const { month, term, monthOpen, parentSees } = state(), p = summarizeMonthlyTeachers(data.teachers, { ...data, month, periodTwo: isPeriodTwo(term, month) }), third = isPeriodTwo(term, month);
    const share = n => p.total ? Math.round(n * 100 / p.total) : 0, active = term.active ? '' : 'disabled';
    const cards = [['all', 'نسبة الإنجاز', 'chart', 'pu', per(p.percent), `${ar(p.completed)} من ${teachersN(p.total)}`, p.percent], ['complete', 'انتهوا', 'check', 'gr', ar(p.completed), teachersOnly(p.completed), share(p.completed)], ['draft', 'لم يكتمل تقريرهم', 'file', 'sa', ar(p.partial), teachersOnly(p.partial), share(p.partial)], ['missing', 'لم يبدؤوا', 'alert', 'co', ar(p.pending), teachersOnly(p.pending), share(p.pending)],
      ...(third ? [['review', 'تحتاج مراجعة', 'eye', 'tq', ar(p.review), teachersOnly(p.review), share(p.review)]] : [])];
    if (!cards.some(c => c[0] === focus)) focus = 'all';
    const rows = p.rows.filter(t => t.status !== 'empty' && (focus === 'all' || (focus === 'review' ? t.period?.review.length : t.status === focus)));
    return `<div class="bases wkc4" style="--k:${cards.length}">${cards.map(([id, name, icon, tone, value, small, n]) => `<button class="t-${tone}" data-a="pdFocus" data-v="${id}" ${pressed(focus === id)}><span>${i(icon)}${name}</span><b>${value}</b> <small>${small}</small>${meter(n)}</button>`).join('')}</div>
    <div class="wkbar"><h2>${teachersN(rows.length)}${p.empty ? ` <small class="hint">${ar(p.empty)} حلقة بلا طلاب خارج الحساب</small>` : ''}</h2><div class="act">${pdf('all', 'إنجاز المعلمين PDF')}<button class="btn l" data-a="monthOpen" data-v="${month}" ${active}>${i('lock')}${monthOpen(month) ? 'أغلق الفترة' : 'افتح الفترة'}</button><button class="btn l" data-a="parentSee" data-v="${month}" ${active}>${i('eye')}${parentSees(month) ? 'أخفها عن أولياء الأمور' : 'أظهرها لأولياء الأمور'}</button></div></div>
    ${table('إنجاز المعلمين', ['الحلقة', 'المعلم', 'المكتمل من الطلاب', 'الحالة', ...(third ? ['آيات الحفظ', 'آيات المراجعة', 'تحتاج مراجعة'] : []), ''], rows.map(t => `<tr><td><b>${title(t)}</b></td><td>${esc(t.full_name)}${before(t.username, month)}</td><td class="sh">${meter(t.percent)}<span>${ar(t.completed)} من ${ar(t.total)}</span></td><td><span class="ck ${STATUS[t.status][0]}">${STATUS[t.status][1]}</span></td>${third ? `<td>${number(t.period.memorization)}</td><td>${number(t.period.revision)}</td><td>${t.period.review.length ? `<button class="btn x s" data-a="pdReview" data-v="${esc(t.username)}">${students(t.period.review.length)}</button>` : '–'}</td>` : ''}<td class="e"><button class="btn x s" data-a="pdRing" data-v="${esc(t.username)}" aria-label="تقرير حلقة ${esc(t.full_name)}">تقرير الحلقة</button></td></tr>`), 'لا يوجد معلمون في هذه الحالة')}`;
  }
  const teachersOnly = n => n ? n === 1 ? 'معلم' : n === 2 ? 'معلمان' : n <= 10 ? 'معلمين' : 'معلمًا' : 'لا أحد';

  // ---------- الحفظ والمراجعة ----------
  const ROW = { complete: ['y', 'مكتمل'], missing: ['', 'ناقص'], absent: ['g', 'غائب'] };
  const amount = (value, kind) => { const s = amountSummary(value, kind); return `<td class="am is-${s.state}">${esc(s.text)}${s.count ? `<small>${number(s.count)} آية</small>` : s.state === 'legacy' ? '<small>مكتوب نصًا</small>' : ''}</td>`; };
  const editable = () => { const { term, month, monthOpen } = state(); return !!term.active && !monthOpen(month); };
  function reportTab() {
    const { month, term } = state(), username = ringNow(), { report, rows } = reportRows({ data, username, month, term }), n = s => rows.filter(r => r.state === s).length;
    const done = rows.length - n('missing'), edit = editable(), list = rows.filter(r => show === 'all' || (show === 'left') === (r.state === 'missing')), percent = rows.length ? Math.floor(done * 100 / rows.length) : 0;
    const total = kind => rows.reduce((sum, r) => sum + (amountSummary(r.row[kind], kind).count || 0), 0);
    return split(`${picker()}<div class="avg"><span>اكتمال التقرير</span><b>${per(percent)}</b><small>${ar(done)} من ${students(rows.length)}</small></div>${facts([['آيات الحفظ', number(total('memorization'))], ['آيات المراجعة', number(total('revision'))], ['بيانات ناقصة', ar(n('missing'))], ['غائبون', ar(n('absent'))]])}<p class="hint">${edit ? 'الفترة مغلقة على المعلمين. تستطيع تعديل تقرير أي طالب، ويُسجَّل التعديل باسمك.' : 'الفترة مفتوحة، والمعلم هو من يكتب التقرير. أغلقها من تبويب «الإنجاز» لتعدّل أنت.'}</p>`,
    `<div class="wkbar"><h2>${report ? percent === 100 ? 'التقرير مكتمل' : 'التقرير لم يكتمل' : 'لم يُحفظ تقرير بعد'}${before(username, month)}</h2><div class="act">${seg('pdShow', [['all', `الكل ${ar(rows.length)}`], ['left', `ناقص ${ar(n('missing'))}`], ['done', `مكتمل ${ar(done)}`]], show, 'من يظهر في الجدول')}${pdf('ring', 'تقرير الحلقة PDF')}</div></div>
    ${table('الحفظ والمراجعة لكل طالب', ['الطالب', 'الحفظ', 'المراجعة', 'الحالة', 'ملاحظة المعلم', ...(edit ? [''] : [])], list.map(({ student, row, state: s }) => `<tr><td><b>${esc(student.full_name)}</b><small>${esc(student.source_class || '')}${student.active === false ? ' مؤرشف' : ''}</small></td>${s === 'absent' ? '<td class="am is-absent" colspan="2">غائب طوال الفترة</td>' : amount(row.memorization, 'memorization') + amount(row.revision, 'revision')}<td><span class="ck ${ROW[s][0]}">${ROW[s][1]}</span></td><td class="nt">${esc(row.note || '–')}</td>${edit ? `<td class="e"><button class="btn x s" data-a="pdEdit" data-v="${esc(student.id)}" aria-label="عدّل تقرير ${esc(student.full_name)}">عدّل</button></td>` : ''}</tr>`), show === 'left' ? 'لا توجد بيانات ناقصة' : 'لا يوجد طلاب', 'rd')}`);
  }

  // ---------- المقارنة ----------
  const scope = () => comparisonScope(state().term, modeNow());
  const pair = c => c.weekly ? [tenth(c.weekly.first), tenth(c.weekly.second)] : [number(c.first), number(c.second)];
  const move = c => { if (!c.compared) return '–'; if (c.rate == null) return c.difference > 0 ? '<span class="up">↑ بدأ</span>' : '='; const n = Math.round(Math.abs(c.rate) * 100); return !n ? '=' : `<span class="${c.rate > 0 ? 'up' : 'dn'}">${c.rate > 0 ? '↑' : '↓'} ${per(n)}</span>`; };
  function ringComparison() {
    const { months, weeks } = scope(), d = data.pair, historyMonths = months.map(m => monthHistoryOnly(data.classChanges, ring, m));
    const rows = buildMonthlyComparison(d.students, d.first.entries, d.second.entries, { weeks });
    return { rows, summary: summarizeMonthlyComparison(d.students, d.first.entries, d.second.entries, rows, { excludeOutliers: skip, historyMonths, weeks }), juz: buildJuzReport(d.students, d.juzEntries?.[0] || d.first.entries, d.juzEntries?.[1] || d.second.entries, { historyMonths })[2] };
  }
  const parts = juz => `<h2>أجزاء اكتمل حفظها في الفترتين</h2><div class="jz">${['one', 'two', 'many', 'zero', 'unresolved', 'absent', 'missing'].map(k => `<button data-a="pdJuz" data-v="${k}" ${juz.buckets[k].length ? '' : 'disabled'}><span>${juzCategories[k]}</span><b>${ar(juz.buckets[k].length)}</b></button>`).join('')}</div>`;
  const unit = () => scope().weeks ? 'متوسط الآيات في الأسبوع' : 'مجموع الآيات';
  function comparisonTab() {
    const { names } = scope(), short = names.map(n => n.replace('الفترة ', '')), heads = KINDS.flatMap(k => [`${comparisonKinds[k]} <small>${short[0]}</small>`, `${comparisonKinds[k]} <small>${short[1]}</small>`, 'التغيّر']);
    if (!ring) {
      const rows = schoolComparison({ school: data.school, teachers: data.teachers, weeks: scope().weeks }), juz = schoolJuz();
      return split(`${picker(true)}${parts(juz)}<p class="hint">تُحسب الأجزاء لـ ${ar(juz.measurable)} من ${students(juz.total)} يمكن عدّ مقاديرهم.</p>`, `<div class="wkbar"><h2>الحلقات من الأكثر زيادة في الحفظ</h2><div class="act">${pdf('compare', 'تقرير المقارنة PDF')}</div></div>
      ${table('مقارنة الحلقات', ['الحلقة', ...heads, ''], rows.map(({ teacher: t, both, changes }) => `<tr><td><b>${title(t)}</b><small>${esc(t.full_name)}</small>${before(t.username, scope().months[0])}</td>${both ? KINDS.map(k => `<td>${changes[k].compared ? pair(changes[k])[0] : '–'}</td><td>${changes[k].compared ? pair(changes[k])[1] : '–'}</td><td>${move(changes[k])}</td>`).join('') : '<td colspan="6" class="nt">لا يوجد تقرير لإحدى الفترتين</td>'}<td class="e"><button class="btn x s" data-a="pdRing" data-v="${esc(t.username)}" aria-label="مقارنة حلقة ${esc(t.full_name)}">الطلاب</button></td></tr>`), 'لا توجد تقارير محفوظة في الفترتين', 'cm')}<p class="hint">${unit()} لنفس الطلاب في الفترتين.</p>`);
    }
    const { rows, summary: s, juz } = ringComparison(), m = s.changes.memorization, teacher = data.teachers.find(t => t.username === ring), totals = data.trend ? ayatByMonth(data.trend.map(x => x.entries)) : [], top = Math.max(1, ...totals.flatMap(x => KINDS.map(k => x[k].ayat)));
    const moved = v => v.weeklyChange ?? v.change, list = rows.filter(r => KINDS.some(k => hasRecordedComparison(r[k])));
    if (sort === 'score') list.sort((a, b) => (moved(b.memorization) ?? -1e9) - (moved(a.memorization) ?? -1e9));
    const cell = v => `<td title="${esc(v.label)}">${v.count == null ? `<small>${esc(v.legacy ? 'مكتوب نصًا' : v.label)}</small>` : number(v.count)}</td>`;
    const delta = v => { const x = moved(v); return `<td>${v.change == null ? '–' : !x ? '=' : `<span class="${x > 0 ? 'up' : 'dn'}">${x > 0 ? '↑' : '↓'} ${tenth(Math.abs(x))}</span>`}</td>`; };
    return split(`${picker(true)}${KINDS.map(k => { const c = s.changes[k]; return `<div class="avg ${k}"><span>${comparisonKinds[k]}، ${c.weekly ? 'متوسط الأسبوع' : 'المجموع'}</span><b>${c.compared ? pair(c)[1] : '–'}<small> آية</small></b><small>${c.compared ? `كان ${pair(c)[0]}، ${c.rate == null || !Math.round(c.rate * 100) ? 'دون تغيّر يُذكر' : `${c.rate > 0 ? 'زاد' : 'قلّ'} ${per(Math.round(Math.abs(c.rate) * 100))}`}` : 'لا يمكن حساب التغيّر'}</small></div>`; }).join('')}
      ${facts([['زاد حفظهم', `<span class="up">${ar(m.improved)}</span>`], ['قلّ حفظهم', `<span class="dn">${ar(m.declined)}</span>`], ['ثبت حفظهم', ar(m.unchanged)], ...s.months.map((x, k) => [`اكتمال ${names[k]}`, x.rate == null ? '–' : per(Math.round(x.rate * 100))])])}
      ${data.trend ? `<h2>آيات الحلقة في كل فترة</h2><div class="cr">${reportMonths(state().term).map((mo, k) => `<div><span>${monthlyLabel(state().term, mo)}</span>${data.trend[k]?.report ? KINDS.map(kind => `<small class="ln"><i>${comparisonKinds[kind]}</i>${meter(Math.round(totals[k][kind].ayat * 100 / top))}<b>${number(totals[k][kind].ayat)}</b></small>`).join('') : '<small class="ln">لا يوجد تقرير محفوظ</small>'}</div>`).join('')}</div>` : ''}${parts(juz)}`,
    `<div class="wkbar"><h2>${students(list.length)}</h2><div class="act">${seg('pdSort', [['name', 'بالاسم'], ['score', 'بزيادة الحفظ']], sort, 'ترتيب الطلاب')}${pdf('compare', 'تقرير المقارنة PDF')}${whatsappNumber(phones.get(ring)) ? `<button class="btn l" data-a="pdWhats">${i('msg')}راسل المعلم</button>` : ''}</div></div>
    ${m.outliers ? `<label class="wrn"><span>حفظ أكثر من ${ar(memorizationOutlierLimit)} آية في فترة واحدة: <b>${students(m.outliers)}</b>. راجع المقدار، فقد تكون المراجعة كُتبت مكان الحفظ.</span><span class="xx"><input type="checkbox" id="pdskip" ${skip ? 'checked' : ''}> لا تحسبه في النسبة</span></label>` : ''}
    ${table(`مقارنة طلاب ${teacher ? esc(teacher.full_name) : 'الحلقة'}`, ['الطالب', ...heads], list.map(r => `<tr class="${r.memorization.outlier ? 'odd' : ''}"><td><b>${esc(r.name)}</b><small>${esc(r.className || '')}</small></td>${KINDS.map(k => cell(r[k].first) + cell(r[k].second) + delta(r[k])).join('')}</tr>`), 'لا توجد مقادير مسجلة لهذه الحلقة في الفترتين', 'cm')}<p class="hint">الأعمدة بعدد الآيات، و«التغيّر» ${scope().weeks ? 'بمتوسط الآيات في الأسبوع لأن الفترتين مختلفتا الطول' : 'بفرق الآيات'}.</p>`);
  }
  const schoolJuz = () => buildJuzReport(data.school.students, ...data.school.entries)[2];

  // ---------- مستوى الطلاب ----------
  const TONE = { excellent: 'y', average: 'm', struggling: '' }, current = () => data?.periods?.find(p => p.id === levelId) || null;
  const previous = () => data.periods[data.periods.findIndex(p => p.id === levelId) - 1] || null;
  function levelFacts() {
    const all = data.levels, now = all.levels.filter(r => r.period_id === levelId), old = previous(), then = old ? all.levels.filter(r => r.period_id === old.id) : [];
    return { now, summary: summarizeLevels({ teachers: data.teachers, students: all.students, levels: now, sheets: all.sheets.filter(r => r.period_id === levelId) }), follow: followUpList({ teachers: data.teachers, students: all.students, levels: now }), movement: old ? levelMovement({ students: all.students, previous: then, current: now }) : null };
  }
  function levelStudents(username, now) {
    const own = mergeLevelRoster(data.levels.students.filter(s => s.teacher_username === username), now.filter(r => r.teacher_username === username));
    return data.levels.students.filter(s => own.has(s.id)).map(s => ({ ...s, ...own.get(s.id) })).sort((a, b) => byName(a.full_name, b.full_name));
  }
  const levelChip = level => `<span class="ck ${level ? TONE[level] : 'g'}">${levelLabel(level)}</span>`;
  function levelsTab() {
    const p = current(), add = `<button class="btn ${p ? 'l' : ''}" data-a="pdLevelNew">أضف فترة</button>`;
    if (!p) return `<div class="wkno"><p>لا توجد فترات لتقدير المستوى بعد. أضف فترة ليبدأ المعلمون.</p>${add}</div>`;
    const { now, summary: s, follow, movement } = levelFacts(), one = s.rows.find(r => r.username === levelRing);
    const aside = `<div class="avg"><span>قُدِّر مستواهم</span><b>${ar(s.rated)}<small> من ${students(s.total)}</small></b><small>أكمل ${ar(s.teachersComplete)} من ${teachersN(s.teachersTotal)}</small></div>
      <div class="cr lv">${LEVELS.map(l => `<div class="${l.key}"><span>${l.label}</span><b>${per(Math.round(s.percents[l.key] * 100))}</b>${meter(Math.round(s.percents[l.key] * 100))}<small>${students(s.counts[l.key])}</small></div>`).join('')}</div>
      ${movement ? `<h2>مقارنة بـ${esc(previous().name)}</h2>${movement.compared ? facts([['تحسّن', `<span class="up">${ar(movement.improved)}</span>`], ['ثبت', ar(movement.same)], ['تراجع', `<span class="dn">${ar(movement.declined)}</span>`], ['خرج من «متعثر»', ar((movement.transitions['struggling>average'] || 0) + (movement.transitions['struggling>excellent'] || 0))]]) : '<p class="hint">لا يوجد طلاب قُدِّر مستواهم في الفترتين بعد.</p>'}` : ''}
      <p class="hint">من ${day(p.starts_on)} إلى ${day(p.ends_on)}</p>`;
    if (one) return split(aside, `<div class="wkbar"><h2>${title(one)}، ${esc(one.full_name)}</h2><div class="act">${pdf('levelRing', 'تقرير الحلقة PDF')}<button class="btn l" data-a="pdLevelRing" data-v="">كل الحلقات</button></div></div>
      ${table('طلاب الحلقة', ['الطالب', 'المستوى', 'ملاحظة المعلم'], levelStudents(levelRing, now).map(x => `<tr><td><b>${esc(x.full_name)}</b><small>${esc(x.source_class || '')}</small></td><td>${levelChip(x.level)}</td><td class="nt">${esc(x.note || '–')}</td></tr>`), 'لا طلاب في هذه الحلقة')}`);
    return split(aside, `<div class="wkbar">${seg('pdLevelView', [['rings', 'الحلقات'], ['follow', `المتعثرون ${ar(follow.length)}`]], levelView, 'ما يظهر في الجدول')}<div class="act">${pdf('levels', 'تقرير المدرسة PDF')}<button class="btn l" data-a="pdLevelOpen">${i('lock')}${p.is_open ? 'أغلق الفترة' : 'افتح الفترة'}</button><button class="btn l" data-a="pdLevelEdit">عدّلها</button>${add}</div></div>
      ${levelView === 'follow' ? table('الطلاب المتعثرون', ['الطالب', 'المعلم', 'سبب التعثر'], follow.map(f => `<tr><td><b>${esc(f.name)}</b><small>${esc(f.className)}</small></td><td>${esc(f.teacher?.full_name || '')}</td><td class="nt">${esc(f.note || '–')}</td></tr>`), 'لا يوجد طلاب متعثرون في هذه الفترة')
      : table('مستوى الحلقات', ['الحلقة', 'المعلم', ...LEVELS.map(l => l.label), 'التقدير', ''], s.rows.filter(r => r.status !== 'empty').map(r => `<tr><td><b>${title(r)}</b></td><td>${esc(r.full_name)}</td>${LEVELS.map(l => `<td>${ar(r.counts[l.key])}</td>`).join('')}<td><span class="ck ${r.status === 'complete' ? 'y' : r.status === 'partial' ? 'm' : ''}">${r.status === 'complete' ? 'مكتمل' : r.status === 'partial' ? `${ar(r.rated)} من ${ar(r.total)}` : 'لم يبدأ'}</span></td><td class="e"><button class="btn x s" data-a="pdLevelRing" data-v="${esc(r.username)}" aria-label="مستوى طلاب ${esc(r.full_name)}">الطلاب</button></td></tr>`), 'لا توجد حلقات')}`);
  }

  // ---------- الصفحة ----------
  const BODY = { monthlyProgress: progressTab, monthly: reportTab, monthlyComparison: comparisonTab, levels: levelsTab };
  const chooser = () => {
    const { term, month, monthOpen } = state();
    if (overview()) return `${monthSelect()} <span class="ck ${monthOpen(month) ? 'y' : ''}">${monthOpen(month) ? 'مفتوحة للمعلمين' : `${i('lock')}مغلقة`}</span>`;
    if (tab() === 'levels') return data?.periods?.length ? `<select class="wk" id="pdlevel" aria-label="فترة تقدير المستوى">${data.periods.map(p => `<option value="${p.id}" ${p.id === levelId ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select> <span class="ck ${current()?.is_open ? 'y' : ''}">${current()?.is_open ? 'مفتوحة للمعلمين' : `${i('lock')}مغلقة`}</span>` : 'مستوى الطلاب';
    return `<select class="wk" id="pdmode" aria-label="الفترتان">${['p12', ...(reportMonths(term)[2] ? ['p23'] : [])].map(m => `<option value="${m}" ${m === modeNow() ? 'selected' : ''}>${comparisonScope(term, m).names.join(' ثم ')}</option>`).join('')}</select>`;
  };
  const tabs = () => `<div class="seg wktabs" role="group" aria-label="تقارير الفترة">${Object.entries(PERIOD_TABS).map(([v, t]) => `<button data-a="section" data-v="${v}" ${pressed(tab() === v)}>${t}</button>`).join('')}</div>`;
  const page = () => { const ready = data?.key === key(); return `<div class="full wkp2 pdp">${head(chooser(), 'تقارير الفترة', tabs())}${ready ? BODY[tab()]() : loading()}</div>`; };

  // ---------- البيانات ----------
  async function read() {
    const { term, month } = state(), [teachers, classChanges] = await Promise.all([api.teachers(), api.classChanges()]), base = { teachers, classChanges };
    if (overview()) { const [all, rosterExceptions] = await Promise.all([api.monthlyOverview(term.id, month), api.rosterExceptions()]); return { ...base, ...all, rosterExceptions }; }
    if (tab() === 'levels') {
      const periods = await api.levelPeriods(term.id) || [];
      if (!periods.some(p => p.id === levelId)) levelId = currentLevelPeriod(periods)?.id || '';
      return { ...base, periods, levels: await api.levelsOverview([levelId, periods[periods.findIndex(p => p.id === levelId) - 1]?.id]) };
    }
    const { months } = scope(), own = ring;
    if (!own) return { ...base, school: await api.monthlySchoolComparison(term.id, months) };
    const [pairOf, trend, contacts] = await Promise.all([api.monthlyComparison(own, term.id, months), api.monthlyTrend(own, term.id, reportMonths(term)).catch(() => null), api.teacherContacts().catch(() => [])]);
    phones = new Map(contacts.map(c => [c.username, c.phone]));
    return { ...base, pair: pairOf, trend };
  }
  async function load(quiet = false) {
    const mine = ++turn, from = tab(); asked = key(); if (!quiet) problem = '';
    const wanted = asked;
    try {
      const next = await read();
      if (mine !== turn || !on || tab() !== from) return;
      if (from !== 'levels' && key() !== wanted) return;
      const same = quiet && data?.key === key() && JSON.stringify({ ...data, key: '' }) === JSON.stringify({ ...next, key: '' });
      data = { ...next, key: key() }; asked = key();
      if (!same) render();
    } catch (error) {
      if (mine !== turn || failed(error) || quiet) return;
      problem = errorText(error); render();
    }
  }
  function mounted() { on = true; if (data?.key !== key() && asked !== key()) load(); }

  // ---------- الملفات ----------
  function comparisonReport(k) {
    const { term } = state(), { names, weeks } = scope(), cell = k.reportCell, word = c => !c.compared ? '—' : c.rate == null ? 'بدأ التسجيل' : `${c.rate > 0 ? '↑ ' : c.rate < 0 ? '↓ ' : ''}${Math.round(Math.abs(c.rate) * 100)}%`;
    const tone = n => n == null ? 'grey' : n > 0 ? 'green' : n < 0 ? 'coral' : 'grey', chip = (text, n) => `<td>${k.reportChip(text, tone(n))}</td>`, plain = v => Number.isInteger(v) ? v : v.toFixed(1), two = c => c.compared ? (c.weekly ? [c.weekly.first, c.weekly.second] : [c.first, c.second]).map(plain) : ['—', '—'];
    const common = { tone: 'purple', kicker: 'تقارير الفترة', meta: [term.name, names.join(' ثم ')] }, note = `${weeks ? `الفترتان مختلفتا الطول (${weeks[0]} و${weeks[1]} أسابيع)، فالمقارنة بمتوسط الآيات في الأسبوع` : 'المقارنة بمجموع الآيات'} لنفس الطلاب الذين يمكن عدّ مقدارهم في الفترتين.`;
    const juzStats = juz => [[juz.buckets.one.length, 'أكملوا جزءًا', 'blue'], [juz.buckets.two.length, 'أكملوا جزأين', 'green'], [juz.buckets.many.length, 'أكملوا ٣ أجزاء فأكثر', 'purple'], [juz.buckets.zero.length, 'دون جزء كامل', 'coral']];
    const kindHeads = KINDS.flatMap(x => names.map(n => `${comparisonKinds[x]} ${n.replace('الفترة ', '')}`).concat('التغيّر'));
    if (!ring) {
      const rows = schoolComparison({ school: data.school, teachers: data.teachers, weeks });
      return k.reportArticle({ ...common, title: 'مقارنة الحلقات بين فترتين', onePage: true, stats: juzStats(schoolJuz()), note, body: k.reportTable([['م', 4], ['المعلم', 22, 'start'], ['الحلقة', 10], ...kindHeads.map((h, n) => [h, n % 3 === 2 ? 12 : 10])],
        rows.map(({ teacher: t, changes }, n) => `<tr>${cell(n + 1, 'rs-no')}<th scope="row">${k.escapeHtml(t.full_name)}</th>${cell(t.ring_name || t.class_name)}${KINDS.map(x => two(changes[x]).map(v => cell(v)).join('') + chip(word(changes[x]), changes[x].compared ? changes[x].rate ?? 1 : null)).join('')}</tr>`)) });
    }
    const { rows, summary: s, juz } = ringComparison(), t = data.teachers.find(x => x.username === ring), change = classChangeFor(data.classChanges, ring), was = scope().months.every(m => monthBeforeChange(change, m)), m = s.changes.memorization;
    const text = v => v.count ?? (v.legacy ? 'نص' : v.label), moved = v => v.weeklyChange ?? v.change;
    const done = ['many', 'two', 'one'].flatMap(b => juz.buckets[b]);
    return k.reportArticle({ ...common, title: 'مقارنة الحفظ والمراجعة', subtitle: `${t.full_name} · ${was ? `${change.class_before} (قبل تبديل الفصول)` : t.ring_name || t.class_name}`,
      stats: [[word(m), 'تغيّر الحفظ', 'green'], [word(s.changes.revision), 'تغيّر المراجعة', 'blue'], [m.improved, 'زاد حفظهم', 'purple'], [m.declined, 'قلّ حفظهم', 'coral']], note: m.excluded ? `${note} استُبعد من النسبة ${students(m.excluded)} لأن مقدار الحفظ كبير ويحتاج مراجعة.` : note,
      body: k.reportTable([['م', 4], ['الطالب', 26, 'start'], ...kindHeads.map((h, n) => [h, n % 3 === 2 ? 11 : 12])], rows.map((r, n) => `<tr>${cell(n + 1, 'rs-no')}<th scope="row">${k.escapeHtml(r.name)}</th>${KINDS.map(x => { const v = r[x], d = moved(v); return cell(text(v.first)) + cell(text(v.second)) + chip(d == null ? '—' : `${d > 0 ? '↑ ' : d < 0 ? '↓ ' : ''}${plain(Math.abs(d))}`, d); }).join('')}</tr>`))
        + (done.length ? `<section class="rs-section"><div class="rs-section-head"><h2>أجزاء اكتمل حفظها في الفترتين</h2><span>${students(done.length)}</span></div>${k.reportTable([['م', 6], ['الطالب', 44, 'start'], ['أرقام الأجزاء', 50]], done.map((r, n) => `<tr>${cell(n + 1, 'rs-no')}<th scope="row">${k.escapeHtml(r.name)}</th>${cell(r.juz.join('، '))}</tr>`))}</section>` : '') });
  }
  async function makePdf(kind) {
    if (making || data?.key !== key()) return;
    making = kind; render();
    const { term, month } = state();
    try {
      const [sheets, reports] = await Promise.all([import('../assets/report-sheet.mjs?v=1'), import('../assets/report-layout.mjs?v=sheets1')]);
      if (overview()) { const next = { ...await read(), key: key() }; data = next; }
      const monthly = { term, label: label(), teachers: data.teachers, data: { ...data, month, periodTwo: isPeriodTwo(term, month) } };
      let markup;
      if (kind === 'all') markup = reports.buildMonthlyReport(monthly);
      if (kind === 'ring') markup = reports.buildMonthlyReport({ ...monthly, teacherUsername: ringNow() });
      if (kind === 'compare') markup = comparisonReport(sheets);
      if (kind === 'levels') { const { summary, follow, movement } = levelFacts(); markup = reports.buildStudentLevelsReport({ term, period: current(), summary, follow, movement }); }
      if (kind === 'levelRing') markup = reports.buildStudentLevelsReport({ term, period: current(), ring: { teacher: data.teachers.find(t => t.username === levelRing), students: levelStudents(levelRing, levelFacts().now) } });
      await sheets.downloadSheets(await sheets.layoutReport(markup), (n, all) => { const b = document.querySelector(`[data-a=pdPdf][data-v=${kind}]`); if (b && all > 1) b.textContent = `صفحة ${ar(n)} من ${ar(all)}…`; });
    } catch (error) { if (!failed(error)) toast('تعذر تجهيز الملف. تحقق من الاتصال وحاول مرة أخرى'); }
    finally { making = ''; render(); }
  }

  // ---------- الأوامر ----------
  async function edit(id) {
    const { month, term } = state(), username = ringNow(), scopeKey = `${key()}|${username}`, { rows, options } = reportRows({ data, username, month, term }), find = sid => reportRows({ data, username, month, term }).rows.find(r => r.student.id === sid);
    const starts = options.periodTwo ? await api.memorizationContinuations(username, term.id).catch(() => ({})) : {};
    openMonthlyEditor({
      students: rows.map(r => r.student), index: rows.findIndex(r => r.student.id === id), getRow: sid => find(sid).row, saved: sid => find(sid).state !== 'missing', options, admin: true, canEdit: true, periodLabel: label(), continuation: sid => starts?.[sid] || null,
      onSave: async (sid, row) => {
        if (`${key()}|${ringNow()}` !== scopeKey) throw new Error('تغيّرت الفترة أو الحلقة المعروضة. أغلق النافذة وأعد المحاولة.');
        try { await api.adminSaveMonthlyEntry({ p_teacher: username, p_term: term.id, p_month: month, p_student: sid, p_entry: row, p_version: reportRows({ data, username, month, term }).report?.version || 0 }); }
        catch (error) { failed(error); await load(true); throw new Error(errorText(error)); }
        await load(true); toast(`حُفظ تعديل تقرير ${find(sid).student.full_name}`);
      }, onClosed: () => render(),
    });
  }
  async function saveLevel(p, done) {
    try { await api.saveLevelPeriod({ p_id: p.id || null, p_term: state().term.id, p_name: p.name.trim(), p_starts: p.starts_on, p_ends: p.ends_on, p_open: p.is_open }); toast(done); }
    catch (error) { if (!failed(error)) toast(errorText(error)); }
    await load();
  }
  async function levelForm(p) {
    const f = await ask(`<h2>${p ? 'تعديل الفترة' : 'فترة جديدة لتقدير المستوى'}</h2><label>اسم الفترة<input name="name" maxlength="60" value="${esc(p?.name || '')}" placeholder="مثال: الفترة الأولى"></label><label style="margin-top:12px">من<input name="starts_on" type="date" value="${esc(p?.starts_on || '')}"></label><label style="margin-top:12px">إلى<input name="ends_on" type="date" value="${esc(p?.ends_on || '')}"></label><label class="xx" style="margin-top:14px"><input name="is_open" type="checkbox" ${!p || p.is_open ? 'checked' : ''}> مفتوحة للمعلمين</label>${buttons(p ? 'احفظ التعديل' : 'أضف الفترة')}`,
      { need: v => !v.name.trim() ? 'اكتب اسم الفترة.' : !v.starts_on || !v.ends_on ? 'اختر تاريخ البداية والنهاية.' : v.ends_on < v.starts_on ? 'تاريخ النهاية يجب أن يكون بعد البداية.' : '' });
    if (f.value) await saveLevel({ id: p?.id, name: f.name, starts_on: f.starts_on, ends_on: f.ends_on, is_open: f.is_open === 'on' }, p ? 'عُدّلت الفترة' : 'أُضيفت الفترة');
  }
  const listing = (name, rows) => ask(`<h2>${name}</h2><div class="cf pl">${rows.join('')}</div><div class="act"><button class="btn x" value="no">إغلاق</button></div>`);
  return {
    page, mounted,
    left() { on = false; asked = ''; },
    refresh() { if (on && !making && data?.key === key()) load(true); },
    reload() { if (on) load(true); },
    reset() { turn++; on = false; data = null; ring = mode = levelId = levelRing = asked = problem = making = ''; focus = show = 'all'; sort = 'name'; levelView = 'rings'; skip = false; phones = new Map(); },
    pickRing(value) { ring = levelRing = value; levelId = ''; show = 'all'; problem = ''; },
    monthPicked() { mode = ''; },
    // Who has not finished the shown period, for the warning before it is closed or shown to the parents.
    progress(month) { const { term } = state(); return overview() && data?.key === key() && month === state().month ? summarizeMonthlyTeachers(data.teachers, { ...data, month, periodTwo: isPeriodTwo(term, month) }) : null; },
    change(id, value) {
      if (id === 'pdring') ring = value; else if (id === 'pdmode') mode = value; else if (id === 'pdskip') skip = !skip; else if (id === 'pdlevel') { levelId = value; levelRing = ''; } else return false;
      problem = ''; render(); return true;
    },
    actions: {
      pdFocus(v) { focus = v; render(); }, pdShow(v) { show = v; render(); }, pdSort(v) { sort = v; render(); },
      pdRing(v) { ring = v; problem = ''; if (tab() === 'monthlyProgress') { show = 'all'; ui.goSection('monthly'); } else render(); },
      pdRetry() { problem = ''; load(); render(); }, pdPdf(v) { return makePdf(v); }, pdEdit(v) { return edit(v); },
      pdReview(v) {
        const { month, term } = state(), t = summarizeMonthlyTeachers(data.teachers, { ...data, month, periodTwo: isPeriodTwo(term, month) }).rows.find(r => r.username === v);
        return listing(`مراجعة تقرير ${esc(t.full_name)}`, t.period.review.map(r => `<div><b>${esc(r.name)}</b><small>${r.flags.map(esc).join('، ')}</small></div>`));
      },
      pdJuz(v) { const names = new Map(data.teachers.map(t => [t.username, t.full_name])), juz = ring ? ringComparison().juz : schoolJuz(); return listing(juzCategories[v], juz.buckets[v].map(r => `<div><b>${esc(r.name)}</b><small>${esc([r.className, ...(ring ? [] : r.teachers.map(u => names.get(u)))].filter(Boolean).join('، '))}${r.juz.length ? `، الأجزاء: ${ar(r.juz.join('، '))}` : ''}</small></div>`)); },
      async pdWhats() {
        const t = data.teachers.find(x => x.username === ring), phone = phones.get(ring), text = teacherComparisonText({ name: t.full_name, ring: t.ring_name || t.class_name, months: scope().names });
        const f = await ask(`<h2>رسالة إلى ${esc(t.full_name)}</h2><p>اكتب ملاحظتك في السطر المحدد. يفتح واتساب والرسالة جاهزة، وأنت تضغط الإرسال.</p><label>نص الرسالة<textarea name="message" rows="8" maxlength="1500">${esc(text)}</textarea></label>${buttons('افتح واتساب')}`, { need: v => { try { whatsappLink(phone, v.message); return ''; } catch (error) { return error.message; } } });
        if (f.value) window.open(whatsappLink(phone, f.message), '_blank', 'noopener');
      },
      pdLevelView(v) { levelView = v; render(); }, pdLevelRing(v) { levelRing = v; render(); }, pdLevelNew() { return levelForm(null); }, pdLevelEdit() { return levelForm(current()); },
      async pdLevelOpen() {
        const p = current(), to = !p.is_open;
        if (await confirm(to ? `فتح ${esc(p.name)}؟` : `إغلاق ${esc(p.name)}؟`, to ? 'يستطيع المعلمون تقدير مستوى طلابهم وتعديله في هذه الفترة.' : 'لن يستطيع المعلمون تعديل تقديراتهم في هذه الفترة حتى تفتحها من جديد.', to ? 'افتح الفترة' : 'أغلق الفترة')) await saveLevel({ ...p, is_open: to }, to ? 'فُتحت الفترة للمعلمين' : 'أُغلقت الفترة');
      },
    },
  };
}
