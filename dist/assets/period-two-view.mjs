// Second-period entry (markup only). The dashboard wires the data-p2-* controls.
import { SURAHS } from './quran-surahs.mjs';
import { surahGroups, surahAyat, surahListText, isSurahRevision } from './revision-surahs.mjs?v=periods3c';
import { START_REASONS, DIRECTION_LABELS, pointText, reachedSurahOrder, periodTwoMemorizationProblem } from './period-two-model.mjs?v=periods3c';
import { recordedAyahRanges } from './quran-juz.mjs?v=periods3c';
import { monthlyRangeText, validMonthlyRange } from './monthly-model.mjs?v=periods3c';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ar = value => new Intl.NumberFormat('ar-EG', { useGrouping: false }).format(value);
const surahName = n => SURAHS[n - 1]?.name || '';
const monthWord = month => month ? (month.slice(5, 7) === '09' ? 'الفترة الأولى' : month.slice(5, 7) === '10' ? 'الفترة الثانية' : '') : '';

const isUntouched = value => value?.none === false && !value.text && !value.continuation && !isSurahRevision(value) &&
  !Object.values(value.range || {}).some(v => v !== null && v !== undefined && v !== '');
export const needsStart = value => isUntouched(value);
export const legacyMemorization = value => value?.none === false && value.absent !== true && !value.continuation && !isUntouched(value);
export const legacyRevision = value => value?.none === false && value.absent !== true && !isSurahRevision(value) && !isUntouched(value);

export function memorizationCount(value) {
  const intervals = recordedAyahRanges(value);
  return intervals ? intervals.reduce((sum, [a, b]) => sum + b - a + 1, 0) : null;
}

function surahOptions(numbers, selected) {
  return numbers.map(n => `<option value="${n}" ${selected === n ? 'selected' : ''}>${ar(n)}. ${esc(surahName(n))}</option>`).join('');
}

function pointFields(prefix, range, side, { surahs = SURAHS.map(s => s.number), before = [], label }) {
  const surah = range?.[`${side}_surah`] ?? null, ayah = range?.[`${side}_ayah`] ?? null;
  const max = SURAHS[surah - 1]?.verses || 286;
  return `<div class="p2-point"><b>${label}</b><label>السورة<select data-${prefix}="surah" aria-label="سورة ${label}"><option value="">اختر السورة…</option>${surahOptions(surahs, surah)}${before.length ? `<optgroup label="قبل نقطة بداية الطالب — لا يمكن اختيارها">${before.map(n => `<option value="${n}" disabled ${surah === n ? 'selected' : ''}>${ar(n)}. ${esc(surahName(n))}</option>`).join('')}</optgroup>` : ''}</select></label>
    <label>الآية<input type="number" inputmode="numeric" min="1" max="${max}" value="${ayah ?? ''}" data-${prefix}="ayah" aria-label="آية ${label}" placeholder="١–${ar(max)}"></label></div>`;
}

// The memorization block of one student in the second period.
export function memorizationBlock({ value, continuation, readonly }) {
  if (value.none) return '<p class="zero-report">لم يحفظ جديدًا في الفترة الثالثة.</p>';
  if (legacyMemorization(value)) {
    return `<div class="p2-legacy"><strong>حفظ مسجّل قبل نظام الفترة الثالثة</strong><p>${esc(value.text)}</p>
      <p>أعد إدخاله: تبدأ المنصة من آخر نقطة مسجّلة للطالب، واكتب أنت ما وصل إليه.</p>
      ${readonly ? '' : '<button type="button" class="monthly-copy-button" data-p2-restart>↻ البدء من آخر نقطة مسجّلة</button>'}</div>`;
  }
  const c = value.continuation || {};
  const previous = c.previous || continuation?.last;
  const lastLine = previous ? `<p class="p2-last">آخر حفظ مسجّل: <strong>${esc(pointText(previous))}</strong>${monthWord(previous.month) ? ` <small>(${monthWord(previous.month)})</small>` : ''}</p>` : '';
  // Direction unknown (a single surah finished): the teacher picks the next surah.
  if (!c.source && continuation?.state === 'choose') {
    return `${lastLine}<div class="p2-choose"><p>أتم الطالب سورة ${esc(surahName(continuation.last.surah))}. من أين يبدأ حفظه الآن؟</p>
      ${continuation.options.map(o => `<button type="button" class="p2-choice" data-p2-choose="${o.direction}" ${readonly ? 'disabled' : ''}><strong>سورة ${esc(surahName(o.surah))}</strong><small>${DIRECTION_LABELS[o.direction]}</small></button>`).join('')}</div>`;
  }
  const r = value.range || {};
  let startMarkup;
  if (c.source === 'auto') {
    startMarkup = `<div class="p2-start locked"><span>يبدأ من</span><strong>${esc(pointText({ surah: r.from_surah, ayah: r.from_ayah }))}</strong><i aria-hidden="true">🔒</i>
      ${c.direction ? `<small>${DIRECTION_LABELS[c.direction]}</small>` : ''}
      ${readonly ? '' : '<button type="button" class="p2-link" data-p2-change-start>البداية مختلفة؟</button>'}</div>`;
  } else if (c.source === 'manual') {
    startMarkup = `<div class="p2-start manual"><div class="p2-manual-head"><strong>بداية مختلفة</strong>${readonly || !continuation || !['auto', 'choose'].includes(continuation.state) ? '' : '<button type="button" class="p2-link" data-p2-auto-start>↺ الرجوع للبداية التلقائية</button>'}</div>
      ${pointFields('p2-from', r, 'from', { label: 'يبدأ من' })}
      <label class="p2-reason">سبب تغيير البداية<select data-p2-reason><option value="">اختر السبب…</option>${Object.entries(START_REASONS).map(([k, t]) => `<option value="${k}" ${c.reason === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <small>يظهر هذا التغيير للإدارة للمراجعة.</small></div>`;
  } else {
    startMarkup = `<div class="p2-start manual"><p class="p2-note">${continuation?.state === 'complete' ? 'وصل الطالب إلى نهاية المصحف في اتجاه حفظه.' : 'لا يوجد حفظ مسجّل للطالب في الفترات السابقة.'} اكتب بداية حفظه مرة واحدة.</p>
      ${pointFields('p2-from', r, 'from', { label: 'يبدأ من' })}</div>`;
  }
  const direction = c.source === 'auto' ? c.direction : null;
  const order = reachedSurahOrder(r, direction);
  const reached = `<div class="p2-reached">${pointFields('p2-to', r, 'to', { surahs: order.allowed, before: order.before, label: 'وصل إلى' })}</div>`;
  return `${lastLine}${startMarkup}${reached}<div aria-live="polite" class="p2-status-wrap">${memorizationStatusMarkup(value)}</div>`;
}

export function memorizationStatusMarkup(value) {
  const r = value?.range || {};
  const problem = periodTwoMemorizationProblem(value);
  if (!r.to_surah && !r.to_ayah && !problem.includes('سبب') && value?.continuation?.source === 'auto') return '<p class="p2-status">اختر السورة والآية التي وصل إليها الطالب.</p>';
  if (problem) return `<p class="p2-status p2-error" role="alert">✗ ${esc(problem)}</p>`;
  const count = validMonthlyRange(r) ? memorizationCount(value) : null;
  const relearn = value?.continuation?.source === 'manual' && value.continuation.reason === 'relearn' && value.continuation.previous;
  const amount = count === null ? '' : relearn
    ? `<br><b>آيات الحفظ الجديد: ${ar(count)}</b><br><small>إعادة الحفظ حتى ${esc(pointText(value.continuation.previous))} لا تُحسب حفظًا جديدًا.</small>`
    : `<br><b>عدد الآيات: ${ar(count)}</b>`;
  return `<p class="p2-status p2-ok">✓ ${esc(monthlyRangeText(r))}${amount}</p>`;
}

// The revision block: chosen surahs as chips, and the picker button.
export function revisionBlock({ value, readonly }) {
  if (value.none) return '<p class="zero-report">لا توجد مراجعة خلال الفترة الثالثة.</p>';
  if (legacyRevision(value)) {
    return `<div class="p2-legacy"><strong>مراجعة مسجّلة بالآيات قبل نظام الفترة الثالثة</strong><p>${esc(value.text)}</p>
      ${readonly ? '' : '<button type="button" class="monthly-copy-button" data-p2-pick-revision>اختيار سور المراجعة</button>'}</div>`;
  }
  const list = value.surahs || [];
  if (!list.length) return `<div class="p2-revision-empty"><p>لم تُختر سور المراجعة بعد.</p>${readonly ? '' : '<button type="button" class="teal-button p2-pick" data-p2-pick-revision>＋ اختيار سور المراجعة</button>'}</div>`;
  return `<div class="p2-chips">${list.map(n => `<span class="p2-chip">${esc(surahName(n))}</span>`).join('')}</div>
    <p class="p2-status p2-ok">✓ عدد السور: ${ar(list.length)}<br><b>عدد الآيات: ${ar(surahAyat(list))}</b></p>
    ${readonly ? '' : '<div class="p2-revision-actions"><button type="button" class="monthly-copy-button" data-p2-pick-revision>✎ تعديل السور</button><button type="button" class="monthly-copy-button" data-p2-apply-all>⇄ تطبيق هذه السور على كل الطلاب</button></div>'}`;
}

// The picker dialog: surahs by juz, search, whole-juz toggles, live count.
export function surahPickerMarkup({ title, subtitle = '', selected = [], ring = false, targets = 0 }) {
  const chosen = new Set(selected);
  const groups = surahGroups().map(({ juz, surahs }) => `<fieldset class="p2-juz" data-p2-juz="${juz}"><legend><span>الجزء ${ar(juz)}</span><button type="button" class="p2-link" data-p2-juz-all="${juz}">اختر الجزء كله</button></legend>
    <div class="p2-juz-surahs">${surahs.map(s => `<label class="p2-surah" data-name="${esc(s.name)}"><input type="checkbox" value="${s.number}" ${chosen.has(s.number) ? 'checked' : ''}><span>${esc(s.name)}</span><small>${ar(s.verses)}</small></label>`).join('')}</div></fieldset>`).join('');
  return `<form novalidate class="p2-picker"><header><span>↻ سور المراجعة</span><h2>${esc(title)}</h2>${subtitle ? `<p>${esc(subtitle)}</p>` : ''}</header>
    <div class="p2-picker-tools"><label class="p2-search"><span class="sr-only">بحث عن سورة</span><input type="search" placeholder="ابحث باسم السورة…" data-p2-search></label>
      <label class="p2-range-quick">من<select data-p2-quick="from"><option value="">سورة…</option>${surahOptions(SURAHS.map(s => s.number), null)}</select></label>
      <label class="p2-range-quick">إلى<select data-p2-quick="to"><option value="">سورة…</option>${surahOptions(SURAHS.map(s => s.number), null)}</select></label>
      <button type="button" class="light-button" data-p2-quick-apply>تحديد ما بينهما</button>
      <button type="button" class="light-button" data-p2-clear>مسح الاختيار</button></div>
    <div class="p2-picker-body">${groups}</div>
    ${ring ? '' : `<label class="p2-overwrite"><input type="checkbox" data-p2-apply-all-check> تطبيق هذه السور أيضًا على كل طلاب الحلقة الحاضرين${targets ? ` (${ar(targets)})` : ''}</label>`}
    <p class="bulk-error" role="alert"></p>
    <footer><span class="p2-picker-count" aria-live="polite"></span><button type="button" class="light-button" data-p2-cancel>إلغاء</button><button type="submit" class="teal-button">${ring ? `تطبيق على طلاب الحلقة${targets ? ` (${ar(targets)})` : ''}` : 'تطبيق'}</button></footer></form>`;
}

export function pickerCountText(list) {
  return list.length ? `عدد السور ${ar(list.length)}، وعدد الآيات ${ar(surahAyat(list))}
${surahListText(list)}` : 'لم تُختر سور بعد';
}

// A short hint at the top of the second-period page.
export function periodTwoHint() {
  return `<p class="p2-step-two">لكل طالب: اكتب ما وصل إليه في الحفظ (البداية تضعها المنصة من آخر نقطة مسجّلة)، ثم اختر سور مراجعته. إذا كانت السور واحدة للجميع فاختر سور أول طالب واضغط «تطبيق هذه السور على كل الطلاب».</p>`;
}
