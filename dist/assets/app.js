import { restoreAccount } from './session-restore.mjs?v=session4';
import { schoolAccountRequest } from './school-account.mjs?v=2';
import { hideNewLookButton, offerNewLook } from './look-choice.mjs?v=3';
// index.html checks this flag: when a file arrives empty the module never runs and the page reloads its files.
window.__yassarnahuReady = true;
try { sessionStorage.removeItem('yassarnahu-reload'); } catch { /* storage blocked */ }
const config = window.QURAN_PLATFORM_CONFIG;
let embedded = document.documentElement.classList.contains('embed') ? new URLSearchParams(location.search).get('embed') : '';
const client = window.supabase.createClient(config.supabaseUrl, config.supabasePublishableKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
// «حلقتي» (own-teacher-switch.sql): while the administration account works as its own teacher account, its
// session waits here on this device so «لوحة الإدارة» returns without a password. A teacher session alone
// can never reach it: nothing is saved unless the administration session itself asked for the switch.
const ADMIN_RETURN_KEY = 'yassarnahu.admin-return';
function savedAdminReturn() {
  try {
    const saved = JSON.parse(localStorage.getItem(ADMIN_RETURN_KEY) || 'null');
    return saved && typeof saved.refresh_token === 'string' && /^quran\d{2}$/.test(saved.teacher || '') ? saved : null;
  } catch { return null; }
}
function forgetAdminReturn() { try { localStorage.removeItem(ADMIN_RETURN_KEY); } catch { /* storage blocked */ } }
const loginForm = document.querySelector('#login-form');
const activationForm = document.querySelector('#activation-form');
const recoveryForm = document.querySelector('#recovery-form');
const accountPanel = document.querySelector('#account-panel');
const password = document.querySelector('#password');

function showMessage(element, message, success = false) {
  element.textContent = message;
  element.classList.toggle('success', success);
  element.classList.add('show');
}

function normalizeDigits(value) {
  return value.trim()
    .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 0x06f0));
}

function showForm(form) {
  loginForm.hidden = form !== 'login';
  activationForm.hidden = form !== 'activation';
  recoveryForm.hidden = form !== 'recovery';
  accountPanel.hidden = form !== 'account';
  document.querySelector('#login-error').classList.remove('show');
  document.querySelector('#activation-error').classList.remove('show');
  document.querySelector('#recovery-error').classList.remove('show');
  if (form !== 'recovery') recoveryForm.reset();
  const heading = {
    activation: ['تفعيل الحساب', 'أنشئ كلمة مرورك لأول مرة'],
    recovery: ['استعادة كلمة المرور', 'اسم المستخدم ورمز المدرسة'],
  }[form] || ['تسجيل الدخول', 'ادخل باسم المستخدم وكلمة المرور'];
  document.querySelector('#login-title').textContent = heading[0];
  document.querySelector('.card-heading p').textContent = heading[1];
}

async function showAccount(user) {
  const [{ data: viewer, error: viewerError }, { data: adminAccount, error: adminError }, { data, error }] = await Promise.all([
    client.rpc('dashboard_viewer_profile', {}, { get: true }),
    client.from('admin_accounts').select('email, active').eq('auth_user_id', user.id).maybeSingle(),
    client.from('teacher_accounts').select('username, full_name, class_name, ring_name, active').eq('auth_user_id', user.id).maybeSingle(),
  ]);
  if (viewerError && viewerError.code !== 'PGRST202') throw viewerError;
  if (viewer?.readOnly === true) {
    await openDashboard(viewer, user.id);
    return;
  }
  if (adminError) throw adminError;
  if (adminAccount?.active) {
    forgetAdminReturn(); // back in the administration session: nothing waits any more
    if (!embedded && await offerNewLook(client, user.id, true).catch(() => false)) return;
    // act-as-teacher.sql: only the authorized administration account may open teachers' dashboards.
    const { data: capabilities, error: capabilitiesError } = await client.rpc('my_admin_capabilities');
    if (capabilitiesError && capabilitiesError.code !== 'PGRST202') throw capabilitiesError;
    const adminView = { role: 'admin', email: adminAccount.email, act_as_teacher: capabilities?.act_as_teacher === true, support_inbox: capabilities?.support_inbox === true, student_control: capabilities?.student_control === true, own_teacher: capabilities?.act_as_teacher === true ? capabilities?.own_teacher || null : null };
    // ?embed=<section>&as=<teacher>: the new look shows a teacher's section to the administration account acting for that teacher.
    const actFor = embedded ? new URLSearchParams(location.search).get('as') : '';
    if (actFor) {
      const { data: row, error: rowError } = adminView.act_as_teacher ? await client.from('teacher_accounts').select('username, full_name, class_name, ring_name').eq('username', actFor).eq('active', true).maybeSingle() : { data: null };
      if (rowError) throw rowError;
      if (!row) { parent.postMessage({ yassarnahu: 'missing' }, location.origin); return; }
      await openDashboard({ ...row, active: true, role: 'teacher', acting_admin: true, in_frame: true, return_account: adminView }, user.id);
      return;
    }
    await openDashboard(adminView, user.id);
    return;
  }
  if (error) throw error;
  if (!data || !data.active) {
    // An account lookup must never destroy a persisted session.
    showForm('login');
    showMessage(document.querySelector('#login-error'), 'الحساب غير مرتبط بمعلم نشط. تواصل مع الإدارة.');
    return;
  }
  if (!embedded && await offerNewLook(client, user.id).catch(() => false)) return;
  const [{ data: managesRosters, error: managerError }, { data: nominationAccess, error: nominationError }] = await Promise.all([client.rpc('is_roster_manager'), client.rpc('khairkom_permissions')]);
  if (managerError) throw managerError;
  if (nominationError && nominationError.code !== 'PGRST202') throw nominationError;
  await openDashboard({ ...data, role: 'teacher', roster_manager: managesRosters === true, khairkom_viewer: nominationAccess?.view === true, khairkom_identity_editor: nominationAccess?.edit_identity === true, khairkom_nomination_adder: nominationAccess?.add_nomination === true }, user.id);
}

let currentDashboard = null;
async function openDashboard(account, userId) {
  currentDashboard?.destroy?.(); currentDashboard = null;
  const [{ mountDashboard }, { createDashboardRepository }] = await Promise.all([
    import('./dashboard.mjs?v=sheets2'), import('./dashboard-repository.mjs?v=sheets1'),
  ]);
  const previousRoot = document.querySelector('#dashboard-root');
  // A fresh element, not a clone: opening a teacher's dashboard happens while the admin one is busy,
  // and a clone would carry `is-busy` (buttons ignore clicks) into the teacher's dashboard.
  const root = document.createElement('div');
  root.id = 'dashboard-root';
  previousRoot.replaceWith(root);
  document.querySelector('.page-shell').hidden = true;
  root.hidden = false;
  // The dashboard shows its own loading state: the restore screen goes as soon as it appears.
  document.documentElement.classList.remove('restoring');
  // A section always opens as itself, not at the place remembered for the full dashboard.
  if (embedded) try { Object.keys(sessionStorage).filter(key => key.startsWith('yassarnah.place.')).forEach(key => sessionStorage.removeItem(key)); } catch { /* storage blocked */ }
  currentDashboard = await mountDashboard(root, {
    account, browserPages: !embedded, repository: createDashboardRepository(client, { readOnly: account.readOnly }),
    // The authorized administration account opens a teacher's dashboard in its own session, and returns.
    // Inside the new look, the page around this frame opens its own teacher dashboard.
    onActAsTeacher: account.act_as_teacher ? teacher => embedded ? parent.postMessage({ yassarnahu: 'act', teacher: teacher.username }, location.origin) : openDashboard({
      username: teacher.username, full_name: teacher.full_name, class_name: teacher.class_name, ring_name: teacher.ring_name,
      active: true, role: 'teacher', acting_admin: true, return_account: account,
    }, userId) : undefined,
    onExitActing: account.acting_admin ? () => openDashboard(account.return_account, userId) : undefined,
    onSwitchToOwnRing: account.role === 'admin' && account.own_teacher?.username ? async () => {
      const { data: current, error: sessionError } = await client.auth.getSession();
      if (sessionError || !current.session || current.session.user?.id !== userId) throw new Error('انتهت جلسة الإدارة. سجّل الدخول من جديد.');
      const teacher = await schoolAccountRequest(config, { action: 'switch_own_teacher', access_token: current.session.access_token });
      localStorage.setItem(ADMIN_RETURN_KEY, JSON.stringify({ access_token: current.session.access_token, refresh_token: current.session.refresh_token, teacher: teacher.teacher }));
      const { data, error } = await client.auth.setSession({ access_token: teacher.access_token, refresh_token: teacher.refresh_token });
      if (error || !data.user) { forgetAdminReturn(); throw new Error('تعذر فتح حلقتك الآن. حاول بعد قليل.'); }
      await showAccount(data.user);
    } : undefined,
    onReturnToAdmin: account.role === 'teacher' && !account.acting_admin && savedAdminReturn()?.teacher === account.username ? () => returnToAdmin() : undefined,
    onChangePassword: account.readOnly || account.acting_admin ? undefined : async password => {
      const { data: sessionUser, error: sessionError } = await client.auth.getUser();
      if (sessionError) throw sessionError;
      if (sessionUser.user?.id !== userId) throw { code: 'session_not_found' };
      const { error } = await client.auth.updateUser({ password });
      if (error) throw error;
    },
    onLogout: async () => {
      // Signing out of the teacher side of «حلقتي» signs this device out of both accounts.
      if (account.role === 'teacher' && savedAdminReturn()) {
        const saved = savedAdminReturn();
        await client.auth.signOut({ scope: 'local' });
        forgetAdminReturn();
        const back = await client.auth.setSession({ access_token: saved.access_token, refresh_token: saved.refresh_token });
        if (back.error) await client.auth.signOut({ scope: 'local' });
      }
      const { error } = await client.auth.signOut();
      if (error) throw error;
      hideNewLookButton();
      root.hidden = true; root.replaceChildren();
      document.querySelector('.page-shell').hidden = false;
      showForm('login');
    },
  });
  if (embedded && account.in_frame) root.querySelector('.acting-banner')?.remove(); // the page around the frame shows it
  if (embedded && (!account.acting_admin || account.in_frame)) openEmbeddedSection(root);
}
// One section for the new look, through the same steps as a press on its button here: permissions and checks stay the same.
// The frame stays open between sections; { yassarnahu: 'open', section, fresh } moves it to another one.
function openEmbeddedSection(root, fresh = false) {
  const section = embedded, tell = state => parent.postMessage({ yassarnahu: state, section }, location.origin);
  document.documentElement.dataset.embed = section;
  root.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());
  scrollTo(0, 0);
  const button = root.querySelector(`[data-view="${CSS.escape(section)}"]`);
  if (button) { currentDashboard.open(section, { fresh }); return tell('ready'); }
  const account = section === 'account' ? root.querySelector('.dashboard-user button[aria-haspopup="dialog"]') : null;
  if (!account) return tell('missing');
  account.click();
  root.querySelector('dialog.my-account')?.addEventListener('close', () => { if (embedded === 'account') tell('close'); }, { once: true });
  tell('ready');
}
if (embedded) addEventListener('message', event => {
  if (event.origin !== location.origin || event.source !== parent || event.data?.yassarnahu !== 'open') return;
  embedded = String(event.data.section);
  const root = document.querySelector('#dashboard-root');
  if (currentDashboard?.open && root) openEmbeddedSection(root, event.data.fresh === true);
});

async function returnToAdmin() {
  const saved = savedAdminReturn();
  if (!saved) throw new Error('لا توجد جلسة إدارة محفوظة على هذا الجهاز. سجّل الدخول بحساب الإدارة.');
  // Only this device's teacher session ends: the phone app and other devices stay signed in.
  await client.auth.signOut({ scope: 'local' });
  forgetAdminReturn();
  const { data, error } = await client.auth.setSession({ access_token: saved.access_token, refresh_token: saved.refresh_token });
  if (error || !data.user) {
    currentDashboard?.destroy?.(); currentDashboard = null;
    const root = document.querySelector('#dashboard-root'); root.hidden = true; root.replaceChildren();
    document.querySelector('.page-shell').hidden = false;
    showForm('login');
    showMessage(document.querySelector('#login-error'), 'انتهت جلسة الإدارة على هذا الجهاز. سجّل الدخول بحساب الإدارة من جديد.');
    return;
  }
  await showAccount(data.user);
}

document.querySelector('.show-password').addEventListener('click', (event) => {
  const reveal = password.type === 'password';
  password.type = reveal ? 'text' : 'password';
  event.currentTarget.setAttribute('aria-label', reveal ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور');
});

document.querySelector('#show-activation').addEventListener('click', () => showForm('activation'));
document.querySelector('#show-login').addEventListener('click', () => showForm('login'));
document.querySelector('#show-recovery').addEventListener('click', () => {
  showForm('recovery');
  const username = document.querySelector('#username').value.trim().toLowerCase();
  document.querySelector('#recovery-username').value = username.includes('@') ? username.split('@')[0] : username;
});
document.querySelector('#recovery-show-login').addEventListener('click', () => showForm('login'));
if (window.location.hash === '#recover') showForm('recovery');
document.querySelector('#logout-button').addEventListener('click', async () => {
  await client.auth.signOut();
  showForm('login');
});

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = loginForm.querySelector('.submit-button');
  const username = document.querySelector('#username').value.trim().toLowerCase();
  const viewerAlias = /^test\s*([12])$/.exec(username);
  const isEmail = username.includes('@');
  if ((!isEmail && !viewerAlias && !/^[a-z][a-z0-9._-]{1,63}$/.test(username)) || (isEmail && !/^\S+@\S+\.\S+$/.test(username))) {
    showMessage(document.querySelector('#login-error'), 'اكتب اسم المستخدم بشكل صحيح.');
    return;
  }
  button.disabled = true;
  try {
    const signIn = async secret => {
      if (!isEmail && !viewerAlias && !/^quran\d{2}$/.test(username)) {
        const session = await schoolAccountRequest(config, { action: 'login', username, password: secret });
        return client.auth.setSession(session);
      }
      return client.auth.signInWithPassword({
        email: isEmail ? username : `${viewerAlias ? `test${viewerAlias[1]}` : username}@quran-school.invalid`, password: secret,
      });
    };
    // Passwords set by the administration use English digits; an Arabic phone keyboard types ٠-٩.
    // Try exactly what was typed first (an older password may contain Arabic digits), then English digits.
    const typed = password.value;
    const english = typed.replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x0660))
      .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 0x06f0));
    let result;
    for (const secret of english === typed ? [typed] : [typed, english]) {
      try { result = await signIn(secret); } catch (failure) { result = { data: {}, error: failure }; }
      if (!result.error && result.data?.user) break;
    }
    const { data, error } = result;
    if (error || !data.user) throw error || new Error('login_failed');
    forgetAdminReturn(); // a fresh sign-in never inherits an older «حلقتي» return
    await showAccount(data.user);
  } catch {
    showMessage(document.querySelector('#login-error'), 'اسم المستخدم أو كلمة المرور غير صحيحة.');
  } finally {
    button.disabled = false;
  }
});

recoveryForm.addEventListener('submit', async event => {
  event.preventDefault();
  const button = recoveryForm.querySelector('.submit-button');
  const status = document.querySelector('#recovery-error');
  const username = document.querySelector('#recovery-username').value.trim().toLowerCase();
  const code = normalizeDigits(document.querySelector('#recovery-code').value);
  const newPassword = document.querySelector('#recovery-password').value;
  if (!/^[a-z][a-z0-9._-]{1,63}$/.test(username) || !/^\d{6}$/.test(code)) {
    showMessage(status, 'اكتب اسم المستخدم ورمز المدرسة المكوّن من ٦ أرقام.');
    return;
  }
  if (newPassword !== document.querySelector('#recovery-confirm').value) {
    showMessage(status, 'تأكيد كلمة المرور لا يطابق كلمة المرور الجديدة.');
    return;
  }
  button.disabled = true;
  status.classList.remove('show');
  try {
    await schoolAccountRequest(config, { action: 'recover', username, code, password: newPassword });
    recoveryForm.reset();
    document.querySelector('#username').value = username;
    password.value = '';
    showForm('login');
    if (window.location.hash === '#recover') window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#login`);
    showMessage(document.querySelector('#login-error'), 'تم حفظ كلمة المرور الجديدة. سجّل الدخول باسم المستخدم وكلمة المرور الجديدة.', true);
  } catch (error) {
    showMessage(status, error.message || 'تعذر تأكيد تغيير كلمة المرور. جرب تسجيل الدخول قبل إعادة المحاولة.');
  } finally {
    button.disabled = false;
  }
});

activationForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = activationForm.querySelector('.submit-button');
  const status = document.querySelector('#activation-error');
  const code = normalizeDigits(document.querySelector('#activation-code').value);
  if (!/^\d{6}$/.test(code)) {
    showMessage(status, 'رمز التفعيل يجب أن يكون ٦ أرقام.');
    return;
  }
  button.disabled = true;
  try {
    const identifier = document.querySelector('#activation-username').value.trim().toLowerCase();
    const isAdmin = identifier.includes('@');
    const response = await fetch(`${config.supabaseUrl}/functions/v1/${isAdmin ? 'activate-admin' : 'activate-teacher'}`, {
      method: 'POST',
      headers: {
        apikey: config.supabasePublishableKey,
        Authorization: `Bearer ${config.supabasePublishableKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ...(isAdmin ? { email: identifier } : { username: identifier }),
        code,
        password: document.querySelector('#activation-password').value,
      }),
    });
    const result = await response.json();
    if (response.status === 403) {
      // Usually an account that is already active: the same code resets the password instead.
      showMessage(status, 'لم يُقبل الرمز. إذا كان حسابك مفعّلًا من قبل ونسيت كلمة المرور، فاستخدم الرمز نفسه في «نسيت كلمة المرور؟».');
      const move = document.createElement('button');
      move.type = 'button';
      move.className = 'inline-link activation-to-recovery';
      move.textContent = 'انتقل إلى استعادة كلمة المرور ←';
      move.addEventListener('click', () => {
        showForm('recovery');
        document.querySelector('#recovery-username').value = identifier.split('@')[0];
        document.querySelector('#recovery-code').value = code;
        document.querySelector('#recovery-password').focus();
      });
      status.append(document.createElement('br'), move);
      return;
    }
    if (!response.ok) throw new Error(result.message || 'تعذر تفعيل الحساب');
    activationForm.reset();
    showForm('login');
    showMessage(document.querySelector('#login-error'), 'تم تفعيل حسابك. سجّل الدخول بكلمة المرور التي اخترتها.', true);
  } catch (error) {
    showMessage(status, error.message || 'تعذر الاتصال بالخدمة، حاول مرة أخرى.');
  } finally {
    button.disabled = false;
  }
});

restoreAccount(client, user => recoveryForm.hidden ? showAccount(user) : undefined).catch(() => {
  if (!recoveryForm.hidden) return;
  showForm('login');
  showMessage(document.querySelector('#login-error'), 'تعذر استعادة لوحة التحكم الآن. جلستك محفوظة؛ أعد تحديث الصفحة أو حاول عند عودة الاتصال.');
}).finally(() => document.documentElement.classList.remove('restoring')); // dashboard open, or login form shown

document.querySelector('#year').textContent = new Date().getFullYear();
