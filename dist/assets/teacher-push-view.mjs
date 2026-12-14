// «🔔 إرسال تنبيه» في «حسابات المعلمين» (teacher-push-notifications.sql والدالة send-teacher-push).
// رسالة من الإدارة تصل تنبيهًا على جوال المعلم (تطبيق dist/app/) وتبقى في صندوق رسائله.

const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const when = value => new Intl.DateTimeFormat('ar-EG', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Riyadh' }).format(new Date(value));
const count = value => new Intl.NumberFormat('ar-EG').format(value);

export const pushTemplates = [
  { title: 'تذكير بالتقييم الأسبوعي', body: 'لم يتم رصد التقييم الأسبوعي لحلقتك حتى الآن. نرجو رصده في المنصة اليوم.' },
  { title: 'تقرير الفترة', body: 'موعد تسليم تقرير الفترة اقترب. نرجو إكماله في المنصة.' },
  { title: 'ترشيحات خيركم', body: 'نرجو مراجعة ترشيحات خيركم لحلقتك في المنصة.' },
  { title: 'تواصل مع الإدارة', body: 'برجاء التواصل مع الإدارة في أقرب وقت.' },
];

// حالة المعلم في القائمة: هل فعّل التنبيهات؟ وهل قرأ آخر رسالة؟
export function pushBadge(status) {
  if (!status) return '';
  const device = status.devices > 0
    ? `<span class="push-badge on">🔔 مفعّلة${status.devices > 1 ? ` على ${count(status.devices)} أجهزة` : ''}</span>`
    : '<span class="push-badge off">🔕 لم يفعّل التنبيهات</span>';
  const last = status.last_sent_at
    ? `<span class="push-badge ${status.last_read_at ? 'read' : 'sent'}">${status.last_read_at ? '👁️ قرأ آخر رسالة' : '✉️ آخر رسالة لم تُقرأ'}</span>` : '';
  return device + last;
}

function historyMarkup(rows) {
  if (!rows.length) return '<p class="accounts-empty">لم تُرسل له رسائل بعد.</p>';
  return `<ul class="push-history">${rows.map(row => `<li><div><strong>${esc(row.title)}</strong><small>${esc(when(row.created_at))}</small></div>
    <span>${row.delivered > 0 ? '✅ وصلت للجوال' : row.devices > 0 ? '⚠️ لم تصل' : '📭 لا جهاز مفعّل'}${row.read_at ? ` · 👁️ قرأها ${esc(when(row.read_at))}` : ''}</span></li>`).join('')}</ul>`;
}

export function openPushDialog({ row, status, repo, onSent }) {
  const dialog = document.createElement('dialog');
  dialog.className = 'confirm-dialog accounts-dialog push-dialog';
  dialog.setAttribute('aria-label', `إرسال تنبيه للأستاذ ${row.full_name}`);
  const enabled = status?.devices > 0;
  dialog.innerHTML = `<h2>🔔 إرسال تنبيه · ${esc(row.full_name)}</h2>
    ${enabled ? '' : '<p class="push-warning">المعلم لم يفعّل التنبيهات على جواله بعد. اطلب منه فتح تطبيق المعلم وتفعيلها، ثم أعد فتح هذه النافذة.</p>'}
    <div class="push-templates">${pushTemplates.map((item, index) => `<button type="button" class="light-button" data-template="${index}">${esc(item.title)}</button>`).join('')}
      <button type="button" class="light-button" data-template="free">رسالة حرة</button></div>
    <label class="accounts-password">العنوان<input data-push-title maxlength="80" value="${esc(pushTemplates[0].title)}"></label>
    <label class="accounts-password">نص الرسالة<textarea data-push-body maxlength="500" rows="4">${esc(pushTemplates[0].body)}</textarea></label>
    <p class="accounts-dialog-error" role="alert" hidden></p>
    <p class="push-result" role="status" hidden></p>
    <div><button type="button" class="light-button" data-cancel>إغلاق</button><button type="button" class="solid-button" data-push-send ${enabled ? '' : 'disabled'}>إرسال التنبيه</button></div>
    <section class="push-history-wrap"><h3>آخر الرسائل</h3><div data-push-history><p class="accounts-empty">جارٍ التحميل…</p></div></section>`;
  document.body.append(dialog);
  const $ = selector => dialog.querySelector(selector);
  const loadHistory = async () => {
    try { $('[data-push-history]').innerHTML = historyMarkup(await repo.teacherPushHistory(row.username) || []); }
    catch { $('[data-push-history]').innerHTML = '<p class="accounts-empty">تعذّر تحميل السجل.</p>'; }
  };
  const close = () => { dialog.close(); dialog.remove(); };
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  dialog.addEventListener('click', async event => {
    if (event.target.closest('[data-cancel]')) { close(); return; }
    const template = event.target.closest('[data-template]');
    if (template) {
      const item = pushTemplates[Number(template.dataset.template)];
      $('[data-push-title]').value = item ? item.title : 'رسالة من الإدارة';
      $('[data-push-body]').value = item ? item.body : '';
      $('[data-push-body]').focus();
      return;
    }
    const send = event.target.closest('[data-push-send]');
    if (!send) return;
    const title = $('[data-push-title]').value.trim(), body = $('[data-push-body]').value.trim();
    const error = $('.accounts-dialog-error'), result = $('.push-result');
    error.hidden = true; result.hidden = true;
    if (!title || !body) { error.textContent = 'اكتب العنوان ونص الرسالة.'; error.hidden = false; return; }
    send.disabled = true; send.textContent = 'جارٍ الإرسال…';
    try {
      const sent = await repo.sendTeacherPush(row.username, title, body);
      result.textContent = sent.delivered > 0
        ? `✅ وصل التنبيه إلى ${sent.delivered > 1 ? `${count(sent.delivered)} أجهزة` : 'جواله'}. ستظهر «👁️ قرأها» عندما يفتح الرسالة.`
        : '⚠️ حُفظت الرسالة في صندوقه، لكن التنبيه لم يصل لأي جهاز. اطلب منه فتح التطبيق وتفعيل التنبيهات من جديد.';
      result.hidden = false;
      await loadHistory();
      onSent?.();
    } catch (failure) {
      error.textContent = failure?.message || 'تعذّر إرسال التنبيه.'; error.hidden = false;
    } finally { send.disabled = !enabled; send.textContent = 'إرسال التنبيه'; }
  });
  dialog.showModal();
  loadHistory();
}
