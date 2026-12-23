// ملف الحلقة عند الإدارة: كل ما يخص حلقة واحدة في شاشة واحدة، وكل بطاقة تفتح تفاصيلها.
// الأرقام من نفس حسابات «متابعة الأسبوع» و«تقارير الفترة».
import { termWeeks, weekNumber } from '../assets/evaluation-model.mjs';
import { WEEKLY_MAX } from '../assets/weekly-insights-model.mjs';
import { classChangeFor, monthBeforeChange, weekBeforeChange } from '../assets/class-change.mjs';
import { amountSummary } from '../assets/monthly-editor.mjs?v=4';
import { LEVELS, levelLabel } from '../assets/student-levels-model.mjs';
import { scoreRows } from './admin-week.mjs?v=2';
import { currentLevelPeriod, reportRows } from './admin-period.mjs?v=2';

// Every student of the ring with the week's mark, the period's amounts and the level, and who needs following up.
export function ringFile({ data, username, week, weeks, month, term, sort = 'name' }) {
  const scores = scoreRows({ context: data.context, changes: data.classChanges, username, week, weeks, sort });
  const report = reportRows({ data: { reports: data.monthly.report ? [data.monthly.report] : [], entries: data.monthly.entries, rangeRules: data.monthly.rangeRequired ? [{ teacher_username: username }] : [],
    students: data.context.students, classChanges: data.classChanges, rosterExceptions: data.rosterExceptions }, username, month, term });
  const period = new Map(report.rows.map(r => [r.student.id, r])), levels = new Map((data.sheet?.levels || []).map(r => [r.student_id, r]));
  const rows = scores.rows.map(r => ({ ...r, period: period.get(r.student.id) || null, level: levels.get(r.student.id) || null }));
  const follow = rows.flatMap(r => {
    const why = [...(r.level?.level === 'struggling' ? [`متعثر${r.level.note ? `: ${r.level.note}` : ''}`] : []), ...(r.past?.state === 'drop' ? ['نزلت درجته ٣ نقاط أو أكثر عن متوسطه'] : [])];
    return why.length ? [{ student: r.student, why }] : [];
  });
  const active = rows.filter(r => r.student.active);
  return { ...scores, rows, follow, monthDone: report.rows.filter(r => r.state !== 'missing').length, monthTotal: report.rows.length,
    levels: Object.fromEntries(LEVELS.map(l => [l.key, active.filter(r => r.level?.level === l.key).length])), rated: scores.rated, levelled: active.filter(r => r.level?.level).length };
}

export function createAdminRing({ api, state, ui }) {
  const { ar, esc, i, pct, per, meter, head, pressed, students, weekSelect, monthSelect, monthName, errorText, failed, render, openTeacher } = ui;
  let ring = '', sort = 'name', data = null, problem = '', asked = '', turn = 0, on = false;
  const ringNow = () => state().school.some(r => r.username === ring) ? ring : state().school[0]?.username || '';
  const key = () => [state().term.id, state().month, ringNow()].join('|');
  const decimal = value => value == null ? '–' : ar(Number.isInteger(value) ? value : value.toFixed(1));
  const box = (text, retry) => `<div class="wkno"><p role="status">${esc(text)}</p>${retry ? '<button class="btn" data-a="rgRetry">أعد المحاولة</button>' : ''}</div>`;

  function picker() {
    const list = state().school, now = ringNow(), at = list.findIndex(r => r.username === now), to = k => list[(at + k + list.length) % list.length].username;
    return `<div class="rgp"><button class="btn x" data-a="rgPick" data-v="${esc(to(-1))}" aria-label="الحلقة السابقة">‹</button><select id="rgring" aria-label="اختر الحلقة">${list.map(r => `<option value="${esc(r.username)}" ${r.username === now ? 'selected' : ''}>${esc(r.ring)}، ${esc(r.name)}</option>`).join('')}</select><button class="btn x" data-a="rgPick" data-v="${esc(to(1))}" aria-label="الحلقة التالية">›</button></div>`;
  }
  const amount = (r, kind) => {
    if (!r.period) return '<td class="am is-none">–</td>';
    if (r.period.state === 'absent') return '<td class="am is-absent">غائب</td>';
    const s = amountSummary(r.period.row[kind], kind); return `<td class="am is-${s.state}">${esc(s.state === 'missing' ? 'لم يُسجّل' : s.text)}</td>`;
  };
  const LEVEL = { excellent: 'y', average: 'm', struggling: '' }, ARROW = { up: ['up', '↑'], down: ['dn', '↓'], drop: ['dn', '↓'], same: ['', '='] };
  function body(r) {
    const { term, week, month } = state(), weeks = termWeeks(term), f = ringFile({ data, username: r.username, week, weeks, month, term, sort }), n = f.insights, approved = f.review?.status === 'submitted', gap = n.weekChange;
    const change = classChangeFor(data.classChanges, r.username), was = weekBeforeChange(change, week) || monthBeforeChange(change, month), trend = n.trend.slice(-10), name = w => ar(weekNumber(term, weeks.indexOf(w))), known = t => t.average != null && (t.approved || t.week === week);
    const card = (action, tone, icon, title, value, small, fill, label) => `<button class="t-${tone}" data-a="${action}" aria-label="${esc(label)}"><span>${i(icon)}${title}</span><b>${value}</b> <small>${small}</small>${meter(fill)}</button>`;
    const cards = [
      card('rgScores', 'gr', 'check', 'متوسط الأسبوع', decimal(n.weekAverage), n.weekAverage == null ? 'لا درجات بعد' : `من ${ar(WEEKLY_MAX)}${gap == null ? '' : Math.abs(gap) <= .05 ? '، مثل السابق' : `، ${gap > 0 ? '↑' : '↓'} ${decimal(Math.abs(gap))}`}`, pct(n.weekAverage || 0, WEEKLY_MAX), 'متوسط الأسبوع، افتح درجات الحلقة'),
      `<button class="t-co kc" data-a="rgScores" aria-label="فارس الأسبوع، افتح درجات الحلقة"><span>${i('star')}فارس الأسبوع</span><b>${esc(f.knight?.full_name || 'لم يُختر بعد')}</b></button>`,
      card('rgReport', 'pu', 'book', `تقرير ${monthName(month)}`, per(pct(f.monthDone, f.monthTotal)), `${ar(f.monthDone)} من ${ar(f.monthTotal)}`, pct(f.monthDone, f.monthTotal), 'افتح تقرير الحفظ والمراجعة للحلقة'),
      card('rgLevels', 'tq', 'steps', 'مستوى الطلاب', f.levelled ? ar(f.levels.excellent) : '–', f.levelled ? `ممتاز، و${ar(f.levels.average)} متوسط، و${ar(f.levels.struggling)} متعثر` : 'لم يُقدَّر أحد بعد', pct(f.levels.excellent, f.levelled), 'افتح مستوى طلاب الحلقة')];
    const past = r => { const a = ARROW[r.past?.state]; return `<td>${r.past?.pastAverage == null ? '–' : `${decimal(r.past.pastAverage)}${a ? ` <span class="${a[0]}">${a[1]}</span>` : ''}`}</td>`; };
    return `<div class="bases wkc4 rgc">${cards.join('')}</div><div class="wkg"><aside class="wka" tabindex="0" aria-label="تطور الحلقة ومن يحتاج متابعة">
      <h2>متوسط الحلقة كل أسبوع</h2><div class="tr" role="img" aria-label="${esc(trend.map(t => `الأسبوع ${name(t.week)}: ${known(t) ? decimal(t.average) : 'بلا درجات'}`).join('، '))}">${trend.map(t => `<i class="${t.week === week ? 'now' : ''}" style="--v:${known(t) ? Math.round(t.average * 100 / WEEKLY_MAX) : 0}%"><u>${known(t) ? decimal(t.average) : '–'}</u><s></s><em>${name(t.week)}</em></i>`).join('')}</div>
      <p class="hint">متوسط الفصل حتى الآن ${decimal(n.termAverage)} من ${ar(WEEKLY_MAX)}.</p>
      <h2>يحتاجون متابعة</h2>${f.follow.length ? `<ul class="fw">${f.follow.map(x => `<li><b>${esc(x.student.full_name)}</b>${x.why.map(w => `<small>${esc(w)}</small>`).join('')}</li>`).join('')}</ul>` : '<p class="hint">لا أحد الآن. يظهر هنا المتعثر، ومن نزلت درجته ٣ نقاط عن متوسطه.</p>'}</aside>
    <div class="wkm"><div class="wkbar"><h2>${students(f.rows.length)} <span class="ck ${approved ? 'y' : ''}">${approved ? `${i('check')}تقييم الأسبوع معتمد` : `قُيّم ${ar(f.rated)}، ولم يُعتمد`}</span>${was ? `<small class="was">طلاب ${esc(change.class_before)} وقتها</small>` : ''}</h2><div class="act"><div class="seg" role="group" aria-label="ترتيب الطلاب">${[['name', 'بالاسم'], ['score', 'بالدرجة']].map(([v, t]) => `<button data-a="rgSort" data-v="${v}" ${pressed(sort === v)}>${t}</button>`).join('')}</div>${openTeacher() ? `<button class="btn l" data-a="rgAct">${i('users')}افتح لوحته</button>` : ''}</div></div>
      <div class="rep wkt rgt" tabindex="0" aria-label="طلاب الحلقة"><table><thead><tr><th>الطالب</th><th>درجة الأسبوع</th><th>متوسطه السابق</th><th>الحفظ</th><th>المراجعة</th><th>المستوى</th></tr></thead><tbody>${f.rows.map(x => `<tr class="${x.mark ? '' : 'nil'}"><td><b>${esc(x.student.full_name)}</b>${x.knight ? ` <span class="fs">${i('star')}الفارس</span>` : ''}<small>${esc(x.student.source_class || '')}</small></td><td class="t">${x.mark ? ar(x.mark.total) : 'لم يُقيَّم'}</td>${past(x)}${amount(x, 'memorization')}${amount(x, 'revision')}<td><span class="ck ${x.level?.level ? LEVEL[x.level.level] : 'g'}">${levelLabel(x.level?.level)}</span></td></tr>`).join('') || '<tr><td class="none" colspan="6">لا طلاب في هذه الحلقة</td></tr>'}</tbody></table></div></div></div>`;
  }
  function page() {
    const r = state().school.find(x => x.username === ringNow());
    if (!r) return `<div class="full">${head('الحلقات', 'لا توجد حلقات بعد')}</div>`;
    return `<div class="full wkp2 rgf">${head(`${weekSelect()}${monthSelect()}`, `حلقة ${esc(r.ring)}، ${esc(r.name)}`, picker())}${data?.key === key() ? body(r) : problem ? box(problem, true) : box('جارٍ التحميل…')}</div>`;
  }

  async function load(quiet = false) {
    const mine = ++turn, wanted = key(), { term, month } = state(), username = ringNow(); asked = wanted; if (!quiet) problem = '';
    try {
      const [context, monthly, classChanges, rosterExceptions, periods] = await Promise.all([api.context(username, term.id), api.monthly(username, term.id, month), api.classChanges(), api.rosterExceptions(), api.levelPeriods(term.id)]);
      const period = currentLevelPeriod(periods || []), sheet = period ? await api.levelSheet(username, period.id) : null;
      if (mine !== turn || !on) return;
      if (key() !== wanted) { asked = ''; return; }
      const next = { key: wanted, context, monthly, classChanges, rosterExceptions, period, sheet }, same = quiet && JSON.stringify(data) === JSON.stringify(next);
      data = next; if (!same) render();
    } catch (error) {
      if (mine !== turn || failed(error) || quiet) return;
      problem = errorText(error); render();
    }
  }
  const pick = v => { ring = v; asked = problem = ''; render(); };
  return {
    page, pick,
    mounted() { on = true; if (ringNow() && data?.key !== key() && asked !== key()) load(); },
    left() { on = false; asked = ''; },
    refresh() { if (on && data?.key === key()) load(true); },
    reset() { turn++; on = false; data = null; ring = asked = problem = ''; sort = 'name'; },
    actions: {
      rgPick: pick, rgSort(v) { sort = v; render(); }, rgRetry() { problem = ''; load(); render(); }, rgAct() { return openTeacher()(ringNow()); },
      rgScores() { ui.openIn('evaluation', ringNow()); }, rgReport() { ui.openIn('monthly', ringNow()); }, rgLevels() { ui.openIn('levels', ringNow()); },
    },
  };
}
