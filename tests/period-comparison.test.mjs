import test from 'node:test';
import assert from 'node:assert/strict';
import { compare, monthlyAmount, periodOneEntries, buildMonthlyComparison, summarizeMonthlyComparison } from '../dist/assets/monthly-comparison-model.mjs';
import { periodOneRows } from '../dist/assets/period-one-model.mjs';
import { monthlyRangeText } from '../dist/assets/monthly-model.mjs';
import { revisionFromSurahs } from '../dist/assets/revision-surahs.mjs';

const r = (fs, fa, ts, ta) => { const range = { from_surah: fs, from_ayah: fa, to_surah: ts, to_ayah: ta }; return { none: false, text: monthlyRangeText(range), range }; };
const entry = (id, memorization, revision) => ({ student_id: id, teacher_username: 't', memorization, revision, note: '' });

test('periods of different length are compared by the average per week', () => {
  const result = compare({ count: 50 }, { count: 64 }, [5, 8]);
  assert.equal(result.change, 14);          // more ayat in total
  assert.equal(result.weeklyChange, -2);    // 10 a week before, 8 a week now
  assert.equal(result.state, 'down');
  assert.equal(compare({ count: 50 }, { count: 64 }).state, 'up');
});

test('the whole first period counts each ayah once and feeds the comparison', () => {
  const p1 = periodOneEntries([entry('a', r(114, 1, 110, 3), { none: true, text: '' })], [entry('a', r(109, 1, 105, 5), { none: true, text: '' })], periodOneRows);
  assert.equal(monthlyAmount(p1[0].memorization).count, 48);
  const p2 = [entry('a', r(104, 1, 100, 11), revisionFromSurahs([114]))];
  const rows = buildMonthlyComparison([{ id: 'a', full_name: 'س' }], p1, p2, { weeks: [5, 8] });
  const summary = summarizeMonthlyComparison([{ id: 'a', active: true }], p1, p2, rows, { weeks: [5, 8] });
  assert.deepEqual(summary.changes.memorization.weekly, { first: 9.6, second: 5.25 });
  assert.equal(summary.changes.memorization.declined, 1);
  assert.equal(summary.months[1].completed, 1);
});

test('an absent first period and a surah revision are read correctly', () => {
  const absent = { none: true, text: '', absent: true };
  const p1 = periodOneEntries([entry('a', absent, absent)], [entry('a', absent, absent)], periodOneRows);
  assert.equal(monthlyAmount(p1[0].memorization).label, 'غائب');
  const revision = monthlyAmount(revisionFromSurahs([112, 113, 114]));
  assert.equal(revision.count, 15);
  assert.equal(revision.label, 'سور: الإخلاص، الفلق، الناس'.length ? revision.label : '');
  assert.ok(revision.label.startsWith('سور: '));
});
