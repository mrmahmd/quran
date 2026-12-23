// الحسابات عند الإدارة: حسابات المعلمين (فتح اللوحة، كلمة المرور، رسالة للجوال) وسجل العمليات، وحساب الإدارة نفسه.
import { generateTeacherPassword, validTeacherPassword } from '../assets/teacher-accounts-view.mjs?v=3';
import { pushTemplates } from '../assets/teacher-push-view.mjs?v=1';

export const ACCOUNT_TABS = { teacherAccounts: 'حسابات المعلمين', account: 'حسابي' };
const ACTIONS = { open_teacher_dashboard: ['فُتحت لوحته', 'users'], set_teacher_password: ['كلمة مرور جديدة', 'lock'], switch_to_own_teacher: ['دخول «حلقتي»', 'user'] };
const FILTERS = { all: ['الكل', () => true], off: ['بلا تنبيهات', r => !r.devices], unread: ['لم يقرأ آخر رسالة', r => r.sent && !r.read] };
const OWN = { weak_password: 'اختر كلمة مرور أقوى.', same_password: 'اختر كلمة مرور مختلفة عن الحالية.', session_not_found: 'انتهت جلسة الدخول. سجّل الدخول من جديد.', reauthentication_needed: 'سجّل الخروج ثم ادخل من جديد، وبعدها غيّر كلمة المرور.' };

// Each active teacher with the name they sign in by, their phone alerts, and whether the last message was read.
export function accountRows(school, logins, alerts) {
  const names = new Map(logins.map(r => [r.username, r.login_name])), push = new Map(alerts.map(r => [r.teacher_username, r]));
  return school.map(r => { const p = push.get(r.username); return { username: r.username, name: r.name, ring: r.ring, login: names.get(r.username) || r.username, devices: p?.devices || 0, sent: p?.last_sent_at || null, read: p?.last_read_at || null }; });
}
export const ownPasswordProblem = (first, second) => first.length < 6 || first.length > 128 ? 'اكتب كلمة مرور من ٦ إلى ١٢٨ حرفًا.' : first !== second ? 'كلمتا المرور غير متطابقتين.' : '';

export function createAdminAccounts({ api, state, ui }) {
  const { ar, esc, i, head, pressed, teachersN, ask, buttons, confirm, toast, guarded, errorText, failed, render, openTeacher } = ui;
  let data = null, problem = '', on = false, asked = false, turn = 0, filter = 'all', find = '', caret = 0, saving = false, own = {};
  const tab = () => state().section, latin = value => `<bdi dir="ltr">${esc(value)}</bdi>`;
  const when = value => new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' }).format(new Date(value));
  const rows = () => accountRows(state().school, data?.logins || [], data?.alerts || []);
  const row = username => rows().find(r => r.username === username);
  const shown = () => rows().filter(r => FILTERS[filter][1](r) && [r.name, r.ring, r.login, r.username].some(v => String(v).toLowerCase().includes(find.trim().toLowerCase())));

  const lines = () => shown().map(r => `<tr><td><b>${esc(r.ring)}</b></td><td>${esc(r.name)}<small>${latin(r.login)}</small></td><td><span class="ck ${r.devices ? 'y' : 'g'}">${r.devices ? r.devices > 1 ? `مفعّلة على ${ar(r.devices)} أجهزة` : 'مفعّلة' : 'غير مفعّلة'}</span></td><td>${r.sent ? `<span class="ck ${r.read ? 'y' : 'm'}">${r.read ? 'قرأها' : 'لم يقرأها'}</span>` : '–'}</td>
    <td class="e"><div class="act"><button class="btn s" data-a="acOpen" data-v="${esc(r.username)}" aria-label="افتح لوحة ${esc(r.name)}">افتح لوحته</button><button class="btn x s" data-a="acPass" data-v="${esc(r.username)}" aria-label="كلمة مرور جديدة لـ ${esc(r.name)}">كلمة مرور</button><button class="btn x s" data-a="acPush" data-v="${esc(r.username)}" aria-label="رسالة إلى جوال ${esc(r.name)}">رسالة</button></div></td></tr>`).join('') || '<tr><td class="none" colspan="5">لا يوجد معلم هنا</td></tr>';
  function teachersPart() {
    if (!data) return `<div class="wkno"><p role="status">${problem ? esc(problem) : 'جارٍ التحميل…'}</p>${problem ? '<button class="btn" data-a="acRetry">أعد المحاولة</button>' : ''}</div>`;
    const list = rows(), count = k => list.filter(FILTERS[k][1]).length;
    return `<div class="wkg"><div class="wkm"><div class="wkbar"><div class="seg" role="group" aria-label="أي المعلمين">${Object.entries(FILTERS).map(([v, [t]]) => `<button data-a="acFilter" data-v="${v}" ${pressed(filter === v)}>${t} ${ar(count(v))}</button>`).join('')}</div><input id="acFind" type="search" value="${esc(find)}" placeholder="اسم المعلم أو الحلقة" aria-label="ابحث عن معلم" autocomplete="off"></div>
      <div class="rep wkt act5" tabindex="0" aria-label="حسابات المعلمين"><table><thead><tr><th>الحلقة</th><th>المعلم واسم الدخول</th><th>تنبيهات الجوال</th><th>آخر رسالة</th><th></th></tr></thead><tbody id="acRows">${lines()}</tbody></table></div></div>
      <aside class="wka" tabindex="0" aria-label="سجل العمليات"><h2>سجل العمليات</h2>${data.log.length ? `<ul class="lg5">${data.log.map(r => { const a = ACTIONS[r.action] || [r.action, 'file']; return `<li>${i(a[1])}<div><b>${esc(r.teacher_name)}</b><small>${esc(a[0])}، ${when(r.at)}</small></div></li>`; }).join('')}</ul>` : '<p class="hint">لا عمليات بعد. يُكتب هنا كل فتح للوحة معلم، وكل تغيير لكلمة مرور.</p>'}</aside></div>`;
  }
  const ownPart = () => `<div class="own"><section class="pc"><h2>بياناتي</h2><dl class="fcts"><div><dt>اسم الدخول</dt><dd>${latin(state().me.login || '')}</dd></div><div><dt>نوع الحساب</dt><dd>إدارة</dd></div></dl></section>
    <form class="pc" id="pwf" novalidate><h2>كلمة مرور جديدة</h2><label>كلمة المرور الجديدة<input id="pwFirst" name="first" type="password" autocomplete="new-password" maxlength="128"></label><label>اكتبها مرة أخرى<input id="pwSecond" name="second" type="password" autocomplete="new-password" maxlength="128"></label><p class="bad" id="pwBad" role="alert" hidden></p><button class="btn" id="pwGo">احفظ كلمة المرور</button></form></div>`;
  const tabs = () => state().can.accounts ? `<div class="seg wktabs" role="group" aria-label="الحسابات">${Object.entries(ACCOUNT_TABS).map(([v, t]) => `<button data-a="section" data-v="${v}" ${pressed(tab() === v)}>${t}</button>`).join('')}</div>` : '';
  const page = () => `<div class="full wkp2 acp">${head(tab() === 'account' ? 'حساب الإدارة' : teachersN(state().school.length), 'الحسابات', tabs())}${tab() === 'account' ? ownPart() : teachersPart()}</div>`;

  async function load(quiet = false) {
    const mine = ++turn; asked = true; if (!quiet) problem = '';
    try {
      // The self-chosen login name may not be readable; the original name always signs in, so it stands in.
      const [logins, alerts, log] = await Promise.all([api.teacherLogins().catch(() => []), api.teacherPushOverview(), api.teacherAccessLog()]);
      if (mine !== turn) return;
      const next = { logins: logins || [], alerts: alerts || [], log: log || [] }, same = quiet && JSON.stringify(next) === JSON.stringify(data);
      data = next; if (on && tab() === 'teacherAccounts' && !same) render();
    } catch (error) { if (mine !== turn || failed(error) || quiet) return; problem = errorText(error); render(); }
  }
  const history = list => list.length ? list.map(m => `<div><b>${esc(m.title)}</b><small>${when(m.created_at)}، ${m.read_at ? 'قرأها' : m.delivered ? 'وصلت ولم يقرأها' : m.devices ? 'لم تصل للجوال' : 'لم يكن له جهاز مفعّل'}</small></div>`).join('') : '<p class="hint">لم تُرسل له رسائل بعد.</p>';

  return {
    page,
    mounted() { on = true; for (const x of document.querySelectorAll('#pwf input')) x.value = own[x.name] || ''; if (tab() !== 'account') own = {}; document.querySelector('#acFind')?.setSelectionRange(caret, caret); if (tab() === 'teacherAccounts' && !asked) load(); },
    left() { on = asked = false; own = {}; },
    refresh() { if (on && data && tab() === 'teacherAccounts') load(true); },
    typing: () => tab() === 'account' && Object.values(own).some(Boolean),
    reset() { turn++; own = {}; on = asked = false; data = null; problem = find = ''; filter = 'all'; },
    input(el) { if (el.closest('#pwf')) { own[el.name] = el.value; return true; } if (el.id !== 'acFind') return false; caret = el.selectionStart; find = el.value; document.querySelector('#acRows').innerHTML = lines(); return true; },
    async submit(form) {
      if (saving) return; const { first, second } = Object.fromEntries(new FormData(form)), bad = text => { const box = document.querySelector('#pwBad'); if (box) { box.hidden = !text; box.textContent = text; } }, button = form.querySelector('#pwGo'), wrong = ownPasswordProblem(first, second);
      if (wrong) return bad(wrong);
      saving = true; bad(''); button.disabled = true; button.textContent = 'جارٍ الحفظ…';
      try { await api.changePassword(first); own = {}; form.reset(); toast('حُفظت كلمة المرور الجديدة'); }
      catch (error) { if (!failed(error)) bad(OWN[error?.code] || errorText(error)); }
      finally { saving = false; button.disabled = false; button.textContent = 'احفظ كلمة المرور'; }
    },
    actions: {
      acRetry() { load(); render(); }, acFilter(v) { filter = v; render(); },
      async acOpen(v) {
        const r = row(v); if (!await confirm(`فتح لوحة ${esc(r.name)}؟`, 'تعمل في لوحته نيابة عنه. ما تحفظه يُحفظ في حلقته، وتُكتب العملية في السجل.', 'افتح اللوحة')) return;
        return openTeacher(v);
      },
      acNew() { document.querySelector('#dlg [name=password]').value = generateTeacherPassword(); },
      async acPass(v) {
        const r = row(v), answer = await ask(`<h2>كلمة مرور جديدة لـ ${esc(r.name)}</h2><p>تتوقف كلمة مروره القديمة فورًا، فأرسل له الجديدة بعد الحفظ.</p><label>كلمة المرور الجديدة<input name="password" dir="ltr" maxlength="72" autocomplete="off" spellcheck="false" value="${esc(generateTeacherPassword())}"></label><div class="act" style="margin-top:10px"><button type="button" class="btn x s" data-a="acNew">اقترح غيرها</button></div>${buttons('احفظ كلمة المرور')}`,
          { need: f => validTeacherPassword(f.password.trim()) ? '' : '٨ أحرف على الأقل، وفيها حروف إنجليزية وأرقام.' });
        if (!answer.value) return;
        const password = answer.password.trim();
        if (!await guarded(async () => { await api.setTeacherPassword(v, password); await load(true); })) return;
        await ask(`<h2>حُفظت كلمة المرور</h2><p>أرسلها إلى ${esc(r.name)} الآن، فلن تظهر مرة أخرى.</p><dl class="fcts"><div><dt>اسم الدخول</dt><dd>${latin(r.login)}</dd></div><div><dt>كلمة المرور</dt><dd>${latin(password)}<button type="button" class="lk" data-a="acCopy" data-v="${esc(password)}">نسخ</button></dd></div></dl><div class="act" style="margin-top:18px"><button class="btn" value="yes">تم</button></div>`);
      },
      async acCopy(v, _, button) { try { await navigator.clipboard.writeText(v); button.textContent = 'نُسخت'; } catch { button.textContent = 'انسخها بنفسك'; } },
      acTpl(v) { const t = pushTemplates[+v], box = document.querySelector('#dlg'); box.querySelector('[name=title]').value = t ? t.title : 'رسالة من الإدارة'; box.querySelector('[name=body]').value = t ? t.body : ''; box.querySelector('[name=body]').focus(); },
      async acPush(v) {
        const r = row(v), off = !r.devices;
        api.teacherPushHistory(v).then(history, () => '<p class="hint">تعذر تحميل الرسائل السابقة.</p>').then(html => { const box = document.querySelector(`#dlg [data-ph="${v}"]`); if (box) box.innerHTML = html; });
        const answer = await ask(`<h2>رسالة إلى جوال ${esc(r.name)}</h2>${off ? '<p class="bad">لم يفعّل التنبيهات على جواله بعد. اطلب منه فتح تطبيق المعلم وتفعيلها أولًا.</p>' : `<div class="tpl">${pushTemplates.map((t, k) => `<button type="button" class="btn x s" data-a="acTpl" data-v="${k}">${esc(t.title)}</button>`).join('')}<button type="button" class="btn x s" data-a="acTpl" data-v="free">رسالة أخرى</button></div><label>العنوان<input name="title" maxlength="80" value="${esc(pushTemplates[0].title)}"></label><label style="margin-top:10px">نص الرسالة<textarea name="body" rows="3" maxlength="500">${esc(pushTemplates[0].body)}</textarea></label>`}
          <h2 style="margin-top:14px">آخر الرسائل</h2><div class="cf ph" data-ph="${esc(v)}"><p class="hint">جارٍ التحميل…</p></div>${off ? '<div class="act"><button class="btn" value="no">تم</button></div>' : buttons('أرسل الرسالة')}`, { need: f => f.title.trim() && f.body.trim() ? '' : 'اكتب العنوان ونص الرسالة.' });
        if (!answer.value) return;
        let sent; if (await guarded(async () => { sent = await api.sendTeacherPush(v, answer.title.trim(), answer.body.trim()); await load(true); })) toast(sent.delivered ? `وصلت الرسالة إلى جوال ${r.name}` : 'حُفظت الرسالة في صندوقه، لكنها لم تصل لجواله. اطلب منه تفعيل التنبيهات من جديد.');
      },
    },
  };
}
