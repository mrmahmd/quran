// Second-period memorization continues from the student's last point in the first period.
// The start comes from public.memorization_continuations (report-periods.sql); the teacher writes
// where the student reached. The database checks the same rules (guard_period_two_entry).
import { SURAHS } from './quran-surahs.mjs';

export const START_REASONS = {
  relearn: 'إعادة حفظ مقطع سابق',
  moved: 'انتقل إلى موضع آخر في المصحف',
  correction: 'خطأ في تقرير فترة سابقة',
};
export const DIRECTION_LABELS = { desc: 'من آخر المصحف إلى أوله', asc: 'من أول المصحف إلى آخره' };

const surahName = n => SURAHS[n - 1]?.name || '';
export const pointText = point => point ? `سورة ${surahName(point.surah)} آية ${point.ayah}` : '';

export function validPoint(point) {
  const surah = SURAHS[point?.surah - 1];
  return !!surah && Number.isInteger(point.ayah) && point.ayah >= 1 && point.ayah <= surah.verses;
}

function pointProblem(surah, ayah, side) {
  const s = SURAHS[surah - 1];
  if (!s) return side === 'from' ? 'اختر سورة بداية الحفظ.' : 'اختر السورة التي وصل إليها الطالب.';
  if (ayah === null || ayah === undefined || ayah === '') return side === 'from' ? `اكتب آية البداية في سورة ${s.name}.` : `اكتب رقم الآية التي وصل إليها في سورة ${s.name}.`;
  if (!Number.isInteger(ayah) || ayah < 1 || ayah > s.verses) return `سورة ${s.name} عدد آياتها ${s.verses}؛ اكتب رقم آية من 1 إلى ${s.verses}.`;
  return '';
}

// The automatic start, or the option chosen when the direction is unknown.
export function continuationStart(continuation, direction) {
  if (continuation?.state === 'auto') return { start: continuation.start, direction: continuation.direction ?? null };
  if (continuation?.state === 'choose') {
    const option = continuation.options?.find(row => row.direction === direction);
    return option ? { start: { surah: option.surah, ayah: option.ayah }, direction: option.direction } : null;
  }
  return null;
}

// A new second-period memorization amount, started from the continuation.
export function startMemorization(continuation, direction) {
  const chosen = continuationStart(continuation, direction);
  const previous = continuation?.last || null;
  if (!chosen) {
    return { none: false, text: '', range: { from_surah: null, from_ayah: null, to_surah: null, to_ayah: null },
      continuation: { source: 'first', direction: null, previous } };
  }
  return { none: false, text: '', range: { from_surah: chosen.start.surah, from_ayah: chosen.start.ayah, to_surah: null, to_ayah: null },
    continuation: { source: 'auto', direction: chosen.direction, previous } };
}

// Is (to) at or after (from) in the student's direction? Within a surah the ayat are read forward.
export function reachedInDirection(range, direction) {
  const { from_surah: fs, from_ayah: fa, to_surah: ts, to_ayah: ta } = range || {};
  if (![fs, fa, ts, ta].every(Number.isInteger)) return true;
  if (ts === fs) return ta >= fa;
  if (direction === 'asc') return ts > fs;
  if (direction === 'desc') return ts < fs;
  return true;
}

// Empty string when the second-period memorization is acceptable; otherwise the problem in Arabic.
export function periodTwoMemorizationProblem(value) {
  if (!value || value.absent === true || value.none === true) return '';
  const c = value.continuation;
  if (!c || !['auto', 'first', 'manual'].includes(c.source)) return 'حدّد بداية الحفظ من آخر نقطة مسجّلة للطالب.';
  if (c.source === 'manual' && !START_REASONS[c.reason]) return 'اختر سبب تغيير بداية الحفظ.';
  const r = value.range || {};
  const start = pointProblem(r.from_surah, r.from_ayah, 'from');
  if (start) return start;
  const reached = pointProblem(r.to_surah, r.to_ayah, 'to');
  if (reached) return reached;
  return reachedProblem(r, c);
}

// The exact reason a "reached" point cannot be accepted, in the teacher's words.
export function reachedProblem(range, continuation) {
  const { from_surah: fs, from_ayah: fa, to_surah: ts, to_ayah: ta } = range || {};
  if (![fs, fa, ts, ta].every(Number.isInteger)) return '';
  const previous = continuation?.previous;
  if (ts === fs && ta < fa) {
    if (previous && previous.surah === ts && previous.ayah === ta) {
      return `${pointText({ surah: ts, ayah: ta })} هي آخر ما حفظه الطالب في الفترات السابقة. إذا لم يحفظ جديدًا فاختر «لم يحفظ جديدًا».`;
    }
    return `في سورة ${surahName(ts)}: الآية ${ta} قبل آية البداية ${fa}. اكتب آية من ${fa} إلى ${SURAHS[ts - 1].verses}.`;
  }
  const direction = continuation?.source === 'auto' ? continuation.direction : null;
  if (!reachedInDirection(range, direction)) {
    const after = direction === 'desc' ? 'وما قبلها في ترتيب المصحف' : 'وما بعدها في ترتيب المصحف';
    const since = previous ? `الطالب وصل سابقًا إلى ${pointText(previous)}، ويحفظ ${DIRECTION_LABELS[direction]}؛ فالحفظ الجديد يبدأ من ${pointText({ surah: fs, ayah: fa })}.`
      : `الحفظ الجديد يبدأ من ${pointText({ surah: fs, ayah: fa })} ويسير ${DIRECTION_LABELS[direction]}.`;
    return `${since} سورة ${surahName(ts)} تسبق نقطة البداية، فلا يمكن أن تكون ما وصل إليه. اختر سورة ${surahName(fs)} ${after}.`;
  }
  return '';
}

// The surahs listed first in "وصل إلى": from the start onwards in the student's direction.
// allowed: in the student's direction; before: the surahs behind the start (shown, not selectable).
export function reachedSurahOrder(range, direction) {
  const from = range?.from_surah;
  const all = SURAHS.map(s => s.number);
  if (!Number.isInteger(from)) return { allowed: all, before: [] };
  if (direction === 'desc') return { allowed: [from, ...all.filter(n => n < from).reverse()], before: all.filter(n => n > from) };
  if (direction === 'asc') return { allowed: [from, ...all.filter(n => n > from)], before: all.filter(n => n < from).reverse() };
  return { allowed: [from, ...all.filter(n => n !== from)], before: [] };
}

// What the administration should look at again: a changed start, or an unusually large amount.
export function periodTwoFlags(row, { ayatCount } = {}) {
  const flags = [];
  const c = row?.memorization?.continuation;
  if (row?.memorization?.none === false && c?.source === 'manual') {
    const fresh = c.reason === 'relearn' && c.previous && Number.isFinite(ayatCount) ? ` (يُحسب الجديد فقط: ${new Intl.NumberFormat('ar-EG').format(ayatCount)} آية)` : '';
    flags.push(`بداية الحفظ غُيّرت: ${START_REASONS[c.reason] || 'بدون سبب'}${fresh}`);
  }
  if (Number.isFinite(ayatCount) && ayatCount > 1000) flags.push('مقدار حفظ كبير جدًا — تأكد أنه ليس مراجعة');
  return flags;
}
