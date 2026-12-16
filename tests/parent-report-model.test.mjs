import test from 'node:test';
import assert from 'node:assert/strict';
import { monthlyRangeText } from '../dist/assets/monthly-model.mjs';
import { buildPeriods, totalOf, shares, latestTrend, adviceFor } from '../dist/assets/parent-report-model.mjs';

const amount = (surah, from, to, endSurah = surah) => {
  const range = { from_surah: surah, from_ayah: from, to_surah: endSurah, to_ayah: to };
  return { none: false, range, text: monthlyRangeText(range) };
};
const none = { none: true, text: '' };

test('always three periods: hidden trailing periods are locked, earlier gaps are empty', () => {
  const periods = buildPeriods([{ memorization: amount(78, 1, 30), revision: none }, null, null]);
  assert.deepEqual(periods.map(p => p.state), ['shown', 'locked', 'locked']);
  const gap = buildPeriods([null, { memorization: amount(78, 1, 10), revision: none }, null]);
  assert.deepEqual(gap.map(p => p.state), ['empty', 'shown', 'locked']);
  assert.equal(gap[0].memorization.label, 'لم يُسجَّل');
});

test('totals and ring shares count only visible periods and add up to 100', () => {
  const periods = buildPeriods([
    { memorization: amount(78, 1, 30), revision: amount(80, 1, 42) },
    { memorization: amount(78, 31, 40), revision: none },
    { memorization: amount(79, 1, 20), revision: amount(81, 1, 29) },
  ]);
  assert.equal(totalOf(periods, 'memorization'), 60);
  assert.equal(totalOf(periods, 'revision'), 71);
  const ring = shares(periods, 'memorization');
  assert.equal(ring.total, 60);
  assert.equal(ring.rows.reduce((sum, row) => sum + row.percent, 0), 100);
  assert.deepEqual(ring.rows.map(row => row.percent), [50, 17, 33]);
  assert.equal(shares(buildPeriods([{ memorization: none, revision: none }]), 'memorization').total, 0);
});

test('each period is compared with the one before it by ayat, not by the weekly average', () => {
  const periods = buildPeriods([
    { memorization: amount(39, 1, 75), revision: none },
    { memorization: amount(38, 43, 88), revision: none },
    { memorization: amount(37, 38, 182), revision: none }, // 145 ayat, more than the second period
  ]);
  assert.equal(periods[1].change.memorization.state, 'down');
  assert.equal(periods[2].change.memorization.state, 'up');
  assert.equal(periods[2].change.memorization.weeklyChange, null);
  const trend = latestTrend(periods);
  assert.equal(trend.state, 'up');
  assert.equal(trend.result.change, 145 - 46);
  assert.equal(adviceFor(periods, 'أحمد').tone, 'up');
});

test('advice follows the trend and names the student', () => {
  const single = adviceFor(buildPeriods([{ memorization: amount(78, 1, 10), revision: amount(80, 1, 5) }, null, null]), 'سالم');
  assert.equal(single.tone, 'single');
  assert.match(single.lead, /سالم/);
  assert.equal(single.tips.length, 3);
  const down = adviceFor(buildPeriods([{ memorization: amount(78, 1, 30), revision: none }, { memorization: amount(78, 31, 35), revision: none }]), 'سالم');
  assert.equal(down.tone, 'down');
  assert.equal(down.tips[0].title, 'المراجعة أساس الحفظ');
});
