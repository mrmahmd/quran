// تطبيق المعلم: يستقبل التنبيهات حتى والتطبيق مغلق والشاشة مقفولة، ويفتح الرسالة عند الضغط عليها.
// لا يخزّن صفحات المنصة: كل فتح يأخذ أحدث نسخة من الموقع.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data?.text() }; }
  const title = data.title || 'رسالة من إدارة يسرناه';
  event.waitUntil(Promise.all([
    self.registration.showNotification(title, {
      body: data.body || '',
      icon: 'icons/icon-192.png',
      lang: 'ar', dir: 'rtl',
      tag: data.id ? `message-${data.id}` : undefined,
      renotify: !!data.id,
      requireInteraction: false,
      data: { id: data.id || null },
    }),
    // الصفحة المفتوحة (إن وُجدت) تحدّث صندوق الرسائل فورًا.
    self.clients.matchAll({ type: 'window' }).then(list => list.forEach(client => client.postMessage({ type: 'new-message', id: data.id }))),
  ]));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const id = event.notification.data?.id;
  const target = new URL(id ? `./?open=${id}#messages` : './#messages', self.registration.scope).href;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const open = list.find(client => client.url.startsWith(self.registration.scope));
    if (open) { open.postMessage({ type: 'open-message', id }); return open.focus(); }
    return self.clients.openWindow(target);
  }));
});
