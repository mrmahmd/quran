// Nominations and honours of the new look (admin-honors.mjs, teacher-honors.mjs, nominee-editor.mjs) on the trial database.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { startTrialServer } from './server.mjs';
import { TRIAL_PASSWORD } from './db.mjs';
import { createApi } from '../../dist/term2/api.mjs';
import { firstRound, honorRings, honorsReport, roundList } from '../../dist/term2/admin-honors.mjs';
import { draftFrom, draftProblems, draftRows } from '../../dist/term2/teacher-honors.mjs';
import { nomineeProblem } from '../../dist/term2/nominee-editor.mjs';

let server, term;
before(async () => { server = await startTrialServer(); });
after(() => server.close());
async function open(username) {
  const m = new Map(), storage = { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k) };
  const api = createApi((url, key, options) => createClient(url, key, { auth: { ...options.auth, storage, autoRefreshToken: false } }), { supabaseUrl: server.url, supabasePublishableKey: 'local', trial: true });
  await api.login(username, TRIAL_PASSWORD); term ||= (await api.term()).id; return api;
}

test('the round shown first is the open one, then the latest with nominations', () => {
  assert.equal(firstRound({ 2: false, 3: false, 4: true }, 3), 4); assert.equal(firstRound({ 2: false, 3: false, 4: false }, 3), 3); assert.equal(firstRound({}, 4), 1);
  assert.deepEqual(roundList({ 2: false }), [1, 2]);
});
test('a nomination says what it still lacks', () => {
  const ok = { type: 'memorization', parts: [30], identity: '1234567890', level: null };
  assert.equal(nomineeProblem(ok, 4), ''); assert.match(nomineeProblem({ ...ok, identity: '12' }, 4), /هوية/); assert.match(nomineeProblem({ ...ok, parts: [] }, 4), /جزء/);
  assert.match(nomineeProblem({ ...ok, type: 'recitation', parts: [] }, 4), /مستوى/); assert.equal(nomineeProblem({ ...ok, type: 'recitation', parts: [] }, 3), '');
});
test('a teacher nominates in the open round, edits it, and the administration sees it', async () => {
  const teacher = await open('quran49'), boss = await open('trial-admin'), access = await teacher.khairkomRoundState(term); assert.equal(access[4], true); assert.equal(access[3], false);
  const { students } = await teacher.context('quran49', term), draft = new Map([[students[0].id, { type: 'memorization', parts: [30, 29], identity: '٢٠٠٠٠٠٠٠٠٠', level: null }], [students[1].id, { type: 'recitation', parts: [], identity: '4000000001', level: 5 }]]);
  assert.deepEqual(draftProblems(draft, 4), []);
  const rows = draftRows(draft, 4), done = await teacher.saveKhairkom({ p_period: 4, p_teacher: 'quran49', p_term: term, p_rows: rows, p_version: 0 });
  const saved = await teacher.khairkom(term, 4), back = draftFrom(saved.rows, 'quran49', 4); assert.deepEqual(draftRows(back, 4), rows, 'what was saved is what the page shows');
  const own = saved.sets.find(s => s.teacher_username === 'quran49'); assert.equal(own.version, done.version);
  back.delete(students[0].id); await teacher.saveKhairkom({ p_period: 4, p_teacher: 'quran49', p_term: term, p_rows: draftRows(back, 4), p_version: own.version });
  await assert.rejects(teacher.saveKhairkom({ p_period: 4, p_teacher: 'quran49', p_term: term, p_rows: rows, p_version: own.version }), error => /حدّث الصفحة/.test(error.message));
  assert.equal((await boss.khairkomReport(term, 4)).rows.filter(r => r.teacher_username === 'quran49').length, 1);
  await assert.rejects(teacher.saveKhairkom({ p_period: 3, p_teacher: 'quran49', p_term: term, p_rows: [], p_version: 1 }));
});
test('closing the round leaves the levels open to the teacher only when the administration opens them', async () => {
  const boss = await open('trial-admin'), teacher = await open('quran41'), row = (await teacher.khairkom(term, 4)).rows.find(r => r.teacher_username === 'quran41' && !r.test_parts.length);
  await boss.setKhairkomFourthRoundOpen(term, false); await assert.rejects(teacher.saveKhairkomLevels(term, 'quran41', [{ student_id: row.student_id, level: 7 }]));
  await boss.setKhairkomLevelsOpen(term, true); assert.equal((await teacher.saveKhairkomLevels(term, 'quran41', [{ student_id: row.student_id, level: 7 }])).saved, true);
  await boss.setKhairkomLevelsOpen(term, false); await boss.setKhairkomFourthRoundOpen(term, true);
});
test('honours: saved by the teacher, listed for every ring, and written in the report without unsafe text', async () => {
  const teacher = await open('quran50'), boss = await open('trial-admin'), { evaluations } = await teacher.context('quran50', term), ids = [...new Set(evaluations.map(e => e.student_id))].slice(0, 2);
  await teacher.honors({ p_teacher: 'quran50', p_term: term, p_students: ids, p_note: 'اجتهاد' });
  const rings = honorRings([{ username: 'quran50', name: 'أ', ring: '1A' }, { username: 'quran59', name: '<b>', ring: '2A' }], await boss.honorsList(term));
  assert.deepEqual([rings[0].chosen.length, rings[0].note, rings[1].chosen.length], [2, 'اجتهاد', 0]);
  const plain = { reportArticle: x => JSON.stringify(x), reportCell: v => v, reportEmpty: v => v, reportTable: (_, rows) => rows.join(''), escapeHtml: v => String(v).replace(/</g, '&lt;') };
  const text = honorsReport(plain, { term: { name: 'ف' }, rings: [{ ...rings[0], chosen: [{ full_name: '<i>س</i>' }] }] }); assert.ok(!text.includes('<i>'));
});
test('a parent\'s request links the number and the student takes the name the parent wrote, in the same ring', async () => {
  const boss = await open('trial-admin'), row = (await boss.supportInbox()).find(r => r.iqama === '1000000004'), before = (await boss.supportStudentDirectory())[0];
  await boss.supportLinkStudent(row.id, before.id); await boss.renameStudent(before.id, row.student_name);
  const now = (await boss.supportStudentDirectory()).find(s => s.id === before.id); assert.deepEqual([now.name, now.teacher, now.linked], [row.student_name, before.teacher, true]);
  await assert.rejects((await open('quran52')).renameStudent(before.id, 'اسم آخر'));
});
