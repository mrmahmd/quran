import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, levelLabel, levelProblem, mergeLevelRoster, changedLevels, levelProgress, weeklyAveragesInPeriod, suggestLevel,
  applySuggestions, summarizeLevels, followUpList, levelMovement, studentIdentities } from '../dist/assets/student-levels-model.mjs';

const period = { id: 'p1', starts_on: '2026-09-27', ends_on: '2026-11-30' };

test('three levels with Arabic labels; struggling needs a note', () => {
  assert.deepEqual(LEVELS.map(level => level.label), ['ممتاز', 'متوسط', 'متعثر']);
  assert.equal(levelLabel('struggling'), 'متعثر');
  assert.equal(levelLabel(null), 'لم يُقدَّر');
  assert.equal(levelProblem({ level: 'struggling', note: '  ' }), 'اكتب سبب التعثر');
  assert.equal(levelProblem({ level: 'struggling', note: 'غياب متكرر' }), '');
  assert.equal(levelProblem({ level: 'average', note: '' }), '');
  assert.equal(levelProblem({ level: null, note: '' }), '');
  assert.match(levelProblem({ level: 'excellent', note: 'x'.repeat(301) }), /300/);
});

test('the sheet lists active students and keeps a rated archived student; drafts win', () => {
  const students = [{ id: 'a', active: true }, { id: 'b', active: true }, { id: 'gone', active: false }, { id: 'old', active: false }];
  const saved = [{ student_id: 'a', level: 'average', note: '' }, { student_id: 'old', level: 'excellent', note: '' }];
  const rows = mergeLevelRoster(students, saved, [{ student_id: 'a', level: 'excellent', note: '' }]);
  assert.deepEqual([...rows.keys()], ['a', 'b', 'old']);
  assert.equal(rows.get('a').level, 'excellent');
  assert.equal(rows.get('b').level, null);
});

test('only changed rows are sent, and clearing a saved rating sends a null level', () => {
  const saved = [{ student_id: 'a', level: 'average', note: '' }, { student_id: 'b', level: 'excellent', note: '' }];
  const rows = mergeLevelRoster([{ id: 'a', active: true }, { id: 'b', active: true }, { id: 'c', active: true }], saved);
  assert.deepEqual(changedLevels(rows, saved), []);
  rows.get('a').level = 'struggling'; rows.get('a').note = ' ضعف التسميع ';
  rows.get('b').level = null;
  assert.deepEqual(changedLevels(rows, saved), [
    { student_id: 'a', level: 'struggling', note: 'ضعف التسميع' },
    { student_id: 'b', level: null, note: '' },
  ]);
});

test('progress counts each level and completeness', () => {
  const rows = mergeLevelRoster([{ id: 'a', active: true }, { id: 'b', active: true }], [{ student_id: 'a', level: 'excellent', note: '' }]);
  assert.deepEqual(levelProgress(rows), { total: 2, rated: 1, missing: 1, counts: { excellent: 1, average: 0, struggling: 0 }, complete: false });
});

test('suggestion uses approved weeks inside the period only', () => {
  const reviews = [
    { id: 'w1', week_start: '2026-10-04', status: 'submitted' },
    { id: 'w2', week_start: '2026-10-11', status: 'draft' },
    { id: 'w3', week_start: '2026-12-06', status: 'submitted' },
  ];
  const evaluations = [
    { review_id: 'w1', student_id: 'a', total: 11 }, { review_id: 'w2', student_id: 'a', total: 0 },
    { review_id: 'w3', student_id: 'a', total: 0 }, { review_id: 'w1', student_id: 'b', total: null },
  ];
  const averages = weeklyAveragesInPeriod({ reviews, evaluations, period });
  assert.deepEqual(averages.get('a'), { average: 11, weeks: 1 });
  assert.equal(averages.has('b'), false);
  assert.equal(suggestLevel(10), 'excellent');
  assert.equal(suggestLevel(9.9), 'average');
  assert.equal(suggestLevel(7), 'average');
  assert.equal(suggestLevel(6.9), 'struggling');
  assert.equal(suggestLevel(null), null);
});

test('applying suggestions fills unrated students only', () => {
  const rows = mergeLevelRoster([{ id: 'a', active: true }, { id: 'b', active: true }, { id: 'c', active: true }], [{ student_id: 'a', level: 'average', note: '' }]);
  const averages = new Map([['a', { average: 11 }], ['b', { average: 5 }]]);
  const { rows: next, applied } = applySuggestions(rows, averages);
  assert.equal(applied, 1);
  assert.equal(next.get('a').level, 'average', 'a saved rating is kept');
  assert.equal(next.get('b').level, 'struggling');
  assert.equal(next.get('c').level, null, 'no data, no suggestion');
  assert.equal(rows.get('b').level, null, 'the original rows are not changed');
});

test('the administration summary counts rings and the school, and lists the struggling students', () => {
  const teachers = [{ username: 't1', full_name: 'المعلم ١' }, { username: 't2', full_name: 'المعلم ٢' }, { username: 't3', full_name: 'بلا طلاب' }];
  const students = [
    { id: 'a', teacher_username: 't1', full_name: 'أحمد', active: true }, { id: 'b', teacher_username: 't1', full_name: 'بكر', active: true },
    { id: 'c', teacher_username: 't2', full_name: 'جمال', active: true }, { id: 'd', teacher_username: 't2', full_name: 'داود', active: true },
  ];
  const levels = [
    { teacher_username: 't1', student_id: 'a', level: 'excellent', note: '' }, { teacher_username: 't1', student_id: 'b', level: 'struggling', note: 'غياب' },
    { teacher_username: 't2', student_id: 'c', level: 'average', note: '' },
  ];
  const summary = summarizeLevels({ teachers, students, levels });
  assert.deepEqual(summary.counts, { excellent: 1, average: 1, struggling: 1 });
  assert.equal(summary.rated, 3); assert.equal(summary.total, 4);
  assert.equal(summary.teachersComplete, 1); assert.equal(summary.teachersTotal, 2);
  assert.deepEqual(summary.rows.map(row => row.status), ['complete', 'partial', 'empty']);
  const follow = followUpList({ teachers, students, levels });
  assert.equal(follow.length, 1); assert.equal(follow[0].name, 'بكر'); assert.equal(follow[0].note, 'غياب');
});

test('movement follows a student across a ring transfer', () => {
  const students = [
    { id: 'old', active: false, student_code: 'DOC17' },
    { id: 'new', active: true, student_code: 'TRANSFER-old' },
    { id: 'x', active: true }, { id: 'y', active: true },
  ];
  assert.equal(studentIdentities(students).get('new'), 'old');
  const movement = levelMovement({ students,
    previous: [{ student_id: 'old', level: 'struggling' }, { student_id: 'x', level: 'excellent' }, { student_id: 'y', level: 'average' }],
    current: [{ student_id: 'new', level: 'average' }, { student_id: 'x', level: 'average' }, { student_id: 'y', level: 'average' }] });
  assert.deepEqual({ compared: movement.compared, improved: movement.improved, declined: movement.declined, same: movement.same }, { compared: 3, improved: 1, declined: 1, same: 1 });
  assert.equal(movement.transitions['struggling>average'], 1);
});
