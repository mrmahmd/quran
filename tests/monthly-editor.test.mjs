import test from 'node:test';
import assert from 'node:assert/strict';
import { monthlyRangeText } from '../dist/assets/monthly-model.mjs?v=periods3c';
import { amountSummary, amountProblems, rangeProblem, studentState, ayatCount, monthlyRosterMarkup, normalizeName } from '../dist/assets/monthly-editor.mjs';

const range = (fs, fa, ts, ta) => { const r = { from_surah: fs, from_ayah: fa, to_surah: ts, to_ayah: ta }; return { none: false, text: monthlyRangeText(r), range: r }; };

test('monthly editor summarises an amount in one short line', () => {
  assert.deepEqual(amountSummary(range(78, 1, 78, 25), 'memorization'), { state: 'ok', text: 'النبإ ١–٢٥', count: 25 });
  assert.equal(amountSummary({ none: true, text: '' }, 'revision').text, 'لا توجد مراجعة');
  assert.equal(amountSummary({ none: true, absent: true, text: '' }, 'memorization').state, 'absent');
  assert.equal(amountSummary(undefined, 'memorization').state, 'missing');
  assert.equal(amountSummary({ none: false, text: 'نص قديم' }, 'memorization').state, 'legacy');
  assert.equal(ayatCount({ none: true }), null);
});

test('monthly editor explains what is wrong with a range', () => {
  assert.equal(rangeProblem({ from_surah: 78, from_ayah: 1, to_surah: 78, to_ayah: 40 }), '');
  assert.match(rangeProblem({ from_surah: 78, from_ayah: 10, to_surah: 78, to_ayah: 5 }), /قبل آية البداية/);
  assert.ok(rangeProblem({ from_surah: 78, from_ayah: 1 }));
  assert.ok(rangeProblem({ from_surah: 78, from_ayah: 99, to_surah: 78, to_ayah: 100 }));
});

test('monthly editor checks both amounts and respects absence', () => {
  const ok = { memorization: range(78, 1, 78, 10), revision: { none: true, text: '' } };
  assert.deepEqual(amountProblems(ok), { memorization: '', revision: '' });
  assert.ok(amountProblems({ ...ok, revision: { none: false, text: 'نص حر' } }, { requireRange: true }).revision);
  const absent = { memorization: { none: true, absent: true, text: '' }, revision: { none: true, absent: true, text: '' } };
  assert.deepEqual(amountProblems(absent), { memorization: '', revision: '' });
  assert.ok(amountProblems({ ...ok, revision: { none: false, text: '', surahs: [] } }, { periodTwo: true }).revision);
});

test('monthly roster states and search names', () => {
  const ok = { student_id: 's', memorization: range(78, 1, 78, 10), revision: { none: true, text: '' }, note: '' };
  assert.equal(studentState(ok, true, {}), 'complete');
  assert.equal(studentState(ok, false, {}), 'ready');
  assert.equal(studentState({ ...ok, memorization: { none: false, text: '', range: {} } }, false, { requireRange: true }), 'missing');
  assert.equal(normalizeName('أحمد إبراهيم'), 'احمد ابراهيم');
  const html = monthlyRosterMarkup({ students: [{ id: 's', full_name: 'أحمد' }], rows: new Map([['s', ok]]), finished: () => true, filter: 'all' });
  assert.match(html, /data-me-edit="s"/);
  assert.match(html, /is-complete/);
  const locked = monthlyRosterMarkup({ students: [{ id: 's', full_name: 'أحمد' }], rows: new Map([['s', ok]]), finished: () => true, filter: 'all', editable: false });
  assert.match(locked, /عرض/);
});
