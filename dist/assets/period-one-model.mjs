// The first period read as one report: where each student started in the first month and where he
// reached in the second. Nothing is saved: the two monthly reports stay exactly as they are.
import { recordedAyahRanges } from './quran-juz.mjs?v=periods3c';
import { SURAHS, validMonthlyRange } from './monthly-model.mjs?v=periods3c';
import { termWeeks } from './evaluation-model.mjs?v=breaks1';

const amountState = value => value?.absent === true ? 'absent' : value?.none === true ? 'none'
  : typeof value?.text === 'string' && value.text.trim() ? 'recorded' : 'missing';
const surahName = n => SURAHS[n - 1]?.name || '';
const point = (surah, ayah) => ({ surah, ayah });
const same = (a, b) => !!a && !!b && a.surah === b.surah && a.ayah === b.ayah;
const direction = r => r.from_surah > r.to_surah ? 'desc' : r.from_surah < r.to_surah ? 'asc' : null;

export function mergeIntervals(intervals) {
  const merged = [];
  for (const [start, end] of intervals.slice().sort((a, b) => a[0] - b[0])) {
    const last = merged.at(-1);
    if (last && start <= last[1] + 1) last[1] = Math.max(last[1], end); else merged.push([start, end]);
  }
  return merged;
}
const countOf = intervals => mergeIntervals(intervals).reduce((sum, [a, b]) => sum + b - a + 1, 0);

function ayahAfter(p, dir) {
  if (p.ayah < SURAHS[p.surah - 1].verses) return [point(p.surah, p.ayah + 1)];
  if (dir === 'asc') return p.surah < 114 ? [point(p.surah + 1, 1)] : [];
  if (dir === 'desc') return p.surah > 1 ? [point(p.surah - 1, 1)] : [];
  return [point(p.surah - 1, 1), point(p.surah + 1, 1)].filter(q => q.surah >= 1 && q.surah <= 114);
}

// continuous · overlap (the second month starts inside the first) · gap (ayat skipped or a jump)
// · direction (the two months go opposite ways). Only memorization is checked.
function continuity(firstRange, secondRange, firstIntervals) {
  const a = direction(firstRange), b = direction(secondRange);
  const end = point(firstRange.to_surah, firstRange.to_ayah), start = point(secondRange.from_surah, secondRange.from_ayah);
  if (same(end, start) || ayahAfter(end, a || b).some(q => same(q, start))) return 'continuous';
  if (a && b && a !== b) return 'direction';
  let index = 0;
  for (const s of SURAHS) { if (s.number === start.surah) break; index += s.verses; }
  index += start.ayah;
  return firstIntervals?.some(([x, y]) => index >= x && index <= y) ? 'overlap' : 'gap';
}

export const CONTINUITY_LABELS = {
  overlap: 'الشهر الثاني يبدأ من آيات مسجلة في الشهر الأول',
  gap: 'بين الشهرين آيات غير مسجلة أو انتقال إلى موضع آخر',
  direction: 'اتجاه الحفظ مختلف بين الشهرين',
};

// One amount (memorization or revision) of the whole first period.
export function combinePeriodOne(first, second, kind = 'memorization') {
  const states = [amountState(first), amountState(second)];
  const recorded = [first, second].filter((_, i) => states[i] === 'recorded');
  const months = [first ?? null, second ?? null];
  if (!recorded.length) {
    const state = states.every(s => s === 'absent') ? 'absent' : states.includes('none') ? 'none' : states.includes('absent') ? 'absent' : 'missing';
    return { combined: true, state, count: state === 'none' ? 0 : null, label: '', months, continuity: null, needsReview: false };
  }
  const intervals = recorded.map(recordedAyahRanges);
  const count = intervals.every(Boolean) ? countOf(intervals.flat()) : null;
  const ranges = recorded.map(v => validMonthlyRange(v.range) ? v.range : null);
  const startRange = ranges[0], endRange = ranges.at(-1);
  let label;
  if (startRange && endRange) {
    label = `من سورة ${surahName(startRange.from_surah)} آية ${startRange.from_ayah} إلى سورة ${surahName(endRange.to_surah)} آية ${endRange.to_ayah}`;
  } else label = recorded.map(v => v.text.trim()).join(' ثم ');
  const both = recorded.length === 2 && ranges.every(Boolean);
  const flow = kind === 'memorization' && both ? continuity(ranges[0], ranges[1], intervals[0]) : null;
  return {
    combined: true, state: 'recorded', count, label, months,
    start: startRange ? point(startRange.from_surah, startRange.from_ayah) : null,
    end: endRange ? point(endRange.to_surah, endRange.to_ayah) : null,
    continuity: flow, needsReview: !!flow && flow !== 'continuous',
    single: recorded.length === 1,
  };
}

// student id -> {memorization, revision} of the first period, from the two months' saved entries.
export function periodOneRows(firstEntries, secondEntries) {
  const first = new Map(firstEntries.map(e => [e.student_id, e]));
  const second = new Map(secondEntries.map(e => [e.student_id, e]));
  const ids = [...new Set([...first.keys(), ...second.keys()])];
  return new Map(ids.map(id => [id, {
    student_id: id,
    memorization: combinePeriodOne(first.get(id)?.memorization, second.get(id)?.memorization, 'memorization'),
    revision: combinePeriodOne(first.get(id)?.revision, second.get(id)?.revision, 'revision'),
    notes: [first.get(id)?.note, second.get(id)?.note].map(n => (n || '').trim()),
  }]));
}

// School weeks in each period (break weeks left out): a week belongs to the month it starts in.
export function periodWeekCounts(term) {
  const months = [];
  const date = new Date(`${term.starts_on.slice(0, 7)}-01T00:00:00Z`);
  for (let i = 0; i < 4; i++) { months.push(date.toISOString().slice(0, 10)); date.setUTCMonth(date.getUTCMonth() + 1); }
  const weeks = termWeeks(term);
  return {
    one: weeks.filter(w => w < months[2]).length,
    two: weeks.filter(w => w >= months[2]).length, // the second period runs to the end of the term
  };
}

// School weeks in each of the three periods: the first month, the second month, then the rest of the term.
export function periodWeeks(term) {
  const months = [];
  const date = new Date(`${term.starts_on.slice(0, 7)}-01T00:00:00Z`);
  for (let i = 0; i < 3; i++) { months.push(date.toISOString().slice(0, 10)); date.setUTCMonth(date.getUTCMonth() + 1); }
  const weeks = termWeeks(term);
  return [weeks.filter(w => w < months[1]).length, weeks.filter(w => w >= months[1] && w < months[2]).length, weeks.filter(w => w >= months[2]).length];
}
