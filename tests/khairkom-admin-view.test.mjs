import test from 'node:test';
import assert from 'node:assert/strict';
import { teacherNominationStats, filterTeacherStats, khairkomAdminMarkup, reminderText } from '../dist/assets/khairkom-admin-view.mjs';

const teachers = [
  { username: 'a', full_name: 'أحمد', ring_name: 'حلقة ١' },
  { username: 'b', full_name: 'بلال', class_name: '8A' },
  { username: 'c', full_name: 'جمال', ring_name: 'حلقة ٣' },
];
const rows = [
  { teacher_username: 'a', student_id: 's1', test_parts: [30], set_id: 'x' },
  { teacher_username: 'a', student_id: 's2', test_parts: [], set_id: 'x' },
];
const sets = [{ teacher_username: 'a' }, { teacher_username: 'c' }];
const students = [
  { teacher_username: 'a', active: true }, { teacher_username: 'a', active: true }, { teacher_username: 'a', active: true }, { teacher_username: 'a', active: true },
  { teacher_username: 'a', active: false }, { teacher_username: 'b', active: true },
];

test('teacher stats: reviewed status, nominee split and share of the ring', () => {
  const [a, b, c] = teacherNominationStats({ teachers, rows, sets, students, period: 4 });
  assert.deepEqual([a.status, a.total, a.memorization, a.recitation, a.ringSize, a.percent], ['done', 2, 1, 1, 4, 50]);
  assert.equal(b.status, 'pending');
  assert.equal(c.status, 'empty');
  assert.equal(c.percent, 0);
});

test('teacher list: late teachers first, filter and search', () => {
  const stats = teacherNominationStats({ teachers, rows, sets, students, period: 4 });
  assert.deepEqual(filterTeacherStats(stats).map(r => r.username), ['b', 'a', 'c']);
  assert.deepEqual(filterTeacherStats(stats, { status: 'empty' }).map(r => r.username), ['c']);
  assert.deepEqual(filterTeacherStats(stats, { search: '8A' }).map(r => r.username), ['b']);
});

test('admin page: control bar first, cards for admin only, escaped names', () => {
  const base = { data: { teachers: [...teachers, { username: 'd', full_name: '<b>x</b>', ring_name: 'r' }], rows, sets, students: [] }, rows, period: 4, rounds: [1, 2, 3, 4], open: true, termActive: true,
    filters: { parts: [], mode: 'all', teacher: '', className: '' }, tab: 'memorization', teacherFilter: 'all', teacherSearch: '', filterLabel: '', canMessage: () => true, ringStudents: students };
  const page = khairkomAdminMarkup({ ...base, admin: true });
  assert.ok(page.indexOf('kx-control') < page.indexOf('kx-teachers'));
  assert.ok(page.indexOf('kx-teachers') < page.indexOf('kx-nominees'));
  assert.match(page, /id="toggle-khairkom-round"/);
  assert.match(page, /data-kx-remind="b"/);
  assert.doesNotMatch(page, /<b>x<\/b>/);
  const viewer = khairkomAdminMarkup({ ...base, admin: false });
  assert.doesNotMatch(viewer, /kx-teachers|toggle-khairkom-round|data-kx-remind/);
});

test('reminder message names the teacher, ring and round', () => {
  const text = reminderText({ name: 'بلال', ring: '8A', round: 'الترشيح الرابع' });
  assert.match(text, /بلال/); assert.match(text, /8A/); assert.match(text, /الترشيح الرابع/);
});
