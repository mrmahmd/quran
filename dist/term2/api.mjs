// The platform's data for the term-two pages. Reuses the live platform's repository and save functions.
import { createDashboardRepository } from '../assets/dashboard-repository.mjs';
import { schoolAccountRequest } from '../assets/school-account.mjs';
import { isPeriodTwo } from '../assets/monthly-model.mjs';
import { summarizeMonthlyTeachers } from '../assets/monthly-progress-model.mjs';

const LIVE_PROJECT = 'ufytwtyjdlrgibaskzxg';
const RETURN_KEY = 'yassarnahu.admin-return'; // shared with assets/app.js
function adminReturn() {
  try { const saved = JSON.parse(localStorage.getItem(RETURN_KEY) || 'null'); return saved && typeof saved.refresh_token === 'string' && /^quran\d{2}$/.test(saved.teacher || '') ? saved : null; } catch { return null; }
}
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
    if (admin?.active) return { id: uid, role: 'admin', name: 'إدارة المدرسة', login: admin.email.split('@')[0] };
    const teacher = await value(client.from('teacher_accounts').select('username,full_name,class_name,ring_name,active').eq('auth_user_id', uid).maybeSingle());
    if (teacher?.active) return { id: uid, role: 'teacher', name: teacher.full_name, username: teacher.username, ring: teacher.class_name };
    return { id: uid, role: 'none' };
  }
  return {
    account,
    async login(username, password) {
      // The same steps as the current login page: an Arabic keyboard may type the digits as ٠-٩.
      const name = username.trim().toLowerCase(), direct = name.includes('@') ? name : /^quran\d{2}$/.test(name) ? `${name}@quran-school.invalid` : '', english = password.replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x06f0));
      let failure;
      for (const secret of new Set([password, english])) {
        try {
          const { error } = direct ? await client.auth.signInWithPassword({ email: direct, password: secret }) // an e-mail works here as in the current look
            : await client.auth.setSession(await schoolAccountRequest(config, { action: 'login', username: name, password: secret }));
          if (!error) return account();
          failure = error;
        } catch (error) { failure = error; }
      }
      throw failure.code === 'invalid_credentials' || direct && failure.status === 400 ? new Error('اسم المستخدم أو كلمة المرور غير صحيحة.') : failure;
    },
    // The same checks as assets/app.js: what this account sees beyond its own ring or the administration's sections.
    async privileges(role) {
      const optional = async query => { const { data, error } = await query; if (error) { if (error.code === 'PGRST202') return null; throw error; } return data; };
      if (role === 'admin') { const can = await optional(client.rpc('my_admin_capabilities')) || {}; return { accounts: can.act_as_teacher === true, support: can.support_inbox === true, control: can.student_control === true, ownRing: can.act_as_teacher === true && can.own_teacher || null }; }
      const [roster, khairkom, linked] = await Promise.all([optional(client.rpc('is_roster_manager')), optional(client.rpc('khairkom_permissions')), optional(client.rpc('has_linked_admin'))]);
      return { roster: roster === true, khairkom: khairkom?.view === true, khairkomEdit: khairkom?.edit_identity === true, khairkomAdd: khairkom?.add_nomination === true, adminReturn: !!adminReturn(), adminLink: linked === true };
    },
    // «حلقتي» (own-teacher-switch.sql): the administration's session waits on this device, as in assets/app.js.
    async openOwnRing() {
      const { data: { session } } = await client.auth.getSession();
      if (!session) throw new Error('انتهت جلسة الإدارة. سجّل الدخول من جديد.');
      const teacher = await schoolAccountRequest(config, { action: 'switch_own_teacher', access_token: session.access_token });
      localStorage.setItem(RETURN_KEY, JSON.stringify({ access_token: session.access_token, refresh_token: session.refresh_token, teacher: teacher.teacher }));
      const { error } = await client.auth.setSession({ access_token: teacher.access_token, refresh_token: teacher.refresh_token });
      if (error) { localStorage.removeItem(RETURN_KEY); throw new Error('تعذر فتح حلقتك الآن. حاول بعد قليل.'); }
      return account();
    },
    async returnToAdmin() {
      const saved = adminReturn();
      if (!saved) throw new Error('لا توجد جلسة إدارة محفوظة على هذا الجهاز. سجّل الدخول بحساب الإدارة.');
      await client.auth.signOut({ scope: 'local' }); localStorage.removeItem(RETURN_KEY);
      const { error } = await client.auth.setSession({ access_token: saved.access_token, refresh_token: saved.refresh_token });
      if (error) throw new Error('انتهت جلسة الإدارة على هذا الجهاز. سجّل الدخول بحساب الإدارة من جديد.');
      return account();
    },
    // From the linked teacher account, signed in directly: the administration account's own name and password.
    // Anything else leaves the teacher signed in as before.
    async openAdmin(username, password) {
      const { data: { session } } = await client.auth.getSession(), next = await this.login(username, password);
      if (next?.role === 'admin') return next;
      if (session) await client.auth.setSession({ access_token: session.access_token, refresh_token: session.refresh_token });
      throw new Error('هذا ليس حساب إدارة. اكتب بيانات حساب الإدارة.');
    },
    // Signing out of «حلقتي» signs this device out of both accounts.
    async logout() {
      const saved = adminReturn();
      await client.auth.signOut({ scope: 'local' });
      if (!saved) return;
      localStorage.removeItem(RETURN_KEY);
      const back = await client.auth.setSession({ access_token: saved.access_token, refresh_token: saved.refresh_token });
      if (!back.error) await client.auth.signOut({ scope: 'local' });
    },
    // The signed-in account's own password. The session is checked first, as in assets/app.js.
    async changePassword(password) { const { error: ended } = await client.auth.getUser(); if (ended) throw ended; const { error } = await client.auth.updateUser({ password }); if (error) throw error; },
    onSignedOut: fn => client.auth.onAuthStateChange(event => { if (event === 'SIGNED_OUT') fn(); }),
    async term() { const terms = await repo.terms(); return terms.find(row => row.active) || null; },
    weekStates: repo.weekStates, context: repo.context, saveWeek: repo.saveWeek, knight: repo.knight, teachers: repo.teachers, setWeekOpen: repo.setWeekOpen,
    teacherProgress: repo.teacherProgress, champions: repo.champions, overview: repo.overview, reopen: repo.reopen,
    nimrWeeklyReports: repo.nimrWeeklyReports, nimrWeeklyMessages: repo.nimrWeeklyMessages, nimrWeeklyWaiting: repo.nimrWeeklyWaiting, reviewNimrWeeklyReport: repo.reviewNimrWeeklyReport, markNimrWeeklySeen: repo.markNimrWeeklySeen,
    monthlyOverview: repo.monthlyOverview, monthlyComparison: repo.monthlyComparison, monthlyTrend: repo.monthlyTrend, monthlySchoolComparison: repo.monthlySchoolComparison, adminSaveMonthlyEntry: repo.adminSaveMonthlyEntry,
    supportInbox: repo.supportInbox, supportStudentDirectory: repo.supportStudentDirectory, supportLinkStudent: repo.supportLinkStudent, supportSetStatus: repo.supportSetStatus,
    platformIssuesInbox: repo.platformIssuesInbox, resolvePlatformIssue: repo.resolvePlatformIssue, platformIssueBlockedStudents: repo.platformIssueBlockedStudents, unblockTeacherStudents: repo.unblockTeacherStudents,
    teacherLogins: repo.teacherLogins, teacherAccessLog: repo.teacherAccessLog, logTeacherOpen: repo.logTeacherOpen, setTeacherPassword: repo.setTeacherPassword, teacherPushOverview: repo.teacherPushOverview, teacherPushHistory: repo.teacherPushHistory, sendTeacherPush: repo.sendTeacherPush,
    levelsOverview: repo.levelsOverview, saveLevelPeriod: repo.saveLevelPeriod, teacherContacts: repo.teacherContacts,
    monthStates: repo.monthStates, setMonthOpen: repo.setMonthOpen, setMonthParentVisible: repo.setMonthParentVisible, monthly: repo.monthly, saveMonthly: repo.saveMonthly, memorizationContinuations: repo.memorizationContinuations, classChanges: repo.classChanges, rosterExceptions: repo.rosterExceptions,
    levelPeriods: repo.levelPeriods, levelSheet: repo.levelSheet, saveStudentLevels: repo.saveStudentLevels,
    rosterRequests: repo.rosterRequests, requestRosterAdditions: repo.requestRosterAdditions, requestRosterStatus: repo.requestRosterStatus, decideRosterRequest: repo.decideRosterRequest, manageStudent: repo.manageStudent,
    // The name alone: the student stays in the ring that holds them now.
    async renameStudent(id, name) { const row = await value(client.from('students').select('teacher_username,active').eq('id', id).single()); return repo.manageStudent({ p_id: id, p_name: name, p_teacher: row.teacher_username, p_active: row.active }); },
    khairkom: repo.khairkom, khairkomReport: repo.khairkomReport, khairkomRoundState: repo.khairkomRoundState, khairkomCandidates: repo.khairkomCandidates, addKhairkomNomination: repo.addKhairkomNomination, updateKhairkomNominee: repo.updateKhairkomNominee, saveKhairkom: repo.saveKhairkom,
    setKhairkomSecondMonthOpen: repo.setKhairkomSecondMonthOpen, setKhairkomThirdRoundOpen: repo.setKhairkomThirdRoundOpen, setKhairkomFourthRoundOpen: repo.setKhairkomFourthRoundOpen, setKhairkomLevelsOpen: repo.setKhairkomLevelsOpen, saveKhairkomLevels: repo.saveKhairkomLevels, khairkomRoundFourStatus: repo.khairkomRoundFourStatus, khairkomCheckIdentity: repo.khairkomCheckIdentity, honors: repo.honors,
    async khairkomLatestRound(term) { const rows = await value(client.from('khairkom_nomination_sets').select('period_no').eq('term_id', term).order('period_no', { ascending: false }).limit(1)); return rows[0]?.period_no || 0; },
    // The saved honours of the whole school, with the students they name.
    async honorsList(term) {
      const honors = await pages(() => client.from('semester_honors').select('teacher_username,student_id,note').eq('term_id', term).order('teacher_username').order('student_id')), ids = honors.map(row => row.student_id), students = [];
      for (let from = 0; from < ids.length; from += 100) students.push(...await value(client.from('students').select('id,full_name,source_class').in('id', ids.slice(from, from + 100))));
      return { honors, students };
    },
    ringStudents: teacher => pages(() => client.from('students').select('id,full_name').eq('teacher_username', teacher).eq('active', true).order('full_name').order('id')),
    // تجربة الشكل الجديد (new-look-trial.sql). قبل وجود الجدول: التجربة مغلقة.
    async lookAllowed() { const { data, error } = await client.rpc('new_look_allowed'); if (error) { if (error.code === 'PGRST202') return false; throw error; } return data === true; },
    async lookAudience() { const { data, error } = await client.from('new_look_settings').select('audience').maybeSingle(); if (error) { if (['42P01', 'PGRST205'].includes(error.code)) return 'none'; throw error; } return data?.audience || 'none'; },
    async lookTeachers() { const { data, error } = await client.from('new_look_teachers').select('*').order('teacher_username'); if (error) { if (['42P01', 'PGRST205'].includes(error.code)) return []; throw error; } return data; },
    setLookAudience: audience => value(client.rpc('set_new_look_audience', { p_audience: audience })),
    inviteToLook: (teacher, invited) => value(client.rpc('set_new_look_invited', { p_teacher: teacher, p_invited: invited })),
    saveLook: (look, rating = null, note = null) => value(client.rpc('save_new_look', { p_look: look, p_rating: rating, p_note: note })),
    // The whole term for the administration's settings: every week's approvals and knights, and every period's reports.
    async termProgress(term, months) {
      const [teachers, reviews, classChanges, rosterExceptions, ...overviews] = await Promise.all([repo.teachers(), pages(() => client.from('weekly_reviews').select('id,teacher_username,week_start,status,knight_student_id').eq('term_id', term.id).order('id')),
        repo.classChanges(), repo.rosterExceptions(), ...months.map(month => repo.monthlyOverview(term.id, month))]);
      const names = new Set(teachers.map(row => row.username)), weeks = {};
      for (const row of reviews) if (names.has(row.teacher_username)) { const w = weeks[row.week_start] ||= { approved: 0, knights: 0 }; if (row.status === 'submitted') w.approved++; if (row.knight_student_id) w.knights++; }
      return { teachers: teachers.length, weeks, months: Object.fromEntries(months.map((month, k) => [month, summarizeMonthlyTeachers(teachers, { ...overviews[k], classChanges, rosterExceptions, month, periodTwo: isPeriodTwo(term, month) })])) };
    },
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
