// Login and weekly saving against the platform's real SQL rules (npm test).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { startTrialServer } from './server.mjs';
import { TRIAL_PASSWORD } from './db.mjs';
import { createApi } from '../../dist/term2/api.mjs';
import { createWeekSync } from '../../dist/term2/week-sync.mjs';
import { sheetRows, isComplete } from '../../dist/term2/week-model.mjs';

let server;
before(async () => { server = await startTrialServer(); });
after(() => server.close());
const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k), size: () => m.size }; };
const device = () => createApi((url, key, options) => createClient(url, key, { auth: { ...options.auth, storage: memory(), autoRefreshToken: false } }), { supabaseUrl: server.url, supabasePublishableKey: 'local', trial: true });
const fault = (mode, match, times = 1) => fetch(`${server.url}/trial/fault`, { method: 'POST', body: JSON.stringify({ mode, match, times }) });
async function sheet(username, storage = memory()) {
  const api = device(), me = await api.login(username, TRIAL_PASSWORD), term = await api.term();
  const sync = createWeekSync({ api, teacher: me.username, term: term.id, week: server.week, storage, key: 'draft' });
  sync.open(await api.context(me.username, term.id));
  return { api, me, term, sync, storage };
}
const full = { memorization: 4, revision: 2, improvement: 2, commitment: 2 };

test('refuses the live project', () => {
  assert.throws(() => createApi(createClient, { supabaseUrl: 'https://ufytwtyjdlrgibaskzxg.supabase.co', supabasePublishableKey: 'x', trial: true }));
  assert.throws(() => createApi(createClient, { supabaseUrl: server.url, supabasePublishableKey: 'x' }));
});
test('login: wrong password, teacher, administration', async () => {
  await assert.rejects(device().login('quran49', 'wrong-one'), /غير صحيحة/);
  assert.equal((await device().login('quran49', TRIAL_PASSWORD)).ring, '5A');
  assert.equal((await device().login('trial-admin', TRIAL_PASSWORD)).role, 'admin');
});
test('a teacher cannot read or save another ring', async () => {
  const { api, term } = await sheet('quran49');
  assert.equal((await api.context('quran50', term.id)).students.length, 0);
  await assert.rejects(api.saveWeek({ p_teacher: 'quran50', p_term: term.id, p_week: server.week, p_rows: [], p_submit: false, p_version: 0 }), e => /صلاحية/.test(e.message));
});
test('draft is saved, reopened elsewhere, approved, then edited', async () => {
  const a = await sheet('quran50'); const ids = [...a.sync.rows.keys()];
  assert.equal(ids.length, 27);
  a.sync.edit(ids[0], full); assert.equal(a.sync.state, 'pending');
  await a.sync.flush(); assert.equal(a.sync.state, 'saved'); assert.equal(a.storage.size(), 0);
  await assert.rejects(a.sync.submit(), e => /أكمل/.test(e.message));
  const b = await sheet('quran50'); assert.equal(b.sync.rows.get(ids[0]).memorization, 4);
  for (const id of ids) b.sync.edit(id, full);
  await b.sync.submit(); assert.equal(b.sync.approved, true); assert.equal(b.sync.state, 'saved');
  await b.sync.saveKnight(ids[3]); assert.equal(b.sync.review.knight_student_id, ids[3]);
  b.sync.edit(ids[1], { memorization: 2 }); await b.sync.flush(); assert.equal(b.sync.dirty, true, 'approved edits wait for the teacher');
  await b.sync.submit(); assert.equal(b.sync.dirty, false); assert.equal(b.sync.review.knight_student_id, ids[3]);
});
test('two devices: different students join, the same mark asks', async () => {
  const a = await sheet('quran44'), b = await sheet('quran44'); const ids = [...a.sync.rows.keys()];
  a.sync.edit(ids[0], { memorization: 1 }); await a.sync.flush();
  b.sync.edit(ids[1], { revision: 0 }); await b.sync.flush();
  assert.equal(b.sync.state, 'saved'); assert.equal(b.sync.rows.get(ids[0]).memorization, 1); assert.equal(b.sync.rows.get(ids[1]).revision, 0);
  a.sync.edit(ids[1], { revision: 2 }); await a.sync.flush();
  assert.equal(a.sync.state, 'conflict'); assert.deepEqual([a.sync.conflicts[0].mine, a.sync.conflicts[0].theirs], [2, 0]);
  a.sync.resolve(false); await a.sync.flush(); assert.equal(a.sync.rows.get(ids[1]).revision, 0); assert.equal(a.sync.state, 'saved');
});
test('offline edits stay on the device and are sent later', async () => {
  const storage = memory(), a = await sheet('quran56', storage); const id = [...a.sync.rows.keys()][0];
  await fault('offline', 'rpc/save_weekly_evaluation', 5);
  a.sync.edit(id, { memorization: 0 }); await a.sync.flush();
  assert.equal(a.sync.state, 'offline'); assert.equal(storage.size(), 1); a.sync.close();
  await fault(null);
  const b = await sheet('quran56', storage); assert.equal(b.sync.rows.get(id).memorization, 0);
  await b.sync.flush(); assert.equal(b.sync.state, 'saved'); assert.equal(storage.size(), 0);
});
test('an answer lost after saving does not repeat or lose the marks', async () => {
  const a = await sheet('quran47'); const id = [...a.sync.rows.keys()][0];
  await fault('drop', 'rpc/save_weekly_evaluation', 1);
  a.sync.edit(id, full); await a.sync.flush(); assert.equal(a.sync.state, 'offline');
  await a.sync.flush(); assert.equal(a.sync.state, 'saved'); assert.equal(a.sync.review.version, 1);
  const ctx = await a.api.context('quran47', a.term.id); assert.ok(isComplete(sheetRows(ctx.students, ctx.evaluations, a.sync.review).get(id)));
  a.sync.close();
});
test('a week closed by the administration refuses the teacher', async () => {
  const boss = device(); await boss.login('trial-admin', TRIAL_PASSWORD); const term = await boss.term();
  const a = await sheet('quran53'); const id = [...a.sync.rows.keys()][0];
  await boss.setWeekOpen(term.id, server.week, false);
  a.sync.edit(id, { memorization: 1 }); await a.sync.flush(); assert.equal(a.sync.state, 'error'); assert.match(a.sync.message, /أغلقت الإدارة/);
  await boss.setWeekOpen(term.id, server.week, true);
  await a.sync.flush(); assert.equal(a.sync.state, 'saved'); a.sync.close();
  const rings = await boss.schoolWeek(term.id, server.week); assert.equal(rings.length, 19); assert.equal(rings.find(r => r.ring === '5B').approved, true);
});
