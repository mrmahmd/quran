// The administration's period page (dist/term2/admin-period.mjs) counts and saves with the platform's real rules.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { startTrialServer } from './server.mjs';
import { TRIAL_PASSWORD } from './db.mjs';
import { createApi } from '../../dist/term2/api.mjs';
import { comparisonScope, reportRows, schoolComparison } from '../../dist/term2/admin-period.mjs';
import { reportMonths } from '../../dist/assets/monthly-model.mjs';
import { summarizeMonthlyTeachers } from '../../dist/assets/monthly-progress-model.mjs';

let server;
before(async () => { server = await startTrialServer(); });
after(() => server.close());
const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k) }; };
async function as(name) {
  const storage = memory(), api = createApi((url, key, options) => createClient(url, key, { auth: { ...options.auth, storage, autoRefreshToken: false } }), { supabaseUrl: server.url, supabasePublishableKey: 'local', trial: true });
  const me = await api.login(name, TRIAL_PASSWORD); return { api, me, term: await api.term() };
}
const read = async (api, term, month) => ({ ...await api.monthlyOverview(term.id, month), teachers: await api.teachers(), classChanges: await api.classChanges(), rosterExceptions: await api.rosterExceptions() });
const says = pattern => error => pattern.test(error.message);

test('the progress tab and each ring\'s report count the same students', async () => {
  const { api, term } = await as('trial-admin');
  for (const month of reportMonths(term)) {
    const data = await read(api, term, month), all = summarizeMonthlyTeachers(data.teachers, { ...data, month });
    for (const t of all.rows) { const { rows } = reportRows({ data, username: t.username, month, term }); assert.deepEqual([rows.length, rows.filter(r => r.state !== 'missing').length], [t.total, t.completed], `${t.username} ${month}`); }
  }
});
test('the administration edits one student only after the period is closed, and an old version is refused', async () => {
  const { api, term } = await as('trial-admin'), month = reportMonths(term)[1], username = 'quran50', before = await read(api, term, month), { report, rows } = reportRows({ data: before, username, month, term }), { student, row } = rows[0];
  const save = (version, entry = { ...row, note: 'عُدّل بعد الإغلاق' }) => api.adminSaveMonthlyEntry({ p_teacher: username, p_term: term.id, p_month: month, p_student: student.id, p_entry: entry, p_version: version });
  await assert.rejects(save(report.version), says(/مفتوحة للمعلمين/));
  await api.setMonthOpen(term.id, month, false);
  await assert.rejects(save(report.version + 3), says(/حدّث الصفحة/)); await save(report.version);
  const after = reportRows({ data: await read(api, term, month), username, month, term });
  assert.equal(after.rows.find(r => r.student.id === student.id).row.note, 'عُدّل بعد الإغلاق');
  assert.equal(after.rows.filter(r => r.row.note).length, 1, 'no other student changed');
  const teacher = await as('quran50'); await assert.rejects(teacher.api.adminSaveMonthlyEntry({ p_teacher: username, p_term: term.id, p_month: month, p_student: student.id, p_entry: row, p_version: after.report.version }));
});
test('comparison: totals for the first two periods, weekly averages for periods of different lengths', async () => {
  const { api, term } = await as('trial-admin'), one = comparisonScope(term, 'p12'), two = comparisonScope(term, 'p23');
  assert.equal(one.weeks, null); assert.equal(two.weeks.length, 2); assert.equal(one.months[1], two.months[0]);
  const school = await api.monthlySchoolComparison(term.id, one.months), teachers = await api.teachers(), rows = schoolComparison({ school, teachers, weeks: null });
  assert.equal(rows.length, teachers.length);
  for (const { teacher, changes } of rows.slice(0, 3)) {
    const own = await api.monthlyComparison(teacher.username, term.id, one.months);
    assert.equal(changes.memorization.compared, own.first.entries.length); assert.ok(changes.memorization.rate < 0, 'the seeded second period has fewer ayat');
  }
});
test('level periods: added, opened and closed by the administration only', async () => {
  const { api, term } = await as('trial-office'), args = { p_id: null, p_term: term.id, p_name: 'فترة جديدة', p_starts: '2027-01-01', p_ends: '2027-01-20', p_open: true };
  const teacher = await as('quran49'); await assert.rejects(teacher.api.saveLevelPeriod(args));
  await api.saveLevelPeriod(args); const added = (await api.levelPeriods(term.id)).find(p => p.name === 'فترة جديدة'); assert.equal(added.is_open, true);
  await api.saveLevelPeriod({ ...args, p_id: added.id, p_open: false }); assert.equal((await api.levelPeriods(term.id)).find(p => p.id === added.id).is_open, false);
  assert.ok((await api.levelsOverview([added.id, undefined])).students.length);
});
