import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeMonthlyTeachers} from '../dist/assets/monthly-progress-model.mjs';
import {joinedByMonthEnd, mergeMonthlyRoster, emptyMonthly, rosterMonth} from '../dist/assets/monthly-model.mjs';

const done = id => ({...emptyMonthly(id), student_id: id, memorization: {none: true, text: ''}, revision: {none: true, text: ''}});

test('a student counts in a month only if he joined before it ended (Riyadh time)', () => {
  assert.equal(joinedByMonthEnd({created_at: '2026-09-25T18:00:00Z'}, '2026-09-01'), true);
  assert.equal(joinedByMonthEnd({created_at: '2026-09-30T20:59:59Z'}, '2026-09-01'), true);  // 23:59 Riyadh
  assert.equal(joinedByMonthEnd({created_at: '2026-09-30T21:00:00Z'}, '2026-09-01'), false); // 1 Oct 00:00 Riyadh
  assert.equal(joinedByMonthEnd({created_at: '2026-10-21T08:00:00Z'}, '2026-09-01'), false);
  assert.equal(joinedByMonthEnd({created_at: '2026-12-06T08:00:00Z'}, '2026-12-01'), true);
  assert.equal(joinedByMonthEnd({created_at: '2026-10-21T08:00:00Z'}, ''), true); // no month: unchanged behaviour
  assert.equal(joinedByMonthEnd({}, '2026-09-01'), true);
});

test('a late student is left out of an earlier month unless something was saved for him', () => {
  const students = [
    {id: 'old', active: true, created_at: '2026-09-25T18:00:00Z'},
    {id: 'late', active: true, created_at: '2026-10-21T08:00:00Z'},
    {id: 'lateSaved', active: true, created_at: '2026-10-29T08:00:00Z'},
  ];
  const roster = mergeMonthlyRoster(students, [done('old'), done('lateSaved')], [], {month: '2026-09-01'});
  assert.deepEqual([...roster.keys()], ['old', 'lateSaved']);
  assert.deepEqual([...mergeMonthlyRoster(students, [], [], {month: '2026-10-01'}).keys()], ['old', 'late', 'lateSaved']);
});

test('September progress is complete when the only missing students joined in October', () => {
  const teachers = [{username: 'majed', full_name: 'Majed', active: true}];
  const data = {
    month: '2026-09-01',
    reports: [{id: 'r1', teacher_username: 'majed', month_start: '2026-09-01'}],
    entries: [{...done('a'), report_id: 'r1', teacher_username: 'majed'}],
    students: [
      {id: 'a', teacher_username: 'majed', active: true, created_at: '2026-09-25T18:00:00Z'},
      {id: 'b', teacher_username: 'majed', active: true, created_at: '2026-10-21T08:00:00Z'},
    ],
  };
  const p = summarizeMonthlyTeachers(teachers, data);
  assert.equal(p.rows[0].total, 1);
  assert.equal(p.rows[0].percent, 100);
  assert.equal(p.rows[0].status, 'complete');
});

test('an exception month counts every active student of that teacher, whatever his join date', () => {
  const exceptions = [{teacher_username: 'wael', month_start: '2026-09-01'}];
  assert.equal(rosterMonth(exceptions, 'wael', '2026-09-01'), '');
  assert.equal(rosterMonth(exceptions, 'wael', '2026-10-01'), '2026-10-01');
  assert.equal(rosterMonth(exceptions, 'majed', '2026-09-01'), '2026-09-01');
  assert.equal(rosterMonth(undefined, 'wael', '2026-09-01'), '2026-09-01');
  const teachers = [{username: 'wael', full_name: 'Wael', active: true}];
  const data = {month: '2026-09-01', reports: [], entries: [], rosterExceptions: exceptions,
    students: [{id: 'a', teacher_username: 'wael', active: true, created_at: '2026-10-26T06:38:47Z'}]};
  const row = summarizeMonthlyTeachers(teachers, data).rows[0];
  assert.equal(row.total, 1);
  assert.equal(row.status, 'missing');
  assert.equal(summarizeMonthlyTeachers(teachers, {...data, rosterExceptions: []}).rows[0].status, 'empty');
});
