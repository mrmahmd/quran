import assert from 'node:assert/strict';
import test from 'node:test';
import { surahJuz, surahListText, revisionFromSurahs, validSurahList, surahAyat, surahGroups } from '../dist/assets/revision-surahs.mjs';
import { startMemorization, reachedProblem, periodTwoMemorizationProblem, reachedSurahOrder, continuationStart, periodTwoFlags } from '../dist/assets/period-two-model.mjs';
import { monthlyProblem, monthlyDraftProblem, monthlyFreeText, monthlyRangeText, emptyMonthly, reportMonths, isPeriodTwo, monthlyLabel } from '../dist/assets/monthly-model.mjs';
import { recordedAyahRanges } from '../dist/assets/quran-juz.mjs';
import { combinePeriodOne, periodOneRows, periodWeekCounts, periodWeeks } from '../dist/assets/period-one-model.mjs';

const amount = (from_surah, from_ayah, to_surah, to_ayah) => {
  const range = { from_surah, from_ayah, to_surah, to_ayah };
  return { none: false, text: monthlyRangeText(range), range };
};
const term = { starts_on: '2026-09-27', ends_on: '2026-12-31', skipped_weeks: ['2026-11-22'] };

test('report months: two months of the first period, then the second period', () => {
  assert.deepEqual(reportMonths(term), ['2026-09-01', '2026-10-01', '2026-11-01']);
  assert.equal(isPeriodTwo(term, '2026-11-01'), true);
  assert.equal(isPeriodTwo(term, '2026-10-01'), false);
  assert.equal(monthlyLabel(term, '2026-11-01'), 'الفترة الثالثة');
});

test('school weeks of each period leave the break week out', () => {
  assert.deepEqual(periodWeekCounts(term), { one: 5, two: 8 });
  const three = periodWeeks(term);
  assert.deepEqual(three, [1, 4, 8]);
  assert.equal(three[2], 8);
});

test('surah list: juz of each surah, ordered unique numbers, readable runs and ayat', () => {
  assert.deepEqual([surahJuz(1), surahJuz(2), surahJuz(36), surahJuz(67), surahJuz(78), surahJuz(114)], [1, 1, 22, 29, 30, 30]);
  assert.equal(surahGroups()[0].juz, 30);
  const value = revisionFromSurahs([114, 78, 79, 80, 67, 67]);
  assert.deepEqual(value.surahs, [67, 78, 79, 80, 114]);
  assert.equal(value.text, 'سور: الملك، النبإ إلى عبس، الناس');
  assert.equal(surahAyat([112, 113, 114]), 4 + 5 + 6);
  assert.equal(validSurahList([1, 2, 2]), false);
  assert.equal(validSurahList([3, 2]), false);
  assert.equal(validSurahList([0]), false);
  assert.equal(validSurahList([1, 114]), true);
});

test('whole-surah revision counts its ayat and is not free text', () => {
  const value = revisionFromSurahs([112, 113, 114]);
  assert.deepEqual(recordedAyahRanges(value).map(([a, b]) => b - a + 1), [4, 5, 6]);
  assert.equal(monthlyFreeText(value), false);
  assert.equal(recordedAyahRanges({ ...value, text: 'نص معدّل' }), null);
});

const continuation = { state: 'auto', direction: 'desc', last: { surah: 110, ayah: 3, month: '2026-10-01' }, start: { surah: 109, ayah: 1 } };

test('second period starts from the ayah after the first period', () => {
  const value = startMemorization(continuation);
  assert.deepEqual(value.range, { from_surah: 109, from_ayah: 1, to_surah: null, to_ayah: null });
  assert.deepEqual(value.continuation, { source: 'auto', direction: 'desc', previous: continuation.last });
  const choose = { state: 'choose', last: { surah: 78, ayah: 40 }, options: [{ surah: 77, ayah: 1, direction: 'desc' }, { surah: 79, ayah: 1, direction: 'asc' }] };
  assert.equal(continuationStart(choose), null);
  assert.deepEqual(startMemorization(choose, 'asc').range.from_surah, 79);
  assert.equal(startMemorization({ state: 'first' }).continuation.source, 'first');
});

test('a reached point behind the start is refused with the exact reason', () => {
  const value = startMemorization(continuation);
  // Stopped at An-Nasr, going towards Al-Fatiha: Al-Ikhlas is behind the start.
  value.range.to_surah = 112; value.range.to_ayah = 4;
  const message = periodTwoMemorizationProblem(value);
  assert.match(message, /سورة النصر آية 3/);
  assert.match(message, /سورة الإخلاص تسبق نقطة البداية/);
  assert.match(message, /اختر سورة الكافرون وما قبلها/);
  value.range.to_surah = 108; value.range.to_ayah = 3;
  assert.equal(periodTwoMemorizationProblem(value), '');
  value.range.to_surah = 109; value.range.to_ayah = 6;
  assert.equal(periodTwoMemorizationProblem(value), '');
});

test('the same surah: an ayah before the start, or the last point again, is refused', () => {
  const mid = { state: 'auto', direction: 'desc', last: { surah: 77, ayah: 30 }, start: { surah: 77, ayah: 31 } };
  const value = startMemorization(mid);
  value.range.to_surah = 77; value.range.to_ayah = 20;
  assert.match(reachedProblem(value.range, value.continuation), /الآية 20 قبل آية البداية 31/);
  value.range.to_ayah = 30;
  assert.match(reachedProblem(value.range, value.continuation), /آخر ما حفظه الطالب في الفترات السابقة/);
  value.range.to_ayah = 31;
  assert.equal(reachedProblem(value.range, value.continuation), '');
});

test('ascending students and unknown direction', () => {
  const asc = startMemorization({ state: 'auto', direction: 'asc', last: { surah: 2, ayah: 176 }, start: { surah: 2, ayah: 177 } });
  asc.range.to_surah = 1; asc.range.to_ayah = 7;
  assert.match(periodTwoMemorizationProblem(asc), /سورة الفاتحة تسبق نقطة البداية/);
  asc.range.to_surah = 3; asc.range.to_ayah = 20;
  assert.equal(periodTwoMemorizationProblem(asc), '');
  const free = startMemorization({ state: 'auto', direction: null, last: { surah: 51, ayah: 32 }, start: { surah: 51, ayah: 33 } });
  free.range.to_surah = 50; free.range.to_ayah = 10;
  assert.equal(periodTwoMemorizationProblem(free), '');
});

test('reached list: allowed surahs in the student direction, the rest shown as behind the start', () => {
  const order = reachedSurahOrder({ from_surah: 109 }, 'desc');
  assert.deepEqual(order.allowed.slice(0, 3), [109, 108, 107]);
  assert.deepEqual(order.before, [110, 111, 112, 113, 114]);
  assert.deepEqual(reachedSurahOrder({ from_surah: 113 }, 'asc'), { allowed: [113, 114], before: [112, 111, 110, 109, 108, 107, 106, 105, 104, 103, 102, 101, 100, 99, 98, 97, 96, 95, 94, 93, 92, 91, 90, 89, 88, 87, 86, 85, 84, 83, 82, 81, 80, 79, 78, 77, 76, 75, 74, 73, 72, 71, 70, 69, 68, 67, 66, 65, 64, 63, 62, 61, 60, 59, 58, 57, 56, 55, 54, 53, 52, 51, 50, 49, 48, 47, 46, 45, 44, 43, 42, 41, 40, 39, 38, 37, 36, 35, 34, 33, 32, 31, 30, 29, 28, 27, 26, 25, 24, 23, 22, 21, 20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1] });
});

test('a changed start needs a reason and is shown to the school', () => {
  const value = { ...amount(50, 1, 50, 20), continuation: { source: 'manual', direction: null } };
  assert.match(periodTwoMemorizationProblem(value), /سبب/);
  value.continuation.reason = 'relearn';
  assert.equal(periodTwoMemorizationProblem(value), '');
  assert.deepEqual(periodTwoFlags({ memorization: value }), ['بداية الحفظ غُيّرت: إعادة حفظ مقطع سابق']);
  const auto = { ...amount(50, 1, 50, 20), continuation: { source: 'auto', direction: 'desc' } };
  assert.equal(periodTwoMemorizationProblem({ ...auto, continuation: undefined }), 'حدّد بداية الحفظ من آخر نقطة مسجّلة للطالب.');
});

test('second-period completeness: surah revision and continued memorization', () => {
  const memorization = startMemorization(continuation);
  Object.assign(memorization.range, { to_surah: 105, to_ayah: 5 });
  memorization.text = monthlyRangeText(memorization.range);
  const row = { ...emptyMonthly('s'), memorization, revision: revisionFromSurahs([110, 111, 112, 113, 114]) };
  assert.equal(monthlyProblem(row, { periodTwo: true }), '');
  // A revision written with start and end ayat (saved before the rule) needs choosing surahs.
  assert.equal(monthlyProblem({ ...row, revision: amount(114, 1, 110, 3) }, { periodTwo: true }), 'المراجعة');
  assert.equal(monthlyProblem({ ...row, revision: amount(114, 1, 110, 3) }), '');
  // Memorization without the continuation (saved before the rule) needs entering again.
  assert.equal(monthlyProblem({ ...row, memorization: amount(109, 1, 105, 5) }, { periodTwo: true }), 'الحفظ');
  assert.equal(monthlyProblem({ ...row, revision: { none: true, text: '' } }, { periodTwo: true }), '');
  assert.equal(monthlyProblem({ ...row, revision: { none: false, text: '', surahs: [] } }, { periodTwo: true }), 'المراجعة');
  assert.equal(monthlyDraftProblem({ ...row, revision: { none: false, text: '', surahs: [] } }), '');
  assert.equal(monthlyDraftProblem({ ...row, revision: { none: false, text: 'x', surahs: [3, 2] } }), 'المراجعة');
  assert.equal(monthlyProblem({ ...row, memorization: revisionFromSurahs([1]) }), 'الحفظ');
});

test('first period: from the start of the first month to the end of the second, ayat counted once', () => {
  const joined = combinePeriodOne(amount(114, 1, 110, 3), amount(109, 1, 105, 5));
  assert.equal(joined.label, 'من سورة الناس آية 1 إلى سورة الفيل آية 5');
  assert.equal(joined.continuity, 'continuous');
  assert.equal(joined.needsReview, false);
  assert.equal(joined.count, (6 + 5 + 4 + 5 + 3) + (6 + 3 + 7 + 4 + 5));
  // The second month written again from the beginning: counted once, flagged for review.
  const repeated = combinePeriodOne(amount(114, 1, 78, 40), amount(114, 1, 77, 50));
  assert.equal(repeated.count, combinePeriodOne(null, amount(114, 1, 77, 50)).count);
  assert.equal(repeated.continuity, 'overlap');
  assert.equal(repeated.needsReview, true);
  // Ayat skipped between the months.
  assert.equal(combinePeriodOne(amount(36, 1, 36, 70), amount(35, 1, 35, 38)).continuity, 'gap');
  // Same surah, next ayah; and the same last ayah written again.
  assert.equal(combinePeriodOne(amount(2, 1, 2, 100), amount(2, 101, 2, 150)).continuity, 'continuous');
  assert.equal(combinePeriodOne(amount(2, 1, 2, 100), amount(2, 100, 2, 150)).continuity, 'continuous');
  // A finished surah with no direction: the next surah either way is continuous.
  assert.equal(combinePeriodOne(amount(67, 1, 67, 30), amount(68, 1, 68, 52)).continuity, 'continuous');
});

test('first period: one month, absence and none', () => {
  const only = combinePeriodOne({ none: true, text: '', absent: true }, amount(1, 1, 1, 7));
  assert.equal(only.single, true);
  assert.equal(only.count, 7);
  assert.equal(combinePeriodOne({ none: true, text: '', absent: true }, { none: true, text: '', absent: true }).state, 'absent');
  assert.equal(combinePeriodOne({ none: true, text: '' }, { none: true, text: '', absent: true }).state, 'none');
  assert.equal(combinePeriodOne(undefined, undefined).state, 'missing');
  const legacy = combinePeriodOne({ none: false, text: 'جزء عم' }, amount(1, 1, 1, 7));
  assert.equal(legacy.count, null);
  assert.equal(legacy.label, 'جزء عم ثم من سورة الفاتحة آية 1 إلى سورة الفاتحة آية 7');
  const rows = periodOneRows([{ student_id: 'a', memorization: amount(1, 1, 1, 7), revision: { none: true, text: '' }, note: 'x' }], [{ student_id: 'b', memorization: amount(2, 1, 2, 5), revision: { none: true, text: '' }, note: '' }]);
  assert.deepEqual([...rows.keys()], ['a', 'b']);
  assert.equal(rows.get('a').memorization.count, 7);
  assert.equal(rows.get('a').revision.state, 'none');
});

test('relearning a previous part: only the ayat past the last point count as new memorization', () => {
  const count = ranges => ranges.reduce((n, [a, b]) => n + b - a + 1, 0);
  const amount = (from_surah, from_ayah, to_surah, to_ayah, continuation) => {
    const range = { from_surah, from_ayah, to_surah, to_ayah };
    return { none: false, text: monthlyRangeText(range), range, continuation };
  };
  const relearn = (surah, ayah, direction = 'desc') => ({ source: 'manual', reason: 'relearn', direction, previous: { surah, ayah, month: '2026-10-01' } });
  // Last point: end of البلد. Again from البلد 9, new: الفجر, الغاشية, الأعلى 1–11.
  assert.equal(count(recordedAyahRanges(amount(90, 9, 87, 11))), 79);
  assert.equal(count(recordedAyahRanges(amount(90, 9, 87, 11, relearn(90, 20)))), 67);
  // Last point in the middle of a surah (desc): the rest of that surah is new.
  assert.equal(count(recordedAyahRanges(amount(90, 1, 89, 5, relearn(90, 10)))), 15);
  // Nothing past the last point: no new ayat.
  assert.equal(count(recordedAyahRanges(amount(90, 1, 90, 20, relearn(90, 20)))), 0);
  // From the start of the mushaf to its end (asc).
  assert.equal(count(recordedAyahRanges(amount(2, 1, 2, 30, relearn(2, 20, 'asc')))), 10);
  // Other reasons for a changed start are counted as before.
  assert.equal(count(recordedAyahRanges(amount(90, 9, 87, 11, { ...relearn(90, 20), reason: 'moved' }))), 79);
  const flags = periodTwoFlags({ memorization: amount(90, 9, 87, 11, relearn(90, 20)) }, { ayatCount: 67 });
  assert.equal(flags[0], 'بداية الحفظ غُيّرت: إعادة حفظ مقطع سابق (يُحسب الجديد فقط: ٦٧ آية)');
});
