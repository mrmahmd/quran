// متابعة الأسبوع عند الإدارة: أربعة تبويبات في صفحة واحدة، والأسبوع يُختار مرة واحدة.
// الحسابات والملفات من نفس وحدات الشكل الحالي، فالأرقام واحدة في الشكلين.
import { termWeeks, weekEnd, weekNumber } from '../assets/evaluation-model.mjs';
import { summarizeTeacherProgress } from '../assets/admin-progress-model.mjs';
import { evaluationSignature, weeklyInsights, WEEKLY_MAX } from '../assets/weekly-insights-model.mjs';
import { classChangeFor, weekBeforeChange, weekHistoryOnly } from '../assets/class-change.mjs';
import { createNimrWeeklyBoard } from '../assets/nimr-weekly-board.mjs?v=sheets1';

export const WEEK_TABS = { reports: 'الإنجاز', champions: 'الفرسان', evaluation: 'الدرجات', nimrWeekly: 'تقرير أ. النمر' };
const FIELDS = [['memorization', 'الحفظ', 4], ['revision', 'المراجعة', 2], ['improvement', 'التحسن', 2], ['commitment', 'الالتزام', 2]];
const ARROWS = { up: '↑', down: '↓', drop: '↓', same: '=' };
const NIMR = 'quran17';

// The rows of one ring for the scores tab: who is listed, the marks of the week, and the student's own past average.
export function scoreRows({ context, changes, username, week, weeks, sort = 'name' }) {
  const review = context.reviews.find(row => row.week_start === week), historyOnly = weekHistoryOnly(changes, username, week);
  const marks = new Map(context.evaluations.filter(row => row.review_id === review?.id && row.total != null).map(row => [row.student_id, row]));
  const listed = context.students.filter(s => s.active && !historyOnly || context.evaluations.some(row => row.student_id === s.id && row.review_id === review?.id));
  const insights = weeklyInsights({ students: listed, reviews: context.reviews, evaluations: context.evaluations, weeks, week, historyOnly });
  const past = new Map(insights.perStudent.map(row => [row.id, row]));
  const rows = listed.map(s => ({ student: s, mark: marks.get(s.id) || null, past: past.get(s.id) || null, knight: s.id === review?.knight_student_id }));
  const score = row => row.mark ? row.mark.total : -1;
  rows.sort((a, b) => (sort === 'score' ? score(b) - score(a) : 0) || a.student.full_name.localeCompare(b.student.full_name, 'ar'));
  return { review, rows, insights, rated: marks.size, knight: context.students.find(s => s.id === review?.knight_student_id) || null };
}

// How many students each ring rated and its average, as an A4 report.
function averageReport({ escapeHtml, reportArticle, reportCell: cell, reportMeter, reportTable }, { school, term, week }) {
  const sum = k => school.reduce((n, r) => n + r[k], 0), share = (a, b) => b ? Math.round(a * 100 / b) : 0;
  return reportArticle({ tone: 'green', kicker: 'متابعة الأسبوع', title: 'متوسط الحلقات في الأسبوع', meta: [term.name, `الأسبوع ${weekNumber(term, termWeeks(term).indexOf(week))}`], onePage: true,
    stats: [[`${share(sum('done'), sum('size'))}%`, 'نسبة الإنجاز', 'green'], [sum('done'), 'طلاب تم تقييمهم', 'blue'], [sum('size') - sum('done'), 'طلاب لم يُقيَّموا بعد', 'coral']],
    body: reportTable([['م', 6], ['الحلقة', 14], ['المعلم', 32, 'start'], ['الإنجاز', 22], ['العدد', 13], ['المتوسط من 12', 13]], school.map((r, k) => `<tr>${cell(k + 1, 'rs-no')}${cell(r.ring)}<th scope="row">${escapeHtml(r.name)}</th>${reportMeter(share(r.done, r.size))}${cell(`${r.done} من ${r.size}`)}${cell(r.average == null ? '—' : r.average.toFixed(1), 'rs-big')}</tr>`)) });
}

export function createAdminWeek({ api, state, ui }) {
  const { ar, esc, i, pct, per, meter, head, pressed, students, teachersN, weekSelect, confirm, toast, errorText, failed, render, guarded, reloadSchool, openTeacher } = ui;
  let focus = 'weekly', show = 'all', sort = 'name', ring = '', making = '', waiting = 0, turn = 0;
  let progress = null, scores = null, changes = [], problem = '', asked = '', board = null;

  const tab = () => state().section;
  const key = () => { const { term, week } = state(); return tab() === 'evaluation' ? `s|${term.id}|${ringNow()}` : `p|${term.id}|${week}`; };
  const ringNow = () => ring || state().school[0]?.username || '';
  const number = () => { const { term, week } = state(); return weekNumber(term, termWeeks(term).indexOf(week)); };
  const decimal = value => value == null ? '–' : ar(value.toFixed(1).replace(/\.0$/, ''));
  const summary = data => summarizeTeacherProgress(data.teachers, data.reviews, data.champions, data.nominations.rows, state().week, number());
  const loadingBox = () => problem ? `<div class="wkno"><p>${esc(problem)}</p><button class="btn" data-a="wkRetry">أعد المحاولة</button></div>` : '<div class="wkno"><p role="status">جارٍ التحميل…</p></div>';
  const pdf = (id, text, extra = '') => `<button class="btn ${extra}" data-a="wkPdf" data-v="${id}" ${making ? 'disabled' : ''}>${making === id ? 'جارٍ تجهيز الملف…' : text}</button>`;
  const classBefore = username => { const change = classChangeFor(changes, username); return weekBeforeChange(change, state().week) ? ` <small class="was">طلاب ${esc(change.class_before)} وقتها</small>` : ''; };

  // ---------- الإنجاز ----------
  function progressTab() {
    if (progress?.key !== key()) return loadingBox();
    const p = summary(progress.data), open = state().isOpen(state().week);
    const cards = [['weekly', 'أكملوا المطلوب', 'cup', 'gr'], ['evaluation', 'اعتمدوا التقييم', 'check', 'pu'], ['champion', 'اختاروا الفارس', 'star', 'co'], ...(p.khairkomRequired ? [['khairkom', 'رشّحوا لخيركم', 'medal', 'tq']] : [])];
    if (!cards.some(c => c[0] === focus)) focus = 'weekly';
    const done = row => focus === 'weekly' ? row.weeklyComplete : row[focus], left = p.rows.filter(r => !done(r)).length;
    const list = p.rows.filter(row => show === 'all' || (show === 'done') === !!done(row));
    const more = new Map(state().school.map(r => [r.username, r]));
    const mark = (yes, text, none) => `<td><span class="ck ${yes ? 'y' : ''}">${yes ? i('check') + text : none}</span></td>`;
    return `<div class="bases wkc4" style="--k:${cards.length}">${cards.map(([id, title, icon, tone]) => `<button class="t-${tone}" data-a="wkFocus" data-v="${id}" ${pressed(focus === id)}><span>${i(icon)}${title}</span><b>${per(p.percent[id])}</b> <small>${ar(p.completed[id])} من ${ar(p.total)}</small>${meter(p.percent[id])}</button>`).join('')}</div>
    <div class="wkbar"><div class="seg" role="group" aria-label="من يظهر في الجدول">${[['all', `الكل ${ar(p.total)}`], ['left', `بقي ${ar(left)}`], ['done', `أنجز ${ar(p.total - left)}`]].map(([v, t]) => `<button data-a="wkShow" data-v="${v}" ${pressed(show === v)}>${t}</button>`).join('')}</div>
      <div class="act">${pdf('progress', 'إنجاز المعلمين PDF')}${pdf('average', 'متوسط الحلقات PDF')}${pdf('weekly', 'درجات كل الحلقات PDF')}<button class="btn l" data-a="weekOpen" data-v="${state().week}">${i('lock')}${open ? 'أغلق الأسبوع' : 'افتح الأسبوع'}</button></div></div>
    <div class="rep wkt" tabindex="0" aria-label="إنجاز المعلمين"><table><thead><tr><th>الحلقة</th><th>المعلم</th><th>من قُيّموا</th><th>المتوسط</th><th>التقييم</th><th>الفارس</th>${p.khairkomRequired ? '<th>خيركم</th>' : ''}<th></th></tr></thead><tbody>${list.map(r => `<tr><td><b>${esc(r.ring_name || r.class_name)}</b></td><td>${esc(r.full_name)}${classBefore(r.username)}</td><td>${ar(more.get(r.username)?.done ?? 0)} من ${ar(more.get(r.username)?.size ?? 0)}</td><td>${decimal(more.get(r.username)?.average)}</td>${mark(r.evaluation, 'اعتُمد', 'لم يُعتمد')}${mark(r.champion, 'اختير', 'لم يُختر')}${p.khairkomRequired ? mark(r.khairkom, `${ar(r.nominations)} مرشح`, 'لم يُرشّح') : ''}<td class="e"><button class="btn x s" data-a="wkRing" data-v="${esc(r.username)}" aria-label="درجات طلاب ${esc(r.full_name)}">درجات طلابه</button></td></tr>`).join('') || `<tr><td class="none" colspan="8">${show === 'done' ? 'لم ينجز أحد بعد' : 'لم يبقَ أحد، أنجز الجميع'}</td></tr>`}</tbody></table></div>`;
  }

  // ---------- الفرسان ----------
  function championsTab() {
    if (progress?.key !== key()) return loadingBox();
    const rows = progress.data.champions, chosen = rows.filter(r => r.student_name), wait = rows.filter(r => !r.student_name), ringOf = r => esc(r.ring_name || r.class_name);
    return `<div class="wkbar"><h2>${ar(chosen.length)} من ${ar(rows.length)} حلقة اختارت فارسها</h2><div class="act">${pdf('champions', 'فرسان الأسبوع PDF')}</div></div>
    <div class="wks">${chosen.length ? `<div class="kns">${chosen.map(r => `<article class="kn">${i('star')}<div><b>${esc(r.student_name)}</b><small>حلقة ${ringOf(r)}، ${esc(r.teacher_name)}</small>${r.note ? `<p>${esc(r.note)}</p>` : ''}</div></article>`).join('')}</div>` : '<div class="wkno"><p>لم يُختر أي فارس لهذا الأسبوع بعد. تظهر الأسماء هنا فور اختيارها.</p></div>'}
    ${wait.length ? `<section class="knw"><h2>لم تختر بعد</h2><div>${wait.map(r => `<span><b>${ringOf(r)}</b> ${esc(r.teacher_name)}</span>`).join('')}</div></section>` : ''}</div>`;
  }

  // ---------- الدرجات ----------
  function ringPicker() {
    const list = state().school, at = list.findIndex(r => r.username === ringNow()), to = k => list[(at + k + list.length) % list.length]?.username || '';
    return `<div class="rgp"><button class="btn x" data-a="wkRing" data-v="${esc(to(-1))}" aria-label="الحلقة السابقة">‹</button><select id="wkring" aria-label="الحلقة">${list.map(r => `<option value="${esc(r.username)}" ${r.username === ringNow() ? 'selected' : ''}>${esc(r.ring)}، ${esc(r.name)}</option>`).join('')}</select><button class="btn x" data-a="wkRing" data-v="${esc(to(1))}" aria-label="الحلقة التالية">›</button></div>`;
  }
  function scoresTab() {
    if (!ringNow()) return '<div class="wkno"><p>لا توجد حلقات بعد</p></div>';
    if (scores?.key !== key()) return `<div class="wkg"><aside class="wka">${ringPicker()}</aside><div>${loadingBox()}</div></div>`;
    const { term, week } = state(), weeks = termWeeks(term), { review, rows, insights: n, rated, knight } = scoreRows({ context: scores.data, changes, username: ringNow(), week, weeks, sort });
    const approved = review?.status === 'submitted', gap = n.weekChange, top = rows.filter(r => r.mark).sort((a, b) => b.mark.total - a.mark.total || a.student.full_name.localeCompare(b.student.full_name, 'ar')).slice(0, 3);
    const change = gap == null ? '' : `<small class="${gap > .05 ? 'up' : gap < -.05 ? 'dn' : ''}">${Math.abs(gap) <= .05 ? 'مثل الأسبوع السابق' : `${gap > 0 ? '↑ أعلى' : '↓ أقل'} من الأسبوع السابق بـ ${decimal(Math.abs(gap))}`}</small>`;
    const mixed = new Set(rows.map(r => r.student.source_class || '')).size > 1; // a ring of several school classes says which is whose
    const trend = n.trend.slice(-10), name = value => ar(weekNumber(term, weeks.indexOf(value)));
    return `<div class="wkg"><aside class="wka" tabindex="0" aria-label="ملخص الحلقة">${ringPicker()}
      <div class="avg"><span>متوسط الحلقة</span><b>${decimal(n.weekAverage)}<small> من ${ar(WEEKLY_MAX)}</small></b>${change}</div>
      <dl><div><dt>متوسط الفصل</dt><dd>${decimal(n.termAverage)}</dd></div><div><dt>تحسّنوا عن متوسطهم</dt><dd>${ar(n.improved)}</dd></div><div><dt>تراجعوا ٣ نقاط فأكثر</dt><dd>${ar(n.dropped)}</dd></div><div><dt>لم يُقيَّموا</dt><dd>${ar(n.missing)}</dd></div><div><dt>الفارس</dt><dd>${esc(knight?.full_name || 'لم يُختر')}</dd></div></dl>
      ${top.length ? `<h2>الأعلى درجة</h2><ol class="tp">${top.map(r => `<li><span>${esc(r.student.full_name)}</span><b>${ar(r.mark.total)}</b></li>`).join('')}</ol>` : ''}
      <h2>متوسط الحلقة كل أسبوع</h2><div class="tr" role="img" aria-label="${esc(trend.map(t => `الأسبوع ${name(t.week)}: ${t.average == null ? 'بلا درجات' : decimal(t.average)}`).join('، '))}">${trend.map(t => `<i class="${t.week === week ? 'now' : ''} ${t.approved || t.week === week ? '' : 'off'}" style="--v:${t.average == null || !t.approved && t.week !== week ? 0 : Math.round(t.average * 100 / WEEKLY_MAX)}%"><u>${t.average == null || !t.approved && t.week !== week ? '–' : decimal(t.average)}</u><s></s><em>${name(t.week)}</em></i>`).join('')}</div>
      <h2>قوة الحلقة وضعفها</h2><div class="cr">${n.criteria.map(c => `<div><span>${c.label}</span><b>${c.week == null ? '–' : per(Math.round(c.week * 100))}</b>${meter(Math.round((c.week || 0) * 100))}<small>متوسط الفصل ${c.term == null ? '–' : per(Math.round(c.term * 100))}</small></div>`).join('')}</div></aside>
    <div class="wkm"><div class="wkbar"><h2>${ar(rated)} من ${students(rows.length)} <span class="ck ${approved ? 'y' : ''}">${approved ? `${i('check')}معتمد` : 'لم يُعتمد'}</span>${classBefore(ringNow())}</h2><div class="act"><div class="seg" role="group" aria-label="ترتيب الطلاب">${[['name', 'بالاسم'], ['score', 'بالدرجة']].map(([v, t]) => `<button data-a="wkSort" data-v="${v}" ${pressed(sort === v)}>${t}</button>`).join('')}</div>${pdf('ring', 'تقرير الحلقة PDF')}${approved ? '<button class="btn l" data-a="wkReopen">أعد فتح التقييم</button>' : ''}${openTeacher() ? '<button class="btn l" data-a="wkAct">افتح لوحته</button>' : ''}</div></div>
      <div class="rep wkt sc4" tabindex="0" aria-label="درجات الطلاب"><table><thead><tr><th>الطالب</th>${FIELDS.map(f => `<th>${f[1]} <small>${ar(f[2])}</small></th>`).join('')}<th>التميّز</th><th>المجموع</th><th>متوسطه السابق</th></tr></thead><tbody>${rows.map(({ student, mark, past, knight: star }) => `<tr class="${mark ? '' : 'nil'}"><td><b>${esc(student.full_name)}</b>${star ? ` <span class="fs">${i('star')}الفارس</span>` : ''}${mixed ? `<small>${esc(student.source_class || '')}</small>` : ''}</td>${FIELDS.map(f => `<td>${mark ? ar(mark[f[0]] ?? '–') : '–'}</td>`).join('')}<td>${mark ? ar((mark.bonus_memorization || 0) + (mark.bonus_revision || 0)) : '–'}</td><td class="t">${mark ? ar(mark.total) : 'لم يُقيَّم'}</td><td>${past?.pastAverage == null ? '–' : `${decimal(past.pastAverage)} <span class="${past.state === 'up' ? 'up' : ['down', 'drop'].includes(past.state) ? 'dn' : ''}">${ARROWS[past.state] || ''}</span>`}</td></tr>`).join('') || '<tr><td class="none" colspan="8">لا طلاب في هذه الحلقة</td></tr>'}</tbody></table></div></div></div>`;
  }

  const BODY = { reports: progressTab, champions: championsTab, evaluation: scoresTab, nimrWeekly: () => '<div class="wks" id="nimr"></div>' };
  const tabs = () => `<div class="seg wktabs" role="group" aria-label="متابعة الأسبوع">${Object.entries(WEEK_TABS).map(([v, t]) => `<button data-a="section" data-v="${v}" ${pressed(tab() === v)}>${t}${v === 'nimrWeekly' && waiting ? `<em aria-label="${ar(waiting)} بانتظار المراجعة">${ar(waiting)}</em>` : ''}</button>`).join('')}</div>`;
  const page = () => `<div class="full wkp2">${head(tab() === 'nimrWeekly' ? 'كل أسابيع الفصل' : `${weekSelect()} ${state().isOpen(state().week) ? '' : `<span class="ck">${i('lock')}الأسبوع مغلق</span>`}`, 'متابعة الأسبوع', tabs())}${BODY[tab()]()}</div>`;

  // ---------- البيانات ----------
  async function load(quiet = false) {
    const { term, week } = state(), wanted = key(), mine = ++turn, scoring = tab() === 'evaluation';
    asked = wanted; if (!quiet) problem = '';
    try {
      const [data, moved, late] = await Promise.all([scoring ? api.context(ringNow(), term.id) : api.teacherProgress(term.id, week), api.classChanges(), api.nimrWeeklyWaiting().catch(() => waiting)]);
      if (mine !== turn || !page.on) return;
      const before = scoring ? scores : progress, same = quiet && before?.key === wanted && late === waiting && (scoring ? evaluationSignature(before.data) === evaluationSignature(data) && JSON.stringify(before.data.students) === JSON.stringify(data.students) : JSON.stringify(before.data) === JSON.stringify(data));
      changes = moved; waiting = late;
      if (scoring) scores = { key: wanted, data }; else progress = { key: wanted, data };
      if (!same) render();
    } catch (error) {
      if (mine !== turn || failed(error) || quiet) return;
      problem = errorText(error); render();
    }
  }
  // After every drawing of the page: the board returns to its place, and missing data is asked for once.
  function mounted() {
    page.on = true;
    const host = document.querySelector('#nimr');
    if (host) {
      board ||= createNimrWeeklyBoard({ repo: api, author: () => state().school.find(r => r.username === NIMR)?.name || 'محمد نمر فوزي', confirm: (title, text, yes) => confirm(title, text, yes), showPdf: saveFile, onWaitingChange: countWaiting });
      return void board.show(host, state().term);
    }
    if ((tab() === 'evaluation' ? scores : progress)?.key !== key() && asked !== key()) load();
  }
  async function countWaiting() {
    try { waiting = await api.nimrWeeklyWaiting(); } catch { return; }
    const button = document.querySelector('.wktabs [data-v=nimrWeekly]'); if (!button) return;
    button.querySelector('em')?.remove(); if (waiting) button.insertAdjacentHTML('beforeend', `<em aria-label="${ar(waiting)} بانتظار المراجعة">${ar(waiting)}</em>`);
  }
  function saveFile({ blob }, filename) {
    const url = URL.createObjectURL(blob), link = Object.assign(document.createElement('a'), { href: url, download: filename });
    document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  async function makePdf(kind) {
    if (making) return;
    making = kind; render();
    const { term, week } = state(), common = { term, week, weekNumber: number(), weekEnd: weekEnd(week) }, username = ringNow();
    try {
      const [sheets, reports] = await Promise.all([import('../assets/report-sheet.mjs?v=1'), import('../assets/report-layout.mjs?v=sheets1')]);
      let markup;
      if (kind === 'progress') { const data = await api.teacherProgress(term.id, week); markup = reports.buildTeacherProgressReport({ ...common, progress: summarizeTeacherProgress(data.teachers, data.reviews, data.champions, data.nominations.rows, week, common.weekNumber) }); }
      if (kind === 'average') markup = averageReport(sheets, state());
      if (kind === 'champions') markup = reports.buildChampionsReport({ ...common, champions: await api.champions(term.id, week) });
      if (kind === 'weekly') { const [teachers, overview, classChanges] = await Promise.all([api.teachers(), api.overview(term.id), api.classChanges()]); markup = reports.buildWeeklyReport({ ...common, teachers, overview, classChanges }); }
      if (kind === 'ring') { const [teachers, overview, classChanges] = await Promise.all([api.teachers(), api.context(username, term.id), api.classChanges()]); markup = reports.buildWeeklyReport({ ...common, teachers, overview, classChanges, teacherUsername: username }); }
      await sheets.downloadSheets(await sheets.layoutReport(markup), (n, all) => { const b = document.querySelector(`[data-a=wkPdf][data-v=${kind}]`); if (b && all > 1) b.textContent = `صفحة ${ar(n)} من ${ar(all)}…`; });
    } catch (error) { if (!failed(error)) toast('تعذر تجهيز الملف. تحقق من الاتصال وحاول مرة أخرى'); }
    finally { making = ''; render(); }
  }

  return {
    page, mounted,
    left() { page.on = false; asked = ''; },
    refresh() { if (page.on && tab() !== 'nimrWeekly' && !making) load(true); },
    setRing(value) { ring = value; },
    pickRing(value) { ring = value; asked = ''; render(); },
    unsaved: () => !!board?.hasUnsaved(),
    reset() { turn++; page.on = false; board = progress = scores = null; ring = asked = problem = making = ''; waiting = 0; focus = 'weekly'; show = 'all'; },
    actions: {
      wkFocus(v) { focus = v; render(); }, wkShow(v) { show = v; render(); }, wkSort(v) { sort = v; render(); },
      wkRing(v) { ring = v; asked = ''; if (tab() === 'evaluation') render(); else ui.goSection('evaluation'); },
      wkRetry() { problem = ''; load(); render(); },
      wkPdf(v) { return makePdf(v); },
      wkAct() { return openTeacher()(ringNow()); },
      async wkReopen() {
        const review = scores?.data.reviews.find(row => row.week_start === state().week); if (!review) return;
        if (!await confirm('إعادة فتح التقييم؟', 'يرجع تقييم هذا الأسبوع مسودة ليعدّله المعلم، ثم يعتمده من جديد. اختيار الفارس لا يتغير.', 'أعد الفتح')) return;
        await guarded(async () => { try { await api.reopen({ p_review: review.id, p_version: review.version }); toast('فُتح التقييم للمعلم'); } finally { scores = null; asked = ''; } await reloadSchool(); });
      },
    },
  };
}
