// The monthly report of a ring: a compact roster (one line per student) and a focused editor for one
// student at a time. Used by the teacher while the period is open, and by the administration after it closes.
// The data shapes are the existing ones (monthly-model.mjs, period-two-model.mjs, revision-surahs.mjs);
// the database checks the same rules (save_monthly, admin_save_monthly_entry, guard_period_two_entry).
import { SURAHS, emptyMonthly, monthlyAbsent, monthlyProblem, monthlyRangeText, monthlyFreeText, setMonthlyAbsent, validMonthlyRange } from './monthly-model.mjs?v=periods3c';
import { START_REASONS, DIRECTION_LABELS, pointText, startMemorization, periodTwoMemorizationProblem, reachedSurahOrder } from './period-two-model.mjs?v=periods3c';
import { isSurahRevision, normalizeSurahs, revisionFromSurahs, surahAyat, surahGroups, surahListText } from './revision-surahs.mjs?v=periods3c';
import { memorizationCount, legacyMemorization } from './period-two-view.mjs?v=periods3c';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ar = value => new Intl.NumberFormat('ar-EG', { useGrouping: false }).format(value);
const arDigits = text => String(text).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
const surahName = n => SURAHS[n - 1]?.name || '';
const KINDS = { memorization: 'الحفظ', revision: 'المراجعة' };
const emptyRange = () => ({ from_surah: null, from_ayah: null, to_surah: null, to_ayah: null });
export const normalizeName = text => String(text || '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
const initials = name => { const w = String(name || '').trim().split(/\s+/); return (w[0]?.[0] || '؟') + (w[1]?.[0] || ''); };

// ---------- amounts in words ----------
export function ayatCount(value) {
  if (!value || value.absent || value.none) return null;
  return memorizationCount(value);
}

// One short line for the roster: «البقرة ١ ← آل عمران ٢٠ · ٣٠٦ آيات».
export function amountSummary(value, kind) {
  if (value?.absent === true) return { state: 'absent', text: 'غائب' };
  if (value?.none === true) return { state: 'none', text: kind === 'memorization' ? 'لا يوجد حفظ' : 'لا توجد مراجعة' };
  if (isSurahRevision(value) && value.surahs.length) return { state: 'ok', text: surahListText(value.surahs).replace(/^سور: /, ''), count: surahAyat(value.surahs) };
  const r = value?.range;
  if (validMonthlyRange(r)) {
    const same = r.from_surah === r.to_surah;
    const text = same ? `${surahName(r.from_surah)} ${ar(r.from_ayah)}–${ar(r.to_ayah)}` : `${surahName(r.from_surah)} ${ar(r.from_ayah)} ← ${surahName(r.to_surah)} ${ar(r.to_ayah)}`;
    return { state: 'ok', text, count: ayatCount(value) };
  }
  if (typeof value?.text === 'string' && value.text.trim() && !r) return { state: 'legacy', text: value.text.trim() };
  return { state: 'missing', text: 'لم يُسجّل بعد' };
}

const ayatWord = n => n === 1 ? 'آية واحدة' : n === 2 ? 'آيتان' : `${ar(n)} ${n >= 3 && n <= 10 ? 'آيات' : 'آية'}`;

// ---------- precise problems, in the teacher's words ----------
function pointProblem(surah, ayah, word) {
  const s = SURAHS[surah - 1];
  if (!s) return `اختر سورة ${word}.`;
  if (ayah === null || ayah === undefined || ayah === '') return `اكتب آية ${word} في سورة ${s.name}.`;
  if (!Number.isInteger(ayah) || ayah < 1 || ayah > s.verses) return `سورة ${s.name} عدد آياتها ${ar(s.verses)}؛ اكتب آية من ١ إلى ${ar(s.verses)}.`;
  return '';
}

export function rangeProblem(range) {
  const r = range || {};
  const start = pointProblem(r.from_surah, r.from_ayah, 'البداية');
  if (start) return start;
  const end = pointProblem(r.to_surah, r.to_ayah, 'النهاية');
  if (end) return end;
  if (r.from_surah === r.to_surah && r.to_ayah < r.from_ayah) return `في سورة ${surahName(r.to_surah)}: آية النهاية (${ar(r.to_ayah)}) قبل آية البداية (${ar(r.from_ayah)}).`;
  return '';
}

// { memorization, revision }: '' when the amount can be saved, otherwise what is missing.
export function amountProblems(row, { requireRange = false, periodTwo = false } = {}) {
  const out = { memorization: '', revision: '' };
  if (monthlyAbsent(row)) return out;
  for (const kind of Object.keys(KINDS)) {
    const value = row?.[kind];
    if (!value || value.none) continue;
    if (periodTwo && kind === 'memorization') { out[kind] = periodTwoMemorizationProblem(value); continue; }
    if (periodTwo && kind === 'revision') { out[kind] = isSurahRevision(value) && value.surahs.length ? '' : 'اختر سور المراجعة التي راجعها الطالب.'; continue; }
    if (isSurahRevision(value)) { out[kind] = value.surahs.length ? '' : 'اختر سورة واحدة على الأقل.'; continue; }
    if (monthlyFreeText(value)) { out[kind] = requireRange ? 'هذا المقدار مكتوب نصًا؛ حدّد السور والآيات بدلًا منه.' : ''; continue; }
    out[kind] = rangeProblem(value.range);
  }
  return out;
}

// ---------- the roster ----------
// state: complete (saved and unchanged) | ready (complete, not saved) | missing | absent
export function studentState(row, savedComplete, options) {
  if (monthlyAbsent(row)) return savedComplete ? 'absent' : 'ready';
  if (monthlyProblem(row, options)) return 'missing';
  return savedComplete ? 'complete' : 'ready';
}

const STATE_LABELS = {
  complete: ['✓', 'محفوظ'],
  ready: ['●', 'لم يُحفظ'],
  missing: ['◷', 'يحتاج إدخال'],
  absent: ['—', 'غائب'],
};

function amountCell(value, kind) {
  const s = amountSummary(value, kind);
  return `<div class="me-amount is-${s.state} me-${kind}"><span class="me-amount-label">${KINDS[kind]}</span><strong>${esc(s.text)}</strong>${s.count ? `<small>${ayatWord(s.count)}</small>` : s.state === 'legacy' ? '<small>مكتوب نصًا</small>' : ''}</div>`;
}

// filter: pending | complete | all. editable: show «إدخال/تعديل»; otherwise «عرض».
export function monthlyRosterMarkup({ students, rows, finished, options = {}, editable = true, filter = 'all', query = '', admin = false }) {
  const list = students.filter(s => rows.has(s.id));
  const states = new Map(list.map(s => [s.id, studentState(rows.get(s.id), finished(s.id), options)]));
  const done = list.filter(s => ['complete', 'absent'].includes(states.get(s.id))).length;
  const percent = list.length ? Math.round(done * 100 / list.length) : 0;
  const chip = (id, label, n) => `<button type="button" class="me-filter ${filter === id ? 'is-active' : ''}" data-me-filter="${id}" aria-pressed="${filter === id}">${label}<b>${ar(n)}</b></button>`;
  const shown = list.filter(s => {
    const st = states.get(s.id), isDone = ['complete', 'absent'].includes(st);
    return filter === 'all' || (filter === 'complete' ? isDone : !isDone);
  });
  const q = normalizeName(query.trim());
  const line = (student, index) => {
    const row = rows.get(student.id), st = states.get(student.id), [icon, label] = STATE_LABELS[st];
    const empty = st === 'missing' && amountSummary(row.memorization, 'memorization').state === 'missing' && amountSummary(row.revision, 'revision').state === 'missing';
    const action = editable ? (empty ? 'إدخال' : 'تعديل') : 'عرض';
    return `<li class="me-row is-${st}" data-me-row="${esc(student.id)}" data-name="${esc(normalizeName(student.full_name))}" ${q && !normalizeName(student.full_name).includes(q) ? 'hidden' : ''}>
      <span class="me-index">${ar(index + 1)}</span>
      <span class="me-avatar" aria-hidden="true">${esc(initials(student.full_name))}</span>
      <div class="me-who"><strong>${esc(student.full_name)}</strong><span class="me-state"><i aria-hidden="true">${icon}</i>${label}</span>${student.active === false ? '<small>مؤرشف</small>' : ''}</div>
      ${monthlyAbsent(row) ? '<div class="me-amount is-absent me-wide"><strong>غائب — لم يحضر خلال الفترة</strong></div>' : empty ? '<div class="me-amount is-missing me-wide"><strong>لم يُسجَّل الحفظ والمراجعة بعد</strong></div>' : amountCell(row.memorization, 'memorization') + amountCell(row.revision, 'revision')}
      <button type="button" class="me-edit ${empty ? 'is-primary' : ''}" data-me-edit="${esc(student.id)}" aria-label="${action} تقرير ${esc(student.full_name)}">${editable ? '✎ ' : ''}${action}</button>
    </li>`;
  };
  return `<section class="me-roster ${admin ? 'is-admin' : ''}" aria-label="تقرير الطلاب">
    <div class="me-head">
      <div class="me-progress"><div><strong>${ar(done)}</strong><span>من ${ar(list.length)} طالبًا مكتمل ومحفوظ</span></div><div class="me-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}"><i style="width:${percent}%"></i></div></div>
      <label class="me-search"><span aria-hidden="true">⌕</span><input type="search" data-me-search placeholder="ابحث باسم الطالب" value="${esc(query)}" aria-label="ابحث باسم الطالب"></label>
      <div class="me-filters" role="group" aria-label="تصفية الطلاب">${chip('pending', 'يحتاج إدخال', list.length - done)}${chip('complete', 'مكتمل', done)}${chip('all', 'الكل', list.length)}</div>
    </div>
    ${shown.length ? `<ol class="me-list">${shown.map(s => line(s, list.indexOf(s))).join('')}</ol>`
      : `<p class="me-empty">${filter === 'pending' ? '🎉 اكتمل تقرير جميع الطلاب.' : 'لا يوجد طلاب في هذا التصنيف.'}</p>`}
  </section>`;
}

// ---------- the editor ----------
function surahOptions(numbers, selected, disabled = []) {
  const option = (n, off) => `<option value="${n}" ${selected === n ? 'selected' : ''} ${off ? 'disabled' : ''}>${ar(n)} · ${esc(surahName(n))} (${ar(SURAHS[n - 1].verses)})</option>`;
  return numbers.map(n => option(n, false)).join('') + (disabled.length ? `<optgroup label="قبل نقطة البداية — لا يمكن اختيارها">${disabled.map(n => option(n, true)).join('')}</optgroup>` : '');
}

// One point: surah + ayah with steppers and «أول/آخر السورة».
function pointMarkup({ kind, side, range, label, locked = false, order }) {
  const surah = range?.[`${side}_surah`] ?? null, ayah = range?.[`${side}_ayah`] ?? null, max = SURAHS[surah - 1]?.verses;
  const numbers = order?.allowed || SURAHS.map(s => s.number);
  const id = `me-${kind}-${side}`;
  return `<fieldset class="me-point" data-me-point="${kind}:${side}" ${locked ? 'disabled' : ''}>
    <legend>${label}</legend>
    <label class="me-surah" for="${id}-s"><span>السورة</span><select id="${id}-s" data-me-surah><option value="">اختر السورة…</option>${surahOptions(numbers, surah, order?.before || [])}</select></label>
    <div class="me-ayah"><label for="${id}-a">الآية <small data-me-max>${max ? `من ١ إلى ${ar(max)}` : ''}</small></label>
      <div class="me-stepper"><button type="button" data-me-step="-1" aria-label="الآية السابقة">−</button><input id="${id}-a" type="text" inputmode="numeric" autocomplete="off" maxlength="3" value="${ayah ?? ''}" placeholder="رقم" data-me-ayah><button type="button" data-me-step="1" aria-label="الآية التالية">+</button></div>
      <div class="me-quick"><button type="button" data-me-edge="first">أول السورة</button><button type="button" data-me-edge="last">آخر السورة</button></div></div>
  </fieldset>`;
}

function segmented(name, value, options) {
  return `<div class="me-seg" role="radiogroup" data-me-seg="${name}">${options.map(([v, label, icon]) => `<button type="button" role="radio" aria-checked="${value === v}" class="${value === v ? 'is-on' : ''}" data-me-value="${v}">${icon ? `<span aria-hidden="true">${icon}</span>` : ''}${label}</button>`).join('')}</div>`;
}

/**
 * Opens the editor for students[index].
 * getRow(id) -> working row; saved(id) -> true when saved and unchanged.
 * continuation(id) -> second-period start (teacher only); admin: editing a closed period.
 * onSave(id, row, extra) -> Promise; throws an Error with an Arabic message on failure.
 */
export function openMonthlyEditor({ students, index, getRow, saved, options = {}, continuation = () => null, admin = false, canEdit = true, periodLabel = '', onSave, onClosed }) {
  const periodTwo = !!options.periodTwo;
  let at = index, work, original, problems, busy = false, pendingNav = null, applyAll = false, revisionQuery = '';
  const dialog = document.createElement('dialog');
  dialog.className = 'me-dialog';
  dialog.setAttribute('dir', 'rtl');
  document.body.append(dialog);

  const student = () => students[at];
  const dirty = () => JSON.stringify(work) !== JSON.stringify(original);
  function load(i) {
    at = i; pendingNav = null; applyAll = false; revisionQuery = '';
    original = structuredClone(getRow(student().id)); work = structuredClone(original);
    adminContinuation(); original = structuredClone(work); // the start note alone is not an edit
    draw();
    dialog.querySelector('.me-scroll')?.scrollTo({ top: 0 });
  }

  // Administration edits of a closed second period: the start is recorded as a correction.
  function adminContinuation() {
    if (!admin || !periodTwo || work.memorization.none || work.memorization.absent) return;
    const before = original.memorization, c = before?.continuation, r = work.memorization.range || {}, o = before?.range || {};
    const sameStart = c && o.from_surah === r.from_surah && o.from_ayah === r.from_ayah;
    if (!sameStart) work.memorization.continuation = { source: 'manual', reason: START_REASONS[c?.reason] ? c.reason : 'correction', direction: c?.direction ?? null, previous: c?.previous ?? null };
    else work.memorization.continuation = structuredClone(c);
  }

  function memorizationBody() {
    const value = work.memorization;
    if (value.none) return '<p class="me-none-note">لم يحفظ الطالب جديدًا في هذه الفترة.</p>';
    if (!periodTwo || admin) {
      if (monthlyFreeText(value)) return legacyMarkup('memorization', value);
      return pointsMarkup('memorization', value.range || emptyRange());
    }
    const c = value.continuation || {}, cont = continuation(student().id);
    const previous = c.previous || cont?.last;
    const last = previous ? `<p class="me-last">آخر حفظ مسجّل للطالب: <strong>${esc(arDigits(pointText(previous)))}</strong></p>` : '';
    if (!c.source && legacyMemorization(value)) {
      return `${legacyMarkup('memorization', value, '<button type="button" class="me-link" data-me-restart>↻ البدء من آخر نقطة مسجّلة</button>')}`;
    }
    if (!c.source && cont?.state === 'choose') {
      return `${last}<div class="me-choose"><p>أتم الطالب سورة ${esc(surahName(cont.last.surah))}. من أين بدأ حفظه الجديد؟</p>
        ${cont.options.map(o => `<button type="button" data-me-choose="${o.direction}"><strong>سورة ${esc(surahName(o.surah))}</strong><small>${DIRECTION_LABELS[o.direction]}</small></button>`).join('')}</div>`;
    }
    const r = value.range || emptyRange();
    let start;
    if (c.source === 'auto') {
      start = `<div class="me-start"><span>يبدأ من</span><strong>${esc(arDigits(pointText({ surah: r.from_surah, ayah: r.from_ayah })))}</strong>${c.direction ? `<small>${DIRECTION_LABELS[c.direction]}</small>` : ''}<button type="button" class="me-link" data-me-manual>البداية مختلفة؟</button></div>`;
    } else if (c.source === 'manual') {
      start = `<div class="me-manual"><div class="me-manual-head"><strong>بداية مختلفة عن آخر نقطة</strong>${cont && ['auto', 'choose'].includes(cont.state) ? '<button type="button" class="me-link" data-me-auto>↺ الرجوع للبداية التلقائية</button>' : ''}</div>
        <label class="me-reason">سبب التغيير<select data-me-reason><option value="">اختر السبب…</option>${Object.entries(START_REASONS).map(([k, t]) => `<option value="${k}" ${c.reason === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        ${pointMarkup({ kind: 'memorization', side: 'from', range: r, label: 'يبدأ من' })}<small class="me-hint">يظهر هذا التغيير للإدارة للمراجعة.</small></div>`;
    } else {
      start = `<p class="me-hint">${cont?.state === 'complete' ? 'وصل الطالب إلى نهاية المصحف في اتجاه حفظه.' : 'لا يوجد حفظ مسجّل للطالب في الفترات السابقة.'} حدّد بداية حفظه مرة واحدة.</p>${pointMarkup({ kind: 'memorization', side: 'from', range: r, label: 'يبدأ من' })}`;
    }
    const order = reachedSurahOrder(r, c.source === 'auto' ? c.direction : null);
    return `${last}${start}${pointMarkup({ kind: 'memorization', side: 'to', range: r, label: 'وصل إلى', order })}`;
  }

  function pointsMarkup(kind, range) {
    return `<div class="me-points">${pointMarkup({ kind, side: 'from', range, label: 'من' })}<span class="me-arrow" aria-hidden="true">←</span>${pointMarkup({ kind, side: 'to', range, label: 'إلى' })}</div>`;
  }

  function legacyMarkup(kind, value, extra = '') {
    return `<div class="me-legacy"><span>مسجّل سابقًا نصًا</span><p>${esc(value.text)}</p>
      ${options.requireRange ? '<small>في هذه الفترة يُطلب تحديد السور والآيات.</small>' : ''}
      <div>${extra || `<button type="button" class="me-link" data-me-convert="${kind}">تحديد السور والآيات بدلًا منه</button>`}</div></div>`;
  }

  function revisionBody() {
    const value = work.revision;
    if (value.none) return '<p class="me-none-note">لا توجد مراجعة في هذه الفترة.</p>';
    if (periodTwo) return `${!isSurahRevision(value) && value.text ? `<div class="me-legacy"><span>مسجّل سابقًا بالآيات</span><p>${esc(value.text)}</p><small>في هذه الفترة تُسجَّل المراجعة بالسور كاملة؛ اختر السور أدناه.</small></div>` : ''}${surahPickerMarkup(value)}`;
    if (monthlyFreeText(value)) return legacyMarkup('revision', value);
    const copy = !work.memorization.none && !work.memorization.absent ? '<button type="button" class="me-link" data-me-copy>⤓ نفس مقدار الحفظ</button>' : '';
    return `${copy}${pointsMarkup('revision', value.range || emptyRange())}`;
  }

  function surahPickerMarkup(value) {
    const chosen = new Set(isSurahRevision(value) ? value.surahs : []);
    const chips = [...chosen].sort((a, b) => a - b).map(n => `<button type="button" class="me-chip" data-me-unpick="${n}" aria-label="إزالة سورة ${esc(surahName(n))}">${esc(surahName(n))}<i aria-hidden="true">×</i></button>`).join('');
    const q = normalizeName(revisionQuery.trim());
    const groups = surahGroups().map(({ juz, surahs }) => {
      const visible = surahs.filter(s => !q || normalizeName(s.name).includes(q));
      if (!visible.length) return '';
      const all = surahs.every(s => chosen.has(s.number));
      return `<details class="me-juz" ${q || surahs.some(s => chosen.has(s.number)) ? 'open' : ''}><summary><span>الجزء ${ar(juz)}</span><button type="button" class="me-link" data-me-juz="${juz}">${all ? 'إلغاء الجزء' : 'اختيار الجزء كله'}</button></summary>
        <div class="me-juz-surahs">${visible.map(s => `<label class="${chosen.has(s.number) ? 'is-on' : ''}"><input type="checkbox" data-me-pick="${s.number}" ${chosen.has(s.number) ? 'checked' : ''}><span>${esc(s.name)}</span><small>${ar(s.verses)}</small></label>`).join('')}</div></details>`;
    }).join('');
    return `<div class="me-picked">${chips || '<span class="me-hint">لم تُختر سور بعد — اختر من القائمة أو حدّد نطاقًا.</span>'}</div>
      <div class="me-range-add"><label>من<select data-me-from><option value="">سورة…</option>${surahOptions(SURAHS.map(s => s.number), null)}</select></label>
        <label>إلى<select data-me-to><option value="">سورة…</option>${surahOptions(SURAHS.map(s => s.number), null)}</select></label>
        <button type="button" class="me-small" data-me-add-range>＋ إضافة النطاق</button>${chosen.size ? '<button type="button" class="me-link" data-me-clear>مسح الكل</button>' : ''}</div>
      <label class="me-search me-surah-search"><span aria-hidden="true">⌕</span><input type="search" data-me-surah-search placeholder="ابحث عن سورة…" value="${esc(revisionQuery)}"></label>
      <div class="me-juz-list">${groups || '<p class="me-hint">لا توجد سورة بهذا الاسم.</p>'}</div>
      ${!admin && canEdit ? `<label class="me-check"><input type="checkbox" data-me-apply-all ${applyAll ? 'checked' : ''}> تطبيق هذه السور أيضًا على باقي طلاب الحلقة الحاضرين</label>` : ''}`;
  }

  function previewLine(kind) {
    const value = work[kind];
    if (value.none) return `<p class="me-preview is-none">${kind === 'memorization' ? 'لا يوجد حفظ' : 'لا توجد مراجعة'}</p>`;
    const problem = problems[kind];
    if (problem) {
      const fresh = value.range && typeof value.range === 'object' && Object.values(value.range).every(v => v === null || v === undefined || v === '');
      return fresh ? '<p class="me-preview is-hint">ابدأ باختيار سورة البداية، ثم اكتب رقم الآية.</p>' : `<p class="me-preview is-bad" role="alert">${esc(problem)}</p>`;
    }
    const count = ayatCount(value);
    const text = isSurahRevision(value) ? surahListText(value.surahs) : value.text;
    if (!text) return '';
    return `<p class="me-preview is-ok">✓ ${esc(arDigits(text))}${count ? ` <b>· ${ayatWord(count)}</b>` : ''}</p>`;
  }

  function section(kind) {
    const value = work[kind];
    const title = kind === 'memorization' ? (periodTwo ? 'الحفظ الجديد' : 'مقدار الحفظ') : (periodTwo ? 'سور المراجعة' : 'مقدار المراجعة');
    return `<section class="me-card me-card-${kind}" data-me-kind="${kind}">
      <header><span class="me-icon" aria-hidden="true">${kind === 'memorization' ? '📖' : '↻'}</span><h3>${title}</h3>
        ${segmented(kind, value.none ? 'none' : 'amount', [['amount', 'سجّل المقدار'], ['none', kind === 'memorization' ? 'لا يوجد حفظ' : 'لا توجد مراجعة']])}</header>
      <div class="me-card-body">${kind === 'memorization' ? memorizationBody() : revisionBody()}</div>
      <div data-me-preview="${kind}">${previewLine(kind)}</div>
    </section>`;
  }

  function footerStatus() {
    const problem = monthlyProblem(work, options);
    if (!canEdit) return '<span>عرض فقط</span>';
    if (problem) return `<span class="is-bad">أكمل ${problem} للطالب</span>`;
    return dirty() ? '<span class="is-ready">● جاهز للحفظ</span>' : saved(student().id) ? '<span class="is-ok">✓ محفوظ</span>' : '<span class="is-ready">● جاهز للحفظ</span>';
  }

  function draw() {
    adminContinuation();
    problems = amountProblems(work, options);
    const s = student(), absent = monthlyAbsent(work), last = at === students.length - 1;
    const ready = !monthlyProblem(work, options);
    dialog.innerHTML = `<form novalidate class="me-form">
      <header class="me-top ${admin ? 'is-admin' : ''}">
        <button type="button" class="me-nav" data-me-nav="-1" ${at === 0 ? 'disabled' : ''} aria-label="الطالب السابق">→</button>
        <span class="me-avatar" aria-hidden="true">${esc(initials(s.full_name))}</span>
        <div class="me-title"><p>${admin ? 'تعديل الإدارة · ' : ''}${esc(periodLabel)} · الطالب ${ar(at + 1)} من ${ar(students.length)}</p><h2>${esc(s.full_name)}</h2></div>
        <button type="button" class="me-nav" data-me-nav="1" ${last ? 'disabled' : ''} aria-label="الطالب التالي">←</button>
        <button type="button" class="me-x" data-me-close aria-label="إغلاق">×</button>
      </header>
      ${pendingNav !== null ? `<div class="me-leave" role="alertdialog"><span>لديك تعديلات لم تُحفظ لهذا الطالب.</span><button type="button" class="me-small" data-me-leave="save" ${ready ? '' : 'disabled'}>حفظ ثم انتقال</button><button type="button" class="me-link" data-me-leave="discard">تجاهل التعديلات</button><button type="button" class="me-link" data-me-leave="stay">البقاء</button></div>` : ''}
      ${admin ? '<p class="me-admin-note">الفترة مغلقة على المعلمين. يُحفظ تعديلك فورًا في تقرير الحلقة ويُسجَّل باسم الإدارة.</p>' : ''}
      <div class="me-scroll">
      <fieldset class="me-body" ${canEdit && !busy ? '' : 'disabled'}>
        <section class="me-attend"><h3>الحضور خلال الفترة</h3>${segmented('attend', absent ? 'absent' : 'present', [['present', 'حاضر', '✓'], ['absent', 'غائب — لم يحضر', '—']])}</section>
        ${absent ? '<p class="me-absent-note">الطالب غائب؛ لا يُطلب له حفظ أو مراجعة، ويُحتسب تقريره مكتملًا.</p>' : section('memorization') + section('revision')}
        <label class="me-note"><span>ملاحظة للطالب <small>(اختيارية)</small></span><textarea data-me-note maxlength="500" rows="2" placeholder="مثال: يحتاج تثبيت سورة الملك">${esc(work.note || '')}</textarea><small data-me-note-count>${ar((work.note || '').length)} / ٥٠٠</small></label>
      </fieldset>
      </div>
      <p class="me-error" role="alert"></p>
      <footer class="me-foot">
        <div class="me-foot-status" aria-live="polite">${footerStatus()}</div>
        <button type="button" class="me-ghost" data-me-close>${canEdit ? 'إلغاء' : 'إغلاق'}</button>
        ${canEdit ? `<button type="submit" class="me-save ${last || admin ? 'is-main' : ''}" ${ready && !busy ? '' : 'disabled'}>${busy ? 'جارٍ الحفظ…' : admin ? '✓ حفظ التعديل' : '✓ حفظ'}</button>
        ${admin || last ? '' : `<button type="button" class="me-save is-main" data-me-save-next ${ready && !busy ? '' : 'disabled'}>✓ حفظ والتالي ←</button>`}` : ''}
      </footer>
    </form>`;
  }

  // Live refresh of the preview and footer without redrawing (keeps the caret while typing).
  function refresh(kind) {
    adminContinuation();
    problems = amountProblems(work, options);
    const ready = !monthlyProblem(work, options);
    if (kind) { const box = dialog.querySelector(`[data-me-preview="${kind}"]`); if (box) box.innerHTML = previewLine(kind); }
    dialog.querySelector('.me-foot-status').innerHTML = footerStatus();
    dialog.querySelectorAll('.me-save').forEach(b => { b.disabled = !ready || busy; });
  }

  function setPoint(kind, side, part, raw) {
    const value = work[kind];
    value.range ||= emptyRange();
    const n = raw === '' || raw === null ? null : Number(raw);
    value.range[`${side}_${part}`] = Number.isInteger(n) ? n : null;
    if (part === 'surah') {
      const max = SURAHS[value.range[`${side}_surah`] - 1]?.verses, ayah = value.range[`${side}_ayah`];
      if (max && ayah > max) value.range[`${side}_ayah`] = max;
      // A new amount within one surah: the end follows the start until the teacher changes it.
      if (side === 'from' && !value.range.to_surah && !(periodTwo && kind === 'memorization')) value.range.to_surah = value.range.from_surah;
    }
    value.text = monthlyRangeText(value.range) || '';
  }

  function setAmountMode(kind, mode) {
    const id = student().id;
    if (mode === 'none') work[kind] = { none: true, text: '' };
    else if (work[kind].none) {
      if (kind === 'memorization' && periodTwo && !admin) {
        const c = continuation(id);
        work.memorization = c && c.state !== 'choose' ? startMemorization(c) : emptyMonthly(id).memorization;
      } else if (kind === 'revision' && periodTwo) work.revision = { none: false, text: '', surahs: [] };
      else work[kind] = emptyMonthly(id)[kind];
    }
  }

  async function save(next) {
    if (busy) return;
    const error = dialog.querySelector('.me-error');
    if (monthlyProblem(work, options)) { error.textContent = 'أكمل الحفظ والمراجعة للطالب أولًا، أو اختر «لا يوجد».'; return; }
    busy = true; draw();
    try {
      await onSave(student().id, structuredClone(work), { applyRevisionToAll: applyAll && periodTwo && !work.revision.none });
      busy = false;
      if (next !== undefined && next !== null && students[next]) load(next);
      else close();
    } catch (failure) {
      busy = false; draw();
      dialog.querySelector('.me-error').textContent = failure?.message && /[؀-ۿ]/.test(failure.message) ? failure.message : 'تعذر الحفظ الآن. بياناتك ما زالت في النافذة؛ حاول مرة أخرى.';
    }
  }

  function navigate(step) {
    const target = at + step;
    if (!students[target]) return;
    if (canEdit && dirty()) { pendingNav = target; draw(); return; }
    load(target);
  }

  function close() { if (dialog.open) dialog.close(); }

  dialog.addEventListener('close', () => { dialog.remove(); onClosed?.(); });
  dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  dialog.addEventListener('click', event => {
    const t = event.target;
    if (t === dialog) return; // a click on the backdrop does not discard the teacher's input
    if (t.closest('[data-me-close]')) { if (!busy) close(); return; }
    const nav = t.closest('[data-me-nav]'); if (nav) { navigate(Number(nav.dataset.meNav)); return; }
    const leave = t.closest('[data-me-leave]');
    if (leave) { const a = leave.dataset.meLeave, target = pendingNav; if (a === 'stay') { pendingNav = null; draw(); } else if (a === 'discard') load(target); else save(target); return; }
    if (!canEdit || busy) return;
    if (t.closest('[data-me-save-next]')) { save(at + 1); return; }
    const seg = t.closest('[data-me-seg] [data-me-value]');
    if (seg) {
      const name = seg.closest('[data-me-seg]').dataset.meSeg, v = seg.dataset.meValue;
      if (name === 'attend') work = setMonthlyAbsent(work, v === 'absent');
      else setAmountMode(name, v);
      draw(); return;
    }
    const step = t.closest('[data-me-step],[data-me-edge]');
    if (step) {
      const point = step.closest('[data-me-point]'), [kind, side] = point.dataset.mePoint.split(':');
      const r = work[kind].range || emptyRange(), max = SURAHS[r[`${side}_surah`] - 1]?.verses;
      if (!max) { point.querySelector('[data-me-surah]').focus(); return; }
      const current = r[`${side}_ayah`] || 0;
      const value = step.dataset.meEdge ? (step.dataset.meEdge === 'first' ? 1 : max) : Math.min(max, Math.max(1, current + Number(step.dataset.meStep)));
      setPoint(kind, side, 'ayah', value);
      point.querySelector('[data-me-ayah]').value = value;
      refresh(kind); return;
    }
    const convert = t.closest('[data-me-convert]');
    if (convert) { const kind = convert.dataset.meConvert; work[kind] = { none: false, text: '', range: emptyRange(), ...(work[kind].continuation ? { continuation: work[kind].continuation } : {}) }; draw(); dialog.querySelector(`[data-me-point="${kind}:from"] select`)?.focus(); return; }
    if (t.closest('[data-me-copy]')) {
      if (!validMonthlyRange(work.memorization.range)) { dialog.querySelector('.me-error').textContent = 'أكمل مقدار الحفظ أولًا، ثم انسخه إلى المراجعة.'; return; }
      work.revision = { none: false, text: monthlyRangeText(work.memorization.range), range: structuredClone(work.memorization.range) }; draw(); return;
    }
    const choose = t.closest('[data-me-choose]');
    if (choose) { work.memorization = startMemorization(continuation(student().id), choose.dataset.meChoose); draw(); dialog.querySelector('[data-me-point="memorization:to"] select')?.focus(); return; }
    if (t.closest('[data-me-manual]')) { work.memorization.continuation = { ...work.memorization.continuation, source: 'manual', reason: '' }; draw(); dialog.querySelector('[data-me-reason]')?.focus(); return; }
    if (t.closest('[data-me-auto],[data-me-restart]')) { const c = continuation(student().id); work.memorization = c && c.state !== 'choose' ? startMemorization(c) : emptyMonthly(student().id).memorization; draw(); return; }
    const unpick = t.closest('[data-me-unpick]');
    if (unpick) { setSurahs((work.revision.surahs || []).filter(n => n !== Number(unpick.dataset.meUnpick))); return; }
    const juz = t.closest('[data-me-juz]');
    if (juz) {
      event.preventDefault();
      const group = surahGroups().find(g => g.juz === Number(juz.dataset.meJuz)).surahs.map(s => s.number), list = new Set(work.revision.surahs || []);
      const all = group.every(n => list.has(n)); group.forEach(n => all ? list.delete(n) : list.add(n));
      setSurahs([...list]); return;
    }
    if (t.closest('[data-me-add-range]')) {
      const a = Number(dialog.querySelector('[data-me-from]').value), b = Number(dialog.querySelector('[data-me-to]').value);
      if (!a || !b) { dialog.querySelector('.me-error').textContent = 'اختر سورة البداية وسورة النهاية للنطاق.'; return; }
      const [lo, hi] = [Math.min(a, b), Math.max(a, b)];
      setSurahs([...(work.revision.surahs || []), ...Array.from({ length: hi - lo + 1 }, (_, i) => lo + i)]); return;
    }
    if (t.closest('[data-me-clear]')) { setSurahs([]); }
  });

  function setSurahs(list) {
    const surahs = normalizeSurahs(list);
    work.revision = surahs.length ? revisionFromSurahs(surahs) : { none: false, text: '', surahs: [] };
    const scroll = dialog.querySelector('.me-scroll')?.scrollTop;
    draw();
    const body = dialog.querySelector('.me-scroll'); if (body) body.scrollTop = scroll;
  }

  dialog.addEventListener('change', event => {
    const t = event.target;
    if (!canEdit || busy) return;
    if (t.matches('[data-me-surah]')) {
      const [kind, side] = t.closest('[data-me-point]').dataset.mePoint.split(':');
      setPoint(kind, side, 'surah', t.value);
      const scroll = dialog.querySelector('.me-scroll')?.scrollTop;
      draw();
      const body = dialog.querySelector('.me-scroll'); if (body) body.scrollTop = scroll;
      dialog.querySelector(`[data-me-point="${kind}:${side}"] [data-me-ayah]`)?.focus();
      return;
    }
    if (t.matches('[data-me-reason]')) { work.memorization.continuation = { ...work.memorization.continuation, reason: t.value }; refresh('memorization'); return; }
    if (t.matches('[data-me-pick]')) { const n = Number(t.dataset.mePick), list = new Set(work.revision.surahs || []); t.checked ? list.add(n) : list.delete(n); setSurahs([...list]); return; }
    if (t.matches('[data-me-apply-all]')) { applyAll = t.checked; }
  });

  dialog.addEventListener('input', event => {
    const t = event.target;
    if (!canEdit || busy) return;
    if (t.matches('[data-me-ayah]')) {
      const [kind, side] = t.closest('[data-me-point]').dataset.mePoint.split(':');
      const digits = t.value.replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x06f0)).replace(/\D/g, '');
      if (digits !== t.value) { t.value = digits; }
      setPoint(kind, side, 'ayah', digits);
      refresh(kind); return;
    }
    if (t.matches('[data-me-note]')) { work.note = t.value; dialog.querySelector('[data-me-note-count]').textContent = `${ar(t.value.length)} / ٥٠٠`; refresh(); return; }
    if (t.matches('[data-me-surah-search]')) {
      revisionQuery = t.value; const caret = t.selectionStart;
      const list = dialog.querySelector('.me-juz-list'), tmp = document.createElement('div');
      tmp.innerHTML = surahPickerMarkup(work.revision);
      list.replaceWith(tmp.querySelector('.me-juz-list'));
      t.setSelectionRange(caret, caret);
    }
  });

  dialog.addEventListener('submit', event => { event.preventDefault(); save(null); });

  load(index);
  dialog.showModal();
  dialog.querySelector('.me-seg [aria-checked="true"]')?.focus();
  return { close };
}
