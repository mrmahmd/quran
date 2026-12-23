// Fills the running trial server with varied period reports and student levels, to look at the administration's period page.
import { createClient } from '@supabase/supabase-js';
import { createDashboardRepository } from '../../dist/assets/dashboard-repository.mjs';
import { monthlyRangeText, reportMonths } from '../../dist/assets/monthly-model.mjs';
import { revisionFromSurahs } from '../../dist/assets/revision-surahs.mjs';
import { TRIAL_PASSWORD } from './db.mjs';

async function as(name) {
  const client = createClient(`http://localhost:${process.env.PORT || 5183}`, 'local', { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await client.auth.signInWithPassword({ email: name === 'trial-admin' ? 'trial-admin@example.invalid' : `${name}@quran-school.invalid`, password: TRIAL_PASSWORD });
  if (error) throw error; return createDashboardRepository(client);
}
const boss = await as('trial-admin'), term = (await boss.terms()).find(t => t.active), [, second, third] = reportMonths(term), teachers = await boss.teachers();
const range = (fs, fa, ts, ta) => { const points = { from_surah: fs, from_ayah: fa, to_surah: ts, to_ayah: ta }; return { none: false, text: monthlyRangeText(points), range: points }; };
const memorized = [range(85, 1, 80, 42), range(85, 1, 78, 40), range(85, 1, 83, 20), { none: true, text: '' }, range(67, 1, 72, 28)];
const start = value => value.none ? value : { ...value, continuation: { source: 'manual', reason: 'correction', direction: null, previous: null } };
for (const month of [second, third]) {
  await boss.setMonthOpen(term.id, month, false);
  for (const [k, t] of teachers.slice(0, 7).entries()) {
    const { students } = await boss.context(t.username, term.id), saved = await boss.monthly(t.username, term.id, month); let version = saved.report?.version || 0;
    const list = students.filter(s => s.active).slice(0, month === third && k % 3 === 2 ? 5 : 99);
    for (const [n, s] of list.entries()) {
      const outlier = month === second && k === 1 && n === 2, value = outlier ? range(2, 1, 7, 206) : memorized[(n + k) % memorized.length];
      const absent = n === 6, entry = absent ? { student_id: s.id, memorization: { none: true, text: '', absent: true }, revision: { none: true, text: '', absent: true }, note: 'سفر عائلي' }
        : { student_id: s.id, memorization: month === third ? start(value) : value, revision: month === third ? revisionFromSurahs(n % 2 ? [112, 113, 114] : [78, 79, 80, 81]) : range(78, 1, 80 + n % 4, 10), note: n % 5 ? '' : 'يحتاج متابعة في التجويد' };
      await boss.adminSaveMonthlyEntry({ p_teacher: t.username, p_term: term.id, p_month: month, p_student: s.id, p_entry: entry, p_version: version++ });
    }
  }
  if (month === third) await boss.setMonthOpen(term.id, month, true);
}
let [period] = await boss.levelPeriods(term.id); const save = p => boss.saveLevelPeriod({ p_id: p.id || null, p_term: term.id, p_name: p.name, p_starts: p.starts_on, p_ends: p.ends_on, p_open: p.is_open });
await save({ ...period, is_open: true });
if ((await boss.levelPeriods(term.id)).length < 2) { const next = new Date(`${period.ends_on}T00:00:00Z`), day = n => new Date(+next + n * 864e5).toISOString().slice(0, 10); await save({ name: 'الفترة الثانية', starts_on: day(1), ends_on: day(60), is_open: true }); }
for (const [at, p] of (await boss.levelPeriods(term.id)).entries()) for (const [k, t] of teachers.slice(0, 9 - at * 3).entries()) {
  const own = await as(t.username), { students } = await own.context(t.username, term.id), { sheet } = await own.levelSheet(t.username, p.id);
  const rows = students.filter(s => s.active).slice(0, k === 4 ? 6 : 99).map((s, n) => { const level = ['excellent', 'average', 'excellent', 'struggling', 'average', at ? 'average' : 'struggling'][(n + k) % 6]; return { student_id: s.id, level, note: level === 'struggling' ? 'غياب متكرر، ويحتاج مراجعة يومية' : '' }; });
  await own.saveStudentLevels({ p_teacher: t.username, p_period: p.id, p_rows: rows, p_version: sheet?.version || 0 });
}
await save({ ...period, is_open: false });
console.log('أُضيفت تقارير الفترتين ومستويات الطلاب التجريبية');
