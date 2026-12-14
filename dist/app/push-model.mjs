// منطق تطبيق المعلم بلا واجهة (يُختبر في tests/teacher-push.test.mjs).

// iPhone/iPad (ومنه iPad الذي يعرّف نفسه كـ Mac).
export function isAppleMobile(userAgent = '', maxTouchPoints = 0) {
  return /iPad|iPhone|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
}

// iOS 16.4 أو أحدث (أول إصدار يستقبل تنبيهات الويب). null إن لم يُعرف الإصدار.
export function appleVersionSupportsPush(userAgent = '') {
  const match = /OS (\d+)[_.](\d+)/.exec(userAgent) || /Version\/(\d+)\.(\d+)/.exec(userAgent);
  if (!match) return null;
  const [major, minor] = [Number(match[1]), Number(match[2])];
  return major > 16 || (major === 16 && minor >= 4);
}

// ماذا نعرض في بطاقة التنبيهات؟
//  'ios-install'  : آيفون من المتصفح ← يجب إضافته للشاشة الرئيسية أولًا
//  'ios-old'      : إصدار iOS أقدم من 16.4
//  'unsupported'  : المتصفح لا يدعم التنبيهات
//  'denied'       : رُفض الإذن ← من إعدادات الجوال
//  'enabled'      : مفعّلة على هذا الجهاز
//  'ready'        : جاهز للتفعيل بضغطة
export function pushState({ appleMobile, standalone, appleSupported, hasPush, permission, subscribed }) {
  if (appleMobile && appleSupported === false) return 'ios-old';
  if (appleMobile && !standalone) return 'ios-install';
  if (!hasPush) return 'unsupported';
  if (permission === 'denied') return 'denied';
  if (permission === 'granted' && subscribed) return 'enabled';
  return 'ready';
}

// المفتاح العام (base64url) ← Uint8Array كما يطلبه pushManager.subscribe.
export function keyBytes(base64url) {
  const base64 = (base64url + '='.repeat((4 - base64url.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  return Uint8Array.from(raw, ch => ch.charCodeAt(0));
}

// اشتراك الجهاز بنفس المفتاح؟ (إن تغيّر المفتاح يُلغى الاشتراك القديم ويُنشأ جديد)
export function sameKey(subscription, base64url) {
  const current = subscription?.options?.applicationServerKey;
  if (!current) return true; // متصفحات لا تكشف المفتاح: نفترض التطابق
  const a = new Uint8Array(current), b = keyBytes(base64url);
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

// كلمات المرور تُكتب أحيانًا بأرقام عربية من لوحة مفاتيح الجوال.
export function englishDigits(value) {
  return String(value).replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x06f0));
}

export function unreadCount(messages) {
  return (messages || []).filter(message => !message.read_at).length;
}
