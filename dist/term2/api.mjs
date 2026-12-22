// The platform's data for the term-two pages. Reuses the live platform's repository and save functions.
import { createDashboardRepository } from '../assets/dashboard-repository.mjs';
import { schoolAccountRequest } from '../assets/school-account.mjs';
import { isPeriodTwo } from '../assets/monthly-model.mjs';
import { summarizeMonthlyTeachers } from '../assets/monthly-progress-model.mjs';

const LIVE_PROJECT = 'ufytwtyjdlrgibaskzxg';
const value = async query => { const { data, error } = await query; if (error) throw error; return data; };

export function createApi(createClient, config) {
  // These pages reach the school's real records only when config.js says launched: true.
  if (config.trial !== true && config.launched !== true || config.trial && config.supabaseUrl.includes(LIVE_PROJECT)) throw new Error('إعداد النسخة التجريبية غير صحيح: لا يُسمح باستخدام بيانات المدرسة الحقيقية.');
  const client = createClient(config.supabaseUrl, config.supabasePublishableKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
  // No storageKey: the session is the platform's own, so moving between the two looks needs no second sign-in.
  const repo = createDashboardRepository(client);
  async function account() {
    const { data, error } = await client.auth.getSession();
    if (error) throw error;
    if (!data.session) return null;
    const uid = data.session.user.id;
    const admin = await value(client.from('admin_accounts').select('email,active').eq('auth_user_id', uid).maybeSingle());
    if (admin?.active) return { id: uid, role: 'admin', name: 'إدارة المدرسة' };
    const teacher = await value(client.from('teacher_accounts').select('username,full_name,class_name,ring_name,active').eq('auth_user_id', uid).maybeSingle());
    if (teacher?.active) return { id: uid, role: 'teacher', name: teacher.full_name, username: teacher.username, ring: teacher.class_name };
    return { id: uid, role: 'none' };
  }
  return {
    account,
    async login(username, password) {
      // The same steps as the current login page: an Arabic keyboard may type the digits as ٠-٩.
      const name = username.toLowerCase(), english = password.replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x06f0));
      let failure;
      for (const secret of new Set([password, english])) {
        try {
          const { error } = /^quran\d{2}$/.test(name) ? await client.auth.signInWithPassword({ email: `${name}@quran-school.invalid`, password: secret })
            : await client.auth.setSession(await schoolAccountRequest(config, { action: 'login', username: name, password: secret }));
          if (!error) return account();
          failure = error;
        } catch (error) { failure = error; }
      }
      throw failure.code === 'invalid_credentials' || /^quran\d{2}$/.test(name) && failure.status === 400 ? new Error('اسم المستخدم أو كلمة المرور غير صحيحة.') : failure;
    },
    logout: () => client.auth.signOut({ scope: 'local' }),
    onSignedOut: fn => client.auth.onAuthStateChange(event => { if (event === 'SIGNED_OUT') fn(); }),
    async term() { const terms = await repo.terms(); return terms.find(row => row.active) || null; },
    weekStates: repo.weekStates, context: repo.context, saveWeek: repo.saveWeek, knight: repo.knight, teachers: repo.teachers, setWeekOpen: repo.setWeekOpen,
    monthStates: repo.monthStates, setMonthOpen: repo.setMonthOpen, monthly: repo.monthly, saveMonthly: repo.saveMonthly, memorizationContinuations: repo.memorizationContinuations, classChanges: repo.classChanges, rosterExceptions: repo.rosterExceptions,
    levelPeriods: repo.levelPeriods, levelSheet: repo.levelSheet, saveStudentLevels: repo.saveStudentLevels,
    rosterRequests: repo.rosterRequests, requestRosterAdditions: repo.requestRosterAdditions, requestRosterStatus: repo.requestRosterStatus, decideRosterRequest: repo.decideRosterRequest, manageStudent: repo.manageStudent,
    ringStudents: teacher => pages(() => client.from('students').select('id,full_name').eq('teacher_username', teacher).eq('active', true).order('full_name').order('id')),
    // تجربة الشكل الجديد (new-look-trial.sql). قبل وجود الجدول: التجربة مغلقة.
    async lookAllowed() { const { data, error } = await client.rpc('new_look_allowed'); if (error) { if (error.code === 'PGRST202') return false; throw error; } return data === true; },
    async lookAudience() { const { data, error } = await client.from('new_look_settings').select('audience').maybeSingle(); if (error) { if (['42P01', 'PGRST205'].includes(error.code)) return 'none'; throw error; } return data?.audience || 'none'; },
    async lookTeachers() { const { data, error } = await client.from('new_look_teachers').select('*').order('teacher_username'); if (error) { if (['42P01', 'PGRST205'].includes(error.code)) return []; throw error; } return data; },
    setLookAudience: audience => value(client.rpc('set_new_look_audience', { p_audience: audience })),
    inviteToLook: (teacher, invited) => value(client.rpc('set_new_look_invited', { p_teacher: teacher, p_invited: invited })),
    saveLook: (look, rating = null, note = null) => value(client.rpc('save_new_look', { p_look: look, p_rating: rating, p_note: note })),
    // One week of the whole school: each ring's progress, average and knight, and its period report.
    async schoolWeek(term, week, month) {
      const [monthly, terms, classChanges, rosterExceptions, teachers, students, reviews] = await Promise.all([month ? repo.monthlyOverview(term, month) : null, month ? repo.terms() : [], month ? repo.classChanges() : [], month ? repo.rosterExceptions() : [], repo.teachers(), pages(() => client.from('students').select('id,teacher_username,full_name').eq('active', true).order('id')),
        value(client.from('weekly_reviews').select('id,teacher_username,status,knight_student_id,submitted_at').eq('term_id', term).eq('week_start', week))]);
      const marks = reviews.length ? await pages(() => client.from('weekly_evaluations').select('review_id,student_id,total').in('review_id', reviews.map(row => row.id)).order('review_id').order('student_id')) : [];
      const progress = monthly ? summarizeMonthlyTeachers(teachers, { ...monthly, classChanges, rosterExceptions, month, periodTwo: isPeriodTwo(terms.find(row => row.id === term), month) }).rows : [], names = new Map(students.map(row => [row.id, row.full_name]));
      return teachers.map(teacher => {
        const review = reviews.find(row => row.teacher_username === teacher.username), all = marks.filter(row => row.review_id === review?.id), rated = all.filter(row => row.total !== null);
        const approved = review?.status === 'submitted', size = approved ? all.length : students.filter(row => row.teacher_username === teacher.username).length;
        const period = progress.find(row => row.username === teacher.username);
        return { monthTotal: period?.total || 0, monthDone: period?.completed || 0, username: teacher.username, name: teacher.full_name, ring: teacher.class_name, approved, size, done: Math.min(rated.length, size),
          average: rated.length ? rated.reduce((sum, row) => sum + row.total, 0) / rated.length : null, knight: names.get(review?.knight_student_id) || '' };
      });
    },
  };
  async function pages(build) { const rows = []; for (let from = 0; ; from += 500) { const part = await value(build().range(from, from + 499)); rows.push(...part); if (part.length < 500) return rows; } }
}
