import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPeople, matchesQuery, duplicateGroups, impactText, normalizeArabic } from '../dist/assets/student-control-model.mjs';

const rows = [
  { id: 'a', name: 'أحمد علي', teacher: 't1', active: false, created_at: '2026-09-01', weekly: 4, monthly: 2, linked: true },
  { id: 'b', name: 'أحمد علي', teacher: 't2', active: true, created_at: '2026-11-20', prev: 'a', weekly: 2 },
  { id: 'c', name: 'احمد علي', teacher: 't3', active: true, created_at: '2026-09-01' },
  { id: 'd', name: 'سارة', teacher: 't1', active: false, created_at: '2026-09-01' },
];

test('a transferred student becomes one person with his whole journey', () => {
  const people = buildPeople(rows);
  const ahmad = people.find(p => p.key === 'a');
  assert.equal(ahmad.id, 'b');
  assert.equal(ahmad.teacher, 't2');
  assert.deepEqual(ahmad.journey, ['t1', 't2']);
  assert.equal(ahmad.totals.weekly, 6);
  assert.equal(ahmad.linked, true);
  assert.equal(people.length, 3);
});

test('names match after normalising hamza and spaces', () => {
  assert.equal(normalizeArabic('أحمـد  إبراهيم'), 'احمد ابراهيم');
  const people = buildPeople(rows);
  assert.ok(matchesQuery(people.find(p => p.key === 'c'), 'أحمد'));
  assert.ok(!matchesQuery(people.find(p => p.key === 'c'), 'سارة'));
});

test('duplicates are active people with the same normalised name', () => {
  const groups = duplicateGroups(buildPeople(rows));
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].map(p => p.key).sort(), ['a', 'c']);
});

test('impact text lists what a delete removes', () => {
  const people = buildPeople(rows);
  assert.match(impactText([people.find(p => p.key === 'a')]), /٦ تقييم أسبوعي/);
  assert.equal(impactText([people.find(p => p.key === 'd')]), 'لا توجد له تقارير محفوظة');
});
