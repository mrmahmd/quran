import test from 'node:test';
import assert from 'node:assert/strict';
import { combinePeriodSummaries } from '../dist/assets/monthly-progress-model.mjs';

const row = (username, status, completed, total) => ({ username, status, completed, total, percent: total ? Math.floor(completed * 100 / total) : 0 });
const sum = rows => ({ rows });

test('first period counts a teacher as done only when both months are complete', () => {
  const p = combinePeriodSummaries(
    sum([row('a', 'complete', 10, 10), row('b', 'complete', 8, 8), row('c', 'missing', 0, 5), row('d', 'empty', 0, 0), row('e', 'empty', 0, 0)]),
    sum([row('a', 'complete', 10, 10), row('b', 'draft', 4, 8), row('c', 'missing', 0, 5), row('d', 'complete', 6, 6), row('e', 'empty', 0, 0)]),
  );
  const by = Object.fromEntries(p.rows.map(r => [r.username, r]));
  assert.equal(by.a.status, 'complete');
  assert.equal(by.b.status, 'draft');
  assert.deepEqual([by.b.completed, by.b.total, by.b.percent], [12, 16, 75]);
  assert.equal(by.c.status, 'missing');
  assert.equal(by.d.status, 'complete'); // no students in month 1: month 2 alone decides
  assert.equal(by.e.status, 'empty');
  assert.deepEqual([p.total, p.completed, p.partial, p.pending, p.empty, p.percent], [4, 2, 1, 1, 1, 50]);
});
