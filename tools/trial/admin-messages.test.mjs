// «الرسائل» and «الحسابات» of the administration (dist/term2/admin-messages.mjs, admin-accounts.mjs) on the trial database.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { startTrialServer } from './server.mjs';
import { TRIAL_PASSWORD } from './db.mjs';
import { createApi } from '../../dist/term2/api.mjs';
import { findStudents, parentCase } from '../../dist/term2/admin-messages.mjs';
import { accountRows, ownPasswordProblem } from '../../dist/term2/admin-accounts.mjs';
import { parentMessage } from '../../dist/assets/support-inbox-view.mjs';

let server;
before(async () => { server = await startTrialServer(); });
after(() => server.close());
async function open(username, password = TRIAL_PASSWORD) {
  const m = new Map(), storage = { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k) };
  const api = createApi((url, key, options) => createClient(url, key, { auth: { ...options.auth, storage, autoRefreshToken: false } }), { supabaseUrl: server.url, supabasePublishableKey: 'local', trial: true });
  await api.login(username, password); return api;
}

test('a parent\'s request: whose number it is, who is in the written class, and linking it', async () => {
  const boss = await open('trial-admin'), directory = await boss.supportStudentDirectory(), inbox = await boss.supportInbox(), by = iqama => inbox.find(r => r.iqama === iqama);
  assert.equal(parentCase(by('1000000001'), directory).state, 'none');
  assert.equal(parentCase(by('1000000002'), directory).state, 'wrong', 'the number shows another student');
  assert.equal(parentCase({ ...by('1000000004') }, directory).matches.length, 0);
  const row = by('1000000001'), student = findStudents(row.student_name, directory)[0]; assert.equal(student.name, row.student_name);
  await boss.supportLinkStudent(row.id, student.id);
  const after = (await boss.supportInbox()).find(r => r.id === row.id); assert.deepEqual([after.status, after.linked_student], ['done', row.student_name]);
  assert.ok((await boss.supportStudentDirectory()).find(s => s.id === student.id).linked);
  await boss.supportSetStatus(row.id, 'new'); assert.equal((await boss.supportInbox()).find(r => r.id === row.id).status, 'new');
});
test('search ignores spelling differences and an empty search lists nobody', () => {
  const list = [{ id: 1, name: 'أحمد إبراهيم فاطمة' }, { id: 2, name: 'سعيد علي' }];
  assert.deepEqual(findStudents('احمد ابراهيم', list).map(s => s.id), [1]); assert.deepEqual(findStudents('  ', list), []);
});
test('the parent\'s message carries the address it is given', () => {
  assert.match(parentMessage({ iqama: '1', status: 'done' }, 'س', 'https://x.invalid/quran/parent-report.html'), /https:\/\/x\.invalid\/quran\/parent-report\.html/);
});
test('a teacher\'s blocked student is unblocked with an answer, and the teacher reads it', async () => {
  const boss = await open('trial-admin'), row = (await boss.platformIssuesInbox()).find(r => r.category === 'khairkom_block');
  assert.ok(row.prior.length); assert.equal((await boss.platformIssueBlockedStudents(row.id)).filter(s => !s.unblocked).length, 2);
  await boss.resolvePlatformIssue(row.id, 'unblock', '');
  const done = (await boss.platformIssuesInbox()).find(r => r.id === row.id); assert.deepEqual([done.status, done.unblocked], ['resolved', true]); assert.ok(done.reply);
  await assert.rejects(boss.resolvePlatformIssue(row.id, 'reject', 'لا'));
});
test('a new teacher password works, the old one stops, and it is written in the log with the openings', async () => {
  const boss = await open('trial-admin'); await boss.setTeacherPassword('quran50', 'Yassar1234'); await boss.logTeacherOpen('quran50');
  await assert.rejects(open('quran50')); await open('quran50', 'Yassar1234');
  const log = (await boss.teacherAccessLog()).filter(r => r.teacher_username === 'quran50').map(r => r.action).sort(); assert.deepEqual(log, ['open_teacher_dashboard', 'set_teacher_password']);
});
test('a message to a phone is kept with what became of it', async () => {
  const boss = await open('trial-admin'), sent = await boss.sendTeacherPush('quran41', 'عنوان', 'نص'); assert.equal(sent.delivered, 1);
  const [logins, alerts, history] = await Promise.all([boss.teacherLogins().catch(() => []), boss.teacherPushOverview(), boss.teacherPushHistory('quran41')]);
  assert.equal(history[0].title, 'عنوان');
  const rows = accountRows([{ username: 'quran41', name: 'أ', ring: '1' }, { username: 'quran52', name: 'ب', ring: '2' }], logins, alerts);
  assert.deepEqual(rows.map(r => [r.login, r.devices, !!r.sent, !!r.read]), [['quran41', 1, true, false], ['quran52', 0, false, false]]);
});
test('an ordinary administration account and a teacher get none of it, but may change their own password', async () => {
  const office = await open('trial-office'), teacher = await open('quran52');
  for (const api of [office, teacher]) for (const work of [() => api.supportInbox(), () => api.platformIssuesInbox(), () => api.teacherAccessLog(), () => api.teacherPushOverview(), () => api.setTeacherPassword('quran41', 'Yassar1234'), () => api.sendTeacherPush('quran41', 'ع', 'ن'), () => api.logTeacherOpen('quran41')]) await assert.rejects(work());
  assert.ok(ownPasswordProblem('123', '123')); assert.ok(ownPasswordProblem('123456', '1234567')); assert.equal(ownPasswordProblem('123456', '123456'), '');
  await assert.rejects(office.changePassword(TRIAL_PASSWORD), e => e.code === 'same_password');
  await office.changePassword('Office1234'); await assert.rejects(open('trial-office')); await open('trial-office', 'Office1234');
});
