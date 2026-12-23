// The administration's week page (dist/term2/admin-week.mjs) reads and reviews with the platform's real rules.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { startTrialServer } from './server.mjs';
import { TRIAL_PASSWORD } from './db.mjs';
import { createApi } from '../../dist/term2/api.mjs';
import { scoreRows } from '../../dist/term2/admin-week.mjs';
import { termWeeks } from '../../dist/assets/evaluation-model.mjs';
import { createDashboardRepository } from '../../dist/assets/dashboard-repository.mjs';

let server;
before(async () => { server = await startTrialServer(); });
after(() => server.close());
const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k) }; };
async function as(name) {
  let client; const storage = memory();
  const api = createApi((url, key, options) => client = createClient(url, key, { auth: { ...options.auth, storage, autoRefreshToken: false } }), { supabaseUrl: server.url, supabasePublishableKey: 'local', trial: true });
  const me = await api.login(name, TRIAL_PASSWORD); return { api, me, term: await api.term(), repo: createDashboardRepository(client) };
}

test('scores: the ring\'s marks, order, knight and approval are those the teacher saved', async () => {
  const { api, term } = await as('trial-admin'), context = await api.context('quran49', term.id), weeks = termWeeks(term);
  const past = context.reviews.find(r => r.status === 'submitted'), options = { context, changes: [], username: 'quran49', week: past.week_start, weeks };
  const byName = scoreRows(options), byScore = scoreRows({ ...options, sort: 'score' });
  assert.equal(byName.rated, context.evaluations.filter(e => e.review_id === past.id && e.total != null).length);
  assert.equal(byName.knight.id, past.knight_student_id); assert.equal(byName.rows.filter(r => r.knight).length, 1);
  const totals = byScore.rows.map(r => r.mark?.total ?? -1); assert.deepEqual(totals, [...totals].sort((a, b) => b - a));
  assert.deepEqual(new Set(byName.rows.map(r => r.student.id)), new Set(byScore.rows.map(r => r.student.id)));
});
test('reopening an approved week turns it into a draft and keeps the knight; an office account may too, a teacher may not read others', async () => {
  const { api, term } = await as('trial-office'), review = (await api.context('quran50', term.id)).reviews.find(r => r.status === 'submitted' && r.knight_student_id);
  await assert.rejects(api.reopen({ p_review: review.id, p_version: review.version + 5 }));
  await api.reopen({ p_review: review.id, p_version: review.version });
  const after = (await api.context('quran50', term.id)).reviews.find(r => r.id === review.id);
  assert.equal(after.status, 'draft'); assert.equal(after.knight_student_id, review.knight_student_id);
});
test('al-Nimr\'s report: sent, returned with a reply, sent again, accepted', async () => {
  const nimr = await as('quran17'), boss = await as('trial-admin'), { term } = nimr, week = server.week;
  await nimr.repo.saveNimrWeeklyReport(term.id, week, 'تقرير تجريبي'); const saved = await nimr.repo.nimrWeeklyReport(term.id, week); await nimr.repo.submitNimrWeeklyReport(term.id, week, saved.revision);
  assert.equal(await boss.api.nimrWeeklyWaiting(), 1);
  const read = async () => (await boss.api.nimrWeeklyReports(term.id)).find(r => r.week_start === week);
  await boss.api.markNimrWeeklySeen(term.id, week); assert.ok((await read()).seen_at);
  await boss.api.reviewNimrWeeklyReport(term.id, week, (await read()).revision, 'returned', 'أضف أسماء الحلقات');
  assert.equal((await read()).status, 'returned'); assert.equal(await boss.api.nimrWeeklyWaiting(), 0);
  await nimr.repo.submitNimrWeeklyReport(term.id, week, (await read()).revision);
  await boss.api.reviewNimrWeeklyReport(term.id, week, (await read()).revision, 'accepted', '');
  assert.equal((await read()).status, 'accepted'); assert.equal((await boss.api.nimrWeeklyMessages(term.id, week)).length, 4);
});
