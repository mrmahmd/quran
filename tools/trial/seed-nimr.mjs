// Fills the running trial server with three sent reports of al-Nimr, to look at the administration's review page.
import { createClient } from '@supabase/supabase-js';
import { createDashboardRepository } from '../../dist/assets/dashboard-repository.mjs';
import { termWeeks } from '../../dist/assets/evaluation-model.mjs';
import { TRIAL_PASSWORD } from './db.mjs';

const client = createClient(`http://localhost:${process.env.PORT || 5183}`, 'local', { auth: { persistSession: false, autoRefreshToken: false } });
const { error } = await client.auth.signInWithPassword({ email: 'quran17@quran-school.invalid', password: TRIAL_PASSWORD });
if (error) throw error;
const repo = createDashboardRepository(client), term = (await repo.terms()).find(t => t.active), today = new Date().toISOString().slice(0, 10);
for (const week of termWeeks(term).filter(w => w <= today).slice(-3)) {
  const saved = await repo.saveNimrWeeklyReport(term.id, week, '# ملخص الأسبوع\nتابعتُ هذا الأسبوع خمس حلقات في الصفوف الأولى، وكان الحضور جيدًا.\n\n- الحلقة 1A تقدمت في الحفظ\n- الحلقة 2B تحتاج زيارة ثانية\n\n**المطلوب:** متابعة الطلاب المتأخرين في المراجعة.');
  await repo.submitNimrWeeklyReport(term.id, week, saved.revision);
}
console.log('أُرسلت ثلاثة تقارير تجريبية');
