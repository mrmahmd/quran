// تطبيق المعلم (تجربة التنبيهات): دخول المعلم، تفعيل التنبيهات على الجوال، وصندوق رسائل الإدارة.
// الخادم: supabase/teacher-push-notifications.sql والدالة الطرفية send-teacher-push.
import { schoolAccountRequest } from '../assets/school-account.mjs?v=1';
import { appleVersionSupportsPush, englishDigits, isAppleMobile, keyBytes, pushState, sameKey, unreadCount } from './push-model.mjs?v=1';

const config = window.QURAN_PLATFORM_CONFIG;
// جلسة التطبيق مستقلة عن جلسة المنصة في المتصفح نفسه.
const client = window.supabase.createClient(config.supabaseUrl, config.supabasePublishableKey, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'yassarnahu-teacher-app' },
});
const $ = selector => document.querySelector(selector);
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const when = value => new Intl.DateTimeFormat('ar-EG', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Riyadh' }).format(new Date(value));

const appleMobile = isAppleMobile(navigator.userAgent, navigator.maxTouchPoints);
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const hasPush = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
let registration = null, publicKey = null, messages = [], installPrompt = null, focusId = null;

function show(screen) {
  document.querySelectorAll('[data-screen]').forEach(node => { node.hidden = node.dataset.screen !== screen; });
  $('[data-logout]').hidden = screen !== 'home';
}

// ===== الدخول =====
async function signIn(username, password) {
  const tryOnce = async secret => {
    if (!/^quran\d{2}$/.test(username)) return client.auth.setSession(await schoolAccountRequest(config, { action: 'login', username, password: secret }));
    return client.auth.signInWithPassword({ email: `${username}@quran-school.invalid`, password: secret });
  };
  const english = englishDigits(password);
  let result;
  for (const secret of english === password ? [password] : [password, english]) {
    try { result = await tryOnce(secret); } catch (failure) { result = { error: failure }; }
    if (!result.error && result.data?.user) return result.data.user;
  }
  throw new Error('login_failed');
}

async function teacherOf(user) {
  const { data, error } = await client.from('teacher_accounts').select('username, full_name, active').eq('auth_user_id', user.id).maybeSingle();
  if (error) throw error;
  return data?.active ? data : null;
}

$('[data-login-form]').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget, error = $('[data-login-error]'), button = form.querySelector('button');
  const username = form.username.value.trim().toLowerCase();
  error.hidden = true;
  if (!/^[a-z][a-z0-9._-]{1,63}$/.test(username) || !form.password.value) { error.textContent = 'اكتب اسم المستخدم وكلمة المرور.'; error.hidden = false; return; }
  button.disabled = true;
  try {
    const user = await signIn(username, form.password.value);
    const teacher = await teacherOf(user);
    if (!teacher) {
      await client.auth.signOut();
      error.textContent = 'هذا التطبيق لحسابات المعلمين فقط. ادخل بحساب المعلم.'; error.hidden = false; return;
    }
    form.reset();
    await openHome(teacher);
  } catch {
    error.textContent = 'اسم المستخدم أو كلمة المرور غير صحيحة.'; error.hidden = false;
  } finally { button.disabled = false; }
});

$('[data-logout]').addEventListener('click', async () => {
  // الخروج يوقف التنبيهات على هذا الجهاز أيضًا، حتى لا تصل رسائل معلم لجهاز خرج منه.
  try {
    const subscription = await registration?.pushManager.getSubscription();
    if (subscription) { await client.rpc('push_unregister', { p_endpoint: subscription.endpoint }); await subscription.unsubscribe(); }
  } catch { /* الخروج يكمل */ }
  await client.auth.signOut();
  navigator.clearAppBadge?.().catch(() => {});
  $('[data-teacher-name]').textContent = 'تطبيق المعلم';
  show('login');
});

// ===== التنبيهات =====
async function vapidKey() {
  if (publicKey) return publicKey;
  const { data, error } = await client.functions.invoke('send-teacher-push', { body: { action: 'key' } });
  if (error || !data?.publicKey) throw error || new Error('no_key');
  return (publicKey = data.publicKey);
}

async function saveSubscription(subscription) {
  const json = subscription.toJSON();
  const { error } = await client.rpc('push_register', { p_endpoint: json.endpoint, p_p256dh: json.keys.p256dh, p_auth: json.keys.auth, p_user_agent: navigator.userAgent });
  if (error) throw error;
}

async function subscribe() {
  const key = await vapidKey();
  let subscription = await registration.pushManager.getSubscription();
  if (subscription && !sameKey(subscription, key)) { await subscription.unsubscribe(); subscription = null; }
  subscription ||= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
  await saveSubscription(subscription);
  return subscription;
}

async function currentState() {
  const subscription = hasPush && registration ? await registration.pushManager.getSubscription() : null;
  return pushState({ appleMobile, standalone, appleSupported: appleMobile ? appleVersionSupportsPush(navigator.userAgent) : null,
    hasPush: hasPush && !!registration, permission: hasPush ? Notification.permission : 'default', subscribed: !!subscription });
}

const cards = {
  enabled: () => `<div class="status ok"><span class="dot">🔔</span><div><h3>التنبيهات مفعّلة على هذا الجوال</h3>
    <p class="muted">رسائل الإدارة ستصلك حتى والتطبيق مغلق والشاشة مقفولة.</p></div></div>
    <button type="button" class="link" data-push-off>إيقاف التنبيهات على هذا الجوال</button>`,
  ready: () => `<div class="status off"><span class="dot">🔕</span><div><h3>التنبيهات غير مفعّلة</h3>
    <p class="muted">فعّلها لتصلك رسائل الإدارة على جوالك مباشرة.</p></div></div>
    <button type="button" class="solid big" data-push-on>تفعيل التنبيهات</button>`,
  denied: () => `<div class="status warn"><span class="dot">⚠️</span><div><h3>إذن التنبيهات مرفوض</h3>
    <p class="muted">الجوال لن يسأل مرة أخرى؛ فعّلها من الإعدادات:</p></div></div>
    <ol class="steps">${appleMobile
      ? '<li>افتح <b>الإعدادات</b> ← <b>الإشعارات</b>.</li><li>اختر <b>يسرناه</b> وفعّل <b>السماح بالإشعارات</b>.</li><li>ارجع للتطبيق.</li>'
      : '<li>اضغط مطولًا على أيقونة <b>يسرناه</b> ← <b>معلومات التطبيق</b>.</li><li>اختر <b>الإشعارات</b> وفعّلها.</li><li>ارجع للتطبيق.</li>'}</ol>`,
  'ios-install': () => `<div class="status warn"><span class="dot">📲</span><div><h3>خطوة واحدة قبل التنبيهات</h3>
    <p class="muted">على الآيفون تعمل التنبيهات فقط بعد إضافة التطبيق للشاشة الرئيسية.</p></div></div>
    <ol class="steps"><li>افتح هذه الصفحة من <b>Safari</b>.</li><li>اضغط زر <b>المشاركة</b> (مربع وسهم لأعلى) أسفل الشاشة.</li>
    <li>اختر <b>إضافة إلى الشاشة الرئيسية</b> ثم <b>إضافة</b>.</li><li>افتح <b>يسرناه</b> من الأيقونة الجديدة وسجّل الدخول.</li></ol>`,
  'ios-old': () => `<div class="status warn"><span class="dot">⚠️</span><div><h3>تحديث الآيفون مطلوب</h3>
    <p class="muted">التنبيهات تحتاج iOS 16.4 أو أحدث. حدّث الجوال من الإعدادات ← عام ← تحديث البرنامج.</p></div></div>`,
  unsupported: () => `<div class="status warn"><span class="dot">⚠️</span><div><h3>هذا المتصفح لا يدعم التنبيهات</h3>
    <p class="muted">افتح التطبيق من Chrome على أندرويد، أو من Safari على الآيفون.</p></div></div>`,
};

async function drawPush(note = '') {
  const card = $('[data-push]');
  card.innerHTML = cards[await currentState()]() + (note ? `<p class="error" role="alert">${esc(note)}</p>` : '');
}

$('[data-push]').addEventListener('click', async event => {
  const on = event.target.closest('[data-push-on]'), off = event.target.closest('[data-push-off]');
  if (on) {
    on.disabled = true; on.textContent = 'جارٍ التفعيل…';
    try {
      // يُطلب الإذن أولًا داخل الضغطة نفسها (شرط الآيفون).
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') { await drawPush(permission === 'denied' ? '' : 'لم يتم السماح بالتنبيهات.'); return; }
      await subscribe();
      await drawPush();
    } catch (error) {
      console.error(error);
      await drawPush('تعذّر التفعيل. تأكد من الاتصال بالإنترنت وحاول مرة أخرى.');
    }
  }
  if (off) {
    off.disabled = true;
    try {
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) { await client.rpc('push_unregister', { p_endpoint: subscription.endpoint }); await subscription.unsubscribe(); }
    } catch { /* نعرض الحالة الحقيقية بعده */ }
    await drawPush();
  }
});

// ===== التثبيت =====
function drawInstall() {
  const card = $('[data-install]');
  if (standalone || appleMobile) { card.hidden = true; return; } // الآيفون تشرحه بطاقة التنبيهات
  card.hidden = false;
  card.innerHTML = installPrompt
    ? '<h3>ثبّت التطبيق على جوالك</h3><p class="muted">ليظهر «يسرناه» بأيقونة مع تطبيقاتك ويفتح مباشرة.</p><button type="button" class="solid" data-install-now>تثبيت التطبيق</button>'
    : '<h3>ثبّت التطبيق على جوالك</h3><ol class="steps"><li>اضغط النقاط الثلاث <b>⋮</b> أعلى Chrome.</li><li>اختر <b>تثبيت التطبيق</b> أو <b>إضافة إلى الشاشة الرئيسية</b>.</li></ol>';
}
addEventListener('beforeinstallprompt', event => { event.preventDefault(); installPrompt = event; drawInstall(); });
addEventListener('appinstalled', () => { installPrompt = null; $('[data-install]').hidden = true; });
$('[data-install]').addEventListener('click', async event => {
  if (!event.target.closest('[data-install-now]') || !installPrompt) return;
  installPrompt.prompt();
  await installPrompt.userChoice.catch(() => null);
  installPrompt = null; drawInstall();
});

// ===== صندوق الرسائل =====
function drawMessages() {
  const host = $('[data-messages]');
  if (!messages.length) { host.innerHTML = '<p class="muted">لا توجد رسائل بعد. ستظهر هنا كل رسالة ترسلها الإدارة.</p>'; return; }
  host.innerHTML = messages.map(message => `<article class="message${message.read_at ? '' : ' unread'}${message.id === focusId ? ' focus' : ''}" data-message="${message.id}">
    <header><strong>${esc(message.title)}</strong><time>${esc(when(message.created_at))}</time></header>
    <p>${esc(message.body)}</p>
    ${message.read_at ? `<span class="read-at">✓ تم الاطلاع ${esc(when(message.read_at))}</span>` : '<span class="badge">جديدة</span><button type="button" class="ghost" data-read>تمّ الاطلاع ✓</button>'}
  </article>`).join('');
  const unread = unreadCount(messages);
  if (unread) navigator.setAppBadge?.(unread).catch(() => {}); else navigator.clearAppBadge?.().catch(() => {});
}

async function markRead(id) {
  const message = messages.find(item => item.id === id);
  if (!message || message.read_at) return;
  const { error } = await client.rpc('mark_teacher_message_read', { p_id: id });
  if (!error) { message.read_at = new Date().toISOString(); drawMessages(); }
}

async function loadMessages() {
  const { data, error } = await client.rpc('my_teacher_messages', { p_limit: 50 });
  if (error) { $('[data-messages]').innerHTML = '<p class="error">تعذّر تحميل الرسائل. اسحب للتحديث أو اضغط «تحديث».</p>'; return; }
  messages = (data || []).map(row => ({ ...row, id: Number(row.id) }));
  drawMessages();
  if (focusId) {
    $(`[data-message="${focusId}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    await markRead(focusId); // فُتحت من التنبيه: اطّلع عليها
  }
}

$('[data-messages]').addEventListener('click', event => {
  const button = event.target.closest('[data-read]');
  if (button) markRead(Number(button.closest('[data-message]').dataset.message));
});
$('[data-refresh]').addEventListener('click', () => loadMessages());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !$('[data-screen="home"]').hidden) loadMessages(); });
navigator.serviceWorker?.addEventListener('message', event => {
  if (event.data?.type === 'open-message' && event.data.id) focusId = Number(event.data.id);
  if (['new-message', 'open-message'].includes(event.data?.type)) loadMessages();
});

// ===== البداية =====
async function openHome(teacher) {
  $('[data-teacher-name]').textContent = teacher.full_name;
  show('home');
  drawInstall();
  await drawPush();
  // جهاز مفعّل من قبل: نجدد تسجيله بهدوء (لو حُذف من الخادم أو تغيّر المفتاح).
  if (await currentState() === 'enabled') subscribe().then(() => drawPush()).catch(() => {});
  await loadMessages();
}

(async () => {
  const params = new URLSearchParams(location.search);
  if (params.get('open')) { focusId = Number(params.get('open')) || null; history.replaceState(null, '', `${location.pathname}#messages`); }
  if (hasPush) {
    try { registration = await navigator.serviceWorker.register('sw.js', { scope: './' }); await navigator.serviceWorker.ready; }
    catch (error) { console.error(error); registration = null; }
  }
  try {
    const { data } = await client.auth.getSession();
    const teacher = data.session?.user ? await teacherOf(data.session.user) : null;
    if (teacher) await openHome(teacher); else show('login');
  } catch { show('login'); }
})();
