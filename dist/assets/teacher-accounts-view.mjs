// «حسابات المعلمين»: for the one administration account allowed to act as a teacher (act-as-teacher.sql).
// Opens a teacher's dashboard, sets a new password (edge function teacher-password), and shows the log.
// «🔔 إرسال تنبيه»: رسالة تصل جوال المعلم (teacher-push-view.mjs).
import { openPushDialog, pushBadge } from './teacher-push-view.mjs?v=1';

const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const when = value => new Intl.DateTimeFormat('ar-EG', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Riyadh' }).format(new Date(value));
const actions = { open_teacher_dashboard: 'فتح لوحة المعلم', set_teacher_password: 'كلمة مرور جديدة', switch_to_own_teacher: 'دخول «حلقتي» بحساب المعلم' };

// Easy to read aloud and type: 5 letters, a dash, 4 digits (no look-alike characters).
export function generateTeacherPassword(random = n => crypto.getRandomValues(new Uint32Array(n))) {
  const letters = 'abcdefghjkmnpqrstuvwxyz', digits = '23456789';
  const values = random(9);
  const pick = (set, value) => set[value % set.length];
  return [...values.slice(0, 5)].map(value => pick(letters, value)).join('') + '-' + [...values.slice(5)].map(value => pick(digits, value)).join('');
}
export const validTeacherPassword = value => typeof value === 'string' && value.length >= 8 && value.length <= 72 && /[A-Za-z]/.test(value) && /[0-9]/.test(value);

export function createTeacherAccounts({ repo, confirm, notify, run, openTeacher }) {
  const panel = document.createElement('section');
  panel.className = 'accounts-workspace';
  let teachers = [], log = [], search = '', dialog = null, pushStatus = new Map();

  function draw() {
    const term = search.trim();
    const list = teachers.filter(row => !term || [row.full_name, row.username, row.class_name, row.ring_name].some(value => (value || '').includes(term)));
    panel.innerHTML = `<div class="section-heading"><div><p class="section-kicker">حسابات المعلمين</p><h2>فتح لوحات المعلمين وكلمات المرور</h2>
      <p>تفتح لوحة المعلم كما يراها تمامًا وتعمل فيها نيابة عنه، أو تضع له كلمة مرور جديدة. هذه الصلاحية لحسابك فقط، وكل عملية تُسجَّل في السجل أسفل الصفحة.</p></div></div>
      <label class="accounts-search">بحث<input type="search" data-accounts-search placeholder="اسم المعلم أو الحلقة" value="${esc(search)}"></label>
      <div class="accounts-list">${list.map(row => `<article class="accounts-row">
        <div><strong>${esc(row.full_name)}</strong><small>${esc(row.ring_name || '')}${row.ring_name ? ' · ' : ''}<bdi dir="ltr">${esc(row.class_name || '')}</bdi> · اسم الحساب: <bdi dir="ltr">${esc(row.login_name || row.username)}</bdi></small><span class="push-badges">${pushBadge(pushStatus.get(row.username))}</span></div>
        <div class="accounts-actions"><button type="button" class="solid-button" data-accounts-open="${esc(row.username)}">فتح لوحته ←</button>
        <button type="button" class="light-button" data-accounts-password="${esc(row.username)}">كلمة مرور جديدة</button>
        <button type="button" class="light-button push-button" data-accounts-push="${esc(row.username)}">🔔 إرسال تنبيه</button></div></article>`).join('') || '<p class="accounts-empty">لا يوجد معلم بهذا الاسم.</p>'}</div>
      <section class="accounts-log"><h3>سجل العمليات</h3>${log.length ? `<div class="levels-table-wrap"><table class="levels-table"><thead><tr><th>الوقت</th><th>العملية</th><th>المعلم</th></tr></thead><tbody>${log.map(row => `<tr><td>${esc(when(row.at))}</td><td>${esc(actions[row.action] || row.action)}</td><td>${esc(row.teacher_name)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="accounts-empty">لم تُسجَّل أي عملية بعد.</p>'}</section>`;
  }

  async function loadPush() {
    try { pushStatus = new Map((await repo.teacherPushOverview?.() || []).map(row => [row.teacher_username, row])); } catch { pushStatus = new Map(); }
  }

  async function loadLog() {
    try { log = await repo.teacherAccessLog() || []; } catch { log = []; }
  }

  function passwordDialog(row) {
    dialog?.remove();
    dialog = document.createElement('dialog');
    dialog.className = 'confirm-dialog accounts-dialog';
    dialog.setAttribute('aria-label', 'كلمة مرور جديدة');
    const fill = () => {
      dialog.innerHTML = `<h2>كلمة مرور جديدة · ${esc(row.full_name)}</h2>
        <p>ستتغير كلمة مرور المعلم فورًا، ولن تعمل القديمة. أرسل له الجديدة بعد الحفظ مباشرة.</p>
        <label class="accounts-password">كلمة المرور الجديدة<span><input data-new-password dir="ltr" maxlength="72" autocomplete="new-password" spellcheck="false" value="${esc(generateTeacherPassword())}"><button type="button" class="light-button" data-regenerate>توليد أخرى</button></span></label>
        <small>٨ أحرف على الأقل، وفيها حروف إنجليزية وأرقام. يمكنك كتابة كلمة مرور بنفسك.</small>
        <p class="accounts-dialog-error" role="alert" hidden></p>
        <div><button type="button" class="light-button" data-cancel>إلغاء</button><button type="button" class="solid-button" data-save-password>حفظ كلمة المرور</button></div>`;
    };
    fill();
    document.body.append(dialog);
    const close = () => { dialog.close(); dialog.remove(); dialog = null; };
    dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
    dialog.addEventListener('click', async event => {
      if (event.target.closest('[data-cancel],[data-done]')) { close(); return; }
      if (event.target.closest('[data-regenerate]')) { dialog.querySelector('[data-new-password]').value = generateTeacherPassword(); return; }
      if (event.target.closest('[data-copy]')) {
        const value = dialog.querySelector('[data-shown-password]').textContent;
        try { await navigator.clipboard.writeText(value); event.target.textContent = '✓ تم النسخ'; } catch { notify('انسخ كلمة المرور يدويًا.', true); }
        return;
      }
      if (!event.target.closest('[data-save-password]')) return;
      const password = dialog.querySelector('[data-new-password]').value.trim();
      const error = dialog.querySelector('.accounts-dialog-error');
      if (!validTeacherPassword(password)) { error.textContent = 'كلمة المرور ٨ أحرف على الأقل، وفيها حروف إنجليزية وأرقام.'; error.hidden = false; return; }
      event.target.disabled = true;
      try {
        await repo.setTeacherPassword(row.username, password);
        dialog.innerHTML = `<h2>✓ تم تغيير كلمة المرور</h2>
          <p>أرسلها للأستاذ ${esc(row.full_name)} الآن؛ لن تظهر مرة أخرى.</p>
          <p class="accounts-shown">اسم الحساب: <bdi dir="ltr">${esc(row.login_name || row.username)}</bdi><br>كلمة المرور: <bdi dir="ltr" data-shown-password>${esc(password)}</bdi></p>
          <div><button type="button" class="light-button" data-copy>نسخ كلمة المرور</button><button type="button" class="solid-button" data-done>تم</button></div>`;
        await loadLog(); draw();
      } catch (failure) {
        error.textContent = failure?.message || 'تعذّر تغيير كلمة المرور.'; error.hidden = false; event.target.disabled = false;
      }
    });
    dialog.showModal();
  }

  panel.addEventListener('input', event => {
    if (!event.target.matches('[data-accounts-search]')) return;
    search = event.target.value; const caret = event.target.selectionStart;
    draw();
    const input = panel.querySelector('[data-accounts-search]'); input.focus(); input.setSelectionRange(caret, caret);
  });
  panel.addEventListener('click', async event => {
    const open = event.target.closest('[data-accounts-open]');
    if (open) {
      const row = teachers.find(item => item.username === open.dataset.accountsOpen);
      if (row && await confirm('فتح لوحة المعلم', `ستفتح لوحة الأستاذ ${row.full_name} وتعمل فيها نيابة عنه. كل ما تحفظه يُحفظ في حلقته، وتُسجَّل العملية.`, 'فتح اللوحة')) {
        await run(() => openTeacher(row), '');
      }
      return;
    }
    const password = event.target.closest('[data-accounts-password]');
    if (password) { const row = teachers.find(item => item.username === password.dataset.accountsPassword); if (row) passwordDialog(row); }
    const push = event.target.closest('[data-accounts-push]');
    if (push) {
      const row = teachers.find(item => item.username === push.dataset.accountsPush);
      if (row) openPushDialog({ row, status: pushStatus.get(row.username), repo, onSent: () => loadPush().then(() => panel.isConnected && draw()) });
    }
  });

  return {
    async show(host, options) {
      teachers = options.teachers || [];
      host.replaceChildren(panel);
      draw();
      try {
        const logins = await repo.teacherLogins?.() || [];
        const names = new Map(logins.map(row => [row.username, row.login_name]));
        teachers = teachers.map(row => ({ ...row, login_name: names.get(row.username) || row.login_name || '' }));
      } catch { /* the account name falls back to the username */ }
      await Promise.all([loadLog(), loadPush()]);
      if (panel.isConnected) draw();
    },
  };
}
