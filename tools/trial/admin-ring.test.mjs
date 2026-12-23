// One ring's file for the administration (dist/term2/admin-ring.mjs) shows the same facts as the week and period pages.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { startTrialServer } from './server.mjs';
import { TRIAL_PASSWORD } from './db.mjs';
import { createApi } from '../../dist/term2/api.mjs';
import { ringFile } from '../../dist/term2/admin-ring.mjs';
import { termWeeks } from '../../dist/assets/evaluation-model.mjs';

let server;
before(async () => { server = await startTrialServer(); });
after(() => server.close());
async function load(username, month = '2026-10-01') {
  const m = new Map(), storage = { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k) };
  const api = createApi((url, key, options) => createClient(url, key, { auth: { ...options.auth, storage, autoRefreshToken: false } }), { supabaseUrl: server.url, supabasePublishableKey: 'local', trial: true });
  await api.login('trial-admin', TRIAL_PASSWORD);
  const term = await api.term(), [context, monthly, classChanges, rosterExceptions] = await Promise.all([api.context(username, term.id), api.monthly(username, term.id, month), api.classChanges(), api.rosterExceptions()]);
  return { api, term, month, username, weeks: termWeeks(term), data: { context, monthly, classChanges, rosterExceptions, sheet: null } };
}

test('every ring\'s file agrees with the school\'s week and period: count, average, knight, completed reports', async () => {
  for (const month of ['2026-10-01', '2026-11-01']) {
    const base = await load('quran49', month), week = base.data.context.reviews.find(r => r.status === 'submitted').week_start;
    for (const row of await base.api.schoolWeek(base.term.id, week, month)) {
      const [context, monthly] = await Promise.all([base.api.context(row.username, base.term.id), base.api.monthly(row.username, base.term.id, month)]);
      const file = ringFile({ ...base, username: row.username, week, data: { ...base.data, context, monthly } });
      assert.deepEqual([file.rated, file.insights.weekAverage?.toFixed(3), file.knight?.full_name || '', file.monthDone, file.monthTotal], [row.done, row.average?.toFixed(3), row.knight, row.monthDone, row.monthTotal], row.username);
    }
  }
});
test('a struggling student is listed for follow-up with the teacher\'s note, once; levels are counted', async () => {
  const given = await load('quran49'), [one, two] = given.data.context.students.filter(s => s.active), week = given.weeks[0];
  const file = ringFile({ ...given, week, data: { ...given.data, sheet: { levels: [{ student_id: one.id, level: 'struggling', note: 'غياب' }, { student_id: two.id, level: 'excellent' }] } } });
  const listed = file.follow.filter(x => x.student.id === one.id); assert.equal(listed.length, 1); assert.equal(listed[0].why[0], 'متعثر: غياب');
  assert.ok(!file.follow.some(x => x.student.id === two.id)); assert.deepEqual([file.levels.excellent, file.levels.struggling, file.levelled], [1, 1, 2]);
});
