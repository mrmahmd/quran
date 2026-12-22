// What the «الرواق» pages add: the choice between the two looks, period reports, levels and roster requests.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { startTrialServer } from './server.mjs';
import { TRIAL_PASSWORD } from './db.mjs';
import { createApi } from '../../dist/term2/api.mjs';
import { shortNames } from '../../dist/term2/week-model.mjs';
import { termWeeks } from '../../dist/assets/evaluation-model.mjs';
import { startMemorization } from '../../dist/assets/period-two-model.mjs';
import { revisionFromSurahs } from '../../dist/assets/revision-surahs.mjs';
import { isPeriodTwo, mergeMonthlyRoster, monthlyRangeText, monthlyStudentPayload, reportMonths } from '../../dist/assets/monthly-model.mjs';

let server;
before(async () => { server = await startTrialServer(); });
after(() => server.close());
const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k) }; };
const device = (storage = memory()) => createApi((url, key, options) => createClient(url, key, { auth: { ...options.auth, storage, autoRefreshToken: false } }), { supabaseUrl: server.url, supabasePublishableKey: 'local', trial: true });
async function as(name) { const api = device(); const me = await api.login(name, TRIAL_PASSWORD), term = await api.term(); return { api, me, term, month: reportMonths(term).filter(m => m <= new Date().toISOString().slice(0, 10)).at(-1) }; }

const says = pattern => error => { assert.match(error.message, pattern); return true; };

test('Arabic digits in the password work, and the session is the one the current look reads', async () => {
  const storage = memory(), api = device(storage);
  assert.equal((await api.login('quran49', TRIAL_PASSWORD.replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]))).ring, '5A');
  const current = createClient(server.url, 'local', { auth: { storage, autoRefreshToken: false } }); // as in assets/app.js
  assert.match((await current.auth.getSession()).data.session.user.email, /^quran49@/);
});
test('the look: closed, for invited teachers, or for all; only the administration decides', async () => {
  const boss = (await as('trial-admin')).api, { api } = await as('quran49'), other = (await as('quran51')).api;
  assert.deepEqual([await api.lookAllowed(), await other.lookAllowed(), await boss.lookAllowed()], [true, false, false]);
  await assert.rejects(api.setLookAudience('all'), says(/إدارة المدرسة/)); await assert.rejects(api.inviteToLook('quran51', true), says(/إدارة المدرسة/));
  await assert.rejects(other.saveLook('new'), says(/مغلقة/)); await assert.rejects(boss.saveLook('new'), says(/للمعلمين/));
  await boss.inviteToLook('quran51', true); assert.equal(await other.lookAllowed(), true);
  await boss.inviteToLook('quran51', false); assert.equal(await other.lookAllowed(), false);
  await boss.setLookAudience('all'); assert.equal(await other.lookAllowed(), true);
  await boss.setLookAudience('none'); assert.equal(await api.lookAllowed(), false); await api.saveLook('old');
  await boss.setLookAudience('invited');
});
test('the look: a teacher gives an opinion that only the administration reads', async () => {
  const boss = (await as('trial-admin')).api, { api } = await as('quran49');
  await api.saveLook('new'); await api.saveLook('new', 3, 'واضح وسريع'); await api.saveLook('old');
  const row = (await boss.lookTeachers()).find(t => t.teacher_username === 'quran49');
  assert.deepEqual([row.look, row.rating, row.note, row.invited], ['old', 3, 'واضح وسريع', true]);
  assert.equal((await api.lookTeachers()).length, 0); assert.equal(await api.lookAudience(), 'none', 'the list and the setting stay with the administration');
});
test('undo removes the trial and leaves everything else', async () => {
  const { createTrialDatabase } = await import('./db.mjs'), { readFileSync } = await import('node:fs'), { db } = await createTrialDatabase();
  const count = async () => (await db.query('select (select count(*) from weekly_evaluations) e,(select count(*) from students) s,(select count(*) from teacher_accounts) t')).rows[0], before = await count();
  await db.exec(readFileSync(new URL('../../supabase/new-look-trial-undo.sql', import.meta.url), 'utf8'));
  assert.deepEqual(await count(), before);
  assert.equal((await db.query("select count(*)::int n from pg_class where relname like 'new_look%'")).rows[0].n + (await db.query("select count(*)::int n from pg_proc where proname like '%new_look%'")).rows[0].n, 0);
  await db.close();
});
test('the published configuration is the current look\'s own project, and still needs launched: true', async () => {
  const { readFileSync } = await import('node:fs'), window = {}, read = f => readFileSync(new URL(`../../dist/${f}`, import.meta.url), 'utf8');
  new Function('window', read('assets/supabase-config.js') + read('term2/config.js'))(window);
  const config = window.YASSARNAHU_TERM2;
  assert.deepEqual([config.supabaseUrl, config.trial, config.launched], [window.QURAN_PLATFORM_CONFIG.supabaseUrl, false, true]);
  assert.throws(() => createApi(createClient, { ...config, launched: false })); assert.throws(() => createApi(createClient, { ...config, trial: true }));
});
test('third period: memorization continues from the last point, and the administration counts it', async () => {
  const { api, me, term, month } = await as('quran49'), options = { periodTwo: true };
  assert.equal(isPeriodTwo(term, month), true, 'the trial stands where the school stands');
  const context = await api.context(me.username, term.id), starts = await api.memorizationContinuations(me.username, term.id), id = context.students[0].id;
  assert.deepEqual([starts[id].state, starts[id].start.surah, starts[id].start.ayah], ['auto', 83, 21]);
  let saved = await api.monthly(me.username, term.id, month);
  const reach = (surah, ayah) => { const m = startMemorization(starts[id]); m.range = { ...m.range, to_surah: surah, to_ayah: ayah }; m.text = monthlyRangeText(m.range); return m; };
  const save = async memorization => { const rows = mergeMonthlyRoster(context.students, saved.entries, [], { month }); rows.set(id, { ...rows.get(id), memorization, revision: revisionFromSurahs([112, 113, 114]) });
    return api.saveMonthly({ p_teacher: me.username, p_term: term.id, p_month: month, p_rows: monthlyStudentPayload(rows.values(), saved.entries, id, options), p_version: saved.report?.version || 0 }); };
  await save(reach(82, 19)); await assert.rejects(save(reach(82, 19)), says(/حدّث الصفحة/), 'an old version is refused');
  saved = await api.monthly(me.username, term.id, month); assert.equal(saved.entries.find(e => e.student_id === id).memorization.range.to_surah, 82);
  // One student's surahs for everyone else, while their memorization is still empty.
  const rows = mergeMonthlyRoster(context.students, saved.entries, [], { month }); for (const [k, r] of rows) rows.set(k, { ...r, revision: revisionFromSurahs([112, 113, 114]) });
  await api.saveMonthly({ p_teacher: me.username, p_term: term.id, p_month: month, p_rows: [...rows.values()], p_version: saved.report.version });
  const boss = (await as('trial-admin')).api, ring = (await boss.schoolWeek(term.id, server.week, month)).find(r => r.username === me.username);
  assert.deepEqual([ring.monthDone, ring.monthTotal], [1, 14]);
  saved = await api.monthly(me.username, term.id, month);
  await boss.setMonthOpen(term.id, month, false); await assert.rejects(save(reach(82, 10)), says(/أغلق|مغلق/)); await boss.setMonthOpen(term.id, month, true);
});
test('student level: saved with its version, and a struggling student needs a reason', async () => {
  await server.db.exec('update level_periods set is_open=true'); // closed in the school now
  const { api, me, term } = await as('quran49'), [period] = await api.levelPeriods(term.id), [student] = (await api.context(me.username, term.id)).students;
  const save = (level, note, version) => api.saveStudentLevels({ p_teacher: me.username, p_period: period.id, p_rows: [{ student_id: student.id, level, note }], p_version: version });
  await save('excellent', '', 0);
  const { sheet, levels } = await api.levelSheet(me.username, period.id); assert.equal(levels[0].level, 'excellent');
  await assert.rejects(save('struggling', '', sheet.version), says(/سبب/)); await save('struggling', 'غياب متكرر', sheet.version);
});
test('roster: a teacher asks, the administration moves the student', async () => {
  const { api, me, term } = await as('quran49'), boss = (await as('trial-admin')).api, students = (await api.context(me.username, term.id)).students, moved = students[2];
  await api.requestRosterAdditions([{ full_name: 'طالب جديد للتجربة' }], me.username);
  await api.requestRosterStatus(moved.id, false, 'other_ring', '');
  const waiting = (await boss.rosterRequests()).filter(q => q.status === 'pending'); assert.equal(waiting.length, 2);
  await boss.decideRosterRequest(waiting.find(q => q.kind === 'add').id, true, '');
  await assert.rejects(boss.decideRosterRequest(waiting.find(q => q.kind === 'archive').id, true, ''), says(/اختر الحلقة/));
  await boss.decideRosterRequest(waiting.find(q => q.kind === 'archive').id, true, '', { transferTo: 'quran50' });
  assert.ok((await boss.ringStudents('quran50')).some(s => s.full_name === moved.full_name));
  const names = (await boss.ringStudents('quran49')).map(s => s.full_name); assert.ok(names.includes('طالب جديد للتجربة')); assert.equal(names.length, 14);
  const [other] = await boss.ringStudents('quran41'); await boss.manageStudent({ p_id: other.id, p_name: other.full_name, p_teacher: 'quran42', p_active: true });
  assert.ok((await boss.ringStudents('quran42')).some(s => s.full_name === other.full_name));
  await assert.rejects(api.manageStudent({ p_id: students[0].id, p_name: 'x', p_teacher: 'quran50', p_active: true }), says(/صلاحية/));
});
test('short names stay different for students who share a name', () => {
  const list = ['سليم أحمد علي', 'سليم أمين علي', 'سليم أحمد حسن', 'عبد الله سالم', 'نوح'].map((full_name, id) => ({ id, full_name })), names = [...shortNames(list).values()];
  assert.deepEqual(names, ['سليم أحمد علي', 'سليم أمين', 'سليم أحمد حسن', 'عبد الله', 'نوح']);
});
test('settings: any week or period opens and closes, parents see a period, and the ratios match the saved work', async () => {
  const boss = (await as('trial-admin')).api, { api, me, term, month } = await as('quran49'), months = reportMonths(term);
  const before = await boss.termProgress(term, months), states = await boss.weekStates(term.id), old = Object.keys(before.weeks).sort()[0];
  const ring = await boss.schoolWeek(term.id, old, month);
  assert.deepEqual([before.teachers, before.weeks[old].approved, before.weeks[old].knights], [ring.length, ring.filter(r => r.approved).length, ring.filter(r => r.knight).length]);
  assert.equal(before.months[month].completed, ring.filter(r => r.monthTotal && r.monthDone === r.monthTotal).length);
  const week = async w => (await boss.weekStates(term.id)).find(s => s.week_start === w)?.is_open !== false, was = states.find(s => s.week_start === old)?.is_open !== false;
  await boss.setWeekOpen(term.id, old, !was); assert.equal(await week(old), !was); await boss.setWeekOpen(term.id, old, was); assert.equal(await week(old), was);
  const seen = async () => (await boss.monthStates(term.id)).find(s => s.month_start === months[0])?.parent_visible === true;
  await boss.setMonthParentVisible(term.id, months[0], true); assert.equal(await seen(), true); await boss.setMonthParentVisible(term.id, months[0], false); assert.equal(await seen(), false);
  await assert.rejects(api.setMonthParentVisible(term.id, months[0], true), says(/إدارة المدرسة فقط/), `${me.username} may not`);
  await assert.rejects(api.setWeekOpen(term.id, old, true), says(/إدارة المدرسة فقط/));
});
test('acting for a teacher: the allowed administration account saves in that ring; the other accounts may not', async () => {
  const { createWeekSync } = await import('../../dist/term2/week-sync.mjs'), { api: boss, me, term } = await as('trial-admin'), other = (await as('trial-office')).api;
  assert.deepEqual([me.role, (await boss.privileges('admin')).accounts, (await other.privileges('admin')).accounts], ['admin', true, false]);
  const week = termWeeks(term).filter(w => w <= new Date().toISOString().slice(0, 10)).at(-1);
  const ring = (await boss.schoolWeek(term.id, week)).find(r => !r.approved).username, { api: teacher } = await as(ring);
  const mark = async (api, value) => {
    const sync = createWeekSync({ api, teacher: ring, term: term.id, week, storage: memory(), key: 'as' }), data = await api.context(ring, term.id);
    sync.open(data); const id = [...sync.rows.keys()][0]; sync.edit(id, { commitment: value }); await sync.flush(); const { dirty } = sync; sync.close(); return { id, dirty };
  };
  const { id, dirty } = await mark(boss, 1); assert.equal(dirty, false);
  const saved = await teacher.context(ring, term.id), review = saved.reviews.find(r => r.week_start === week);
  assert.equal(saved.evaluations.find(e => e.review_id === review.id && e.student_id === id).commitment, 1, 'the teacher sees the mark in the ring');
  assert.equal((await mark(other, 2)).dirty, true, 'refused by the database, so it stays unsent');
});
test('the linked teacher sees «لوحة الإدارة», which still needs the administration account itself', async () => {
  const { api } = await as('quran49'), other = (await as('quran50')).api;
  assert.deepEqual([(await api.privileges('teacher')).adminLink, (await other.privileges('teacher')).adminLink], [true, false]);
  await assert.rejects(api.openAdmin('trial-admin', 'wrong-password')); assert.equal((await api.account()).username, 'quran49');
  await assert.rejects(api.openAdmin('quran50', TRIAL_PASSWORD), says(/ليس حساب إدارة/)); assert.equal((await api.account()).username, 'quran49', 'the teacher stays signed in');
  assert.equal((await api.openAdmin((await server.db.query("select email from admin_accounts where own_teacher_username='quran49' limit 1")).rows[0].email, TRIAL_PASSWORD)).role, 'admin', 'the full e-mail works too');
  assert.equal((await api.openAdmin('trial-admin', TRIAL_PASSWORD)).role, 'admin'); assert.equal((await api.account()).role, 'admin');
});
