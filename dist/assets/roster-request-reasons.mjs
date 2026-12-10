// Reasons for "حذف من الحلقة" requests, and the administrator's choice of a new ring
// when the reason is "انتقل لحلقة أخرى". The database (supabase/roster-request-reasons.sql) enforces both.
export const ARCHIVE_ONLY = '__archive__';
export const REMOVAL_REASONS = {
  other_ring: 'انتقل لحلقة أخرى',
  left_school: 'ترك المدرسة',
  mistake: 'مسجّل بالخطأ أو مكرر',
  other: 'سبب آخر',
};
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

/** Checks the teacher's answer. Returns an Arabic problem, or '' when it can be sent. */
export function reasonProblem(reason, note) {
  if (!REMOVAL_REASONS[reason]) return 'اختر سبب حذف الطالب.';
  const text = String(note || '').trim();
  if (reason === 'other' && !text) return 'اكتب سبب حذف الطالب.';
  if (text.length > 300) return 'السبب أطول من ٣٠٠ حرف.';
  return '';
}

/** One line for any card: «السبب: …» plus the teacher's note. */
export function reasonText(req) {
  if (req?.kind !== 'archive' || !req.reason) return '';
  const note = String(req.reason_note || '').trim();
  return REMOVAL_REASONS[req.reason] + (note ? ` — ${note}` : '');
}

export const teacherLabel = t => `${t.full_name}${t.class_name ? ` · ${t.class_name}` : ''}`;

/** The administrator's choice for a pending "moved to another ring" request: a username, ARCHIVE_ONLY or ''. */
export function transferDecision(req, choice) {
  if (req?.kind !== 'archive' || req.reason !== 'other_ring') return { transferTo: null, archiveOnly: false, missing: false };
  if (choice === ARCHIVE_ONLY) return { transferTo: null, archiveOnly: true, missing: false };
  if (choice) return { transferTo: choice, archiveOnly: false, missing: false };
  return { transferTo: null, archiveOnly: false, missing: true };
}

/** HTML inside a request card: the reason, and for the administrator the ring picker. */
export function reasonBlock(req, { teachers = [], decide = false, choice = '' } = {}) {
  const text = reasonText(req);
  if (!text && !(req?.kind === 'archive' && decide && req.status === 'pending')) return '';
  let html = text
    ? `<p class="roster-reason"><b>سبب الحذف:</b> ${esc(text)}</p>`
    : (req.kind === 'archive' ? '<p class="roster-reason roster-reason-missing">أُرسل قبل إضافة سبب الحذف؛ تُنفّذ الموافقة حذفًا من الحلقة.</p>' : '');
  if (req.status === 'approved' && req.transfer_to) {
    const t = teachers.find(row => row.username === req.transfer_to);
    html += `<p class="roster-transfer-done">نُقل إلى حلقة ${esc(t ? teacherLabel(t) : req.transfer_to)}</p>`;
  }
  if (decide && req.status === 'pending' && req.reason === 'other_ring') {
    const options = teachers.filter(t => t.username !== req.teacher_username)
      .map(t => `<option value="${esc(t.username)}" ${choice === t.username ? 'selected' : ''}>${esc(teacherLabel(t))}</option>`).join('');
    html += `<label class="roster-transfer-pick">نضيفه في حلقة أي معلم؟<select data-roster-transfer><option value="">— اختر الحلقة الجديدة —</option>${options}<option value="${ARCHIVE_ONLY}" ${choice === ARCHIVE_ONLY ? 'selected' : ''}>حذف فقط بدون نقل</option></select><small>النقل يحفظ إنجاز الطالب عند معلمه الحالي، ويعرض تقريره لولي الأمر رحلته كاملة.</small></label>`;
  }
  return html;
}

/** Opens a dialog that asks the teacher for the reason. Resolves {reason, note} or null when cancelled. */
export function askRemovalReason(host, studentName) {
  const dialog = document.createElement('dialog');
  dialog.className = 'confirm-dialog roster-reason-dialog';
  dialog.innerHTML = `<form method="dialog" novalidate><h2>طلب حذف ${esc(studentName)}</h2><p>لماذا يُحذف الطالب من حلقتك؟ يظهر السبب للإدارة مع الطلب، ولا يتغير شيء قبل موافقتها.</p>
    <fieldset class="roster-reason-options"><legend>سبب الحذف</legend>${Object.entries(REMOVAL_REASONS).map(([key, label]) => `<label><input type="radio" name="reason" value="${key}"> ${label}</label>`).join('')}</fieldset>
    <label class="roster-reason-note"><span data-note-label>ملاحظة (اختياري)</span><textarea name="note" rows="2" maxlength="300"></textarea></label>
    <p class="roster-reason-error" role="alert" hidden></p>
    <div><button type="button" class="light-button" data-answer="cancel">العودة</button><button type="submit" class="solid-button" data-answer="send">إرسال الطلب للإدارة</button></div></form>`;
  host.append(dialog);
  const form = dialog.querySelector('form'), error = dialog.querySelector('.roster-reason-error');
  const noteLabel = dialog.querySelector('[data-note-label]'), note = form.elements.note;
  const hints = { other_ring: 'اسم المعلم أو الحلقة الجديدة إن كنت تعرفه (اختياري)', left_school: 'ملاحظة (اختياري)', mistake: 'ملاحظة (اختياري)، مثل اسم السجل المكرر', other: 'اكتب السبب (مطلوب)' };
  form.addEventListener('change', () => { noteLabel.textContent = hints[form.elements.reason.value] || 'ملاحظة (اختياري)'; error.hidden = true; });
  return new Promise(resolve => {
    const finish = answer => { dialog.close(); dialog.remove(); resolve(answer); };
    dialog.addEventListener('cancel', event => { event.preventDefault(); finish(null); });
    dialog.querySelector('[data-answer="cancel"]').addEventListener('click', () => finish(null));
    form.addEventListener('submit', event => {
      event.preventDefault();
      const reason = form.elements.reason.value, text = note.value.trim(), problem = reasonProblem(reason, text);
      if (problem) { error.textContent = problem; error.hidden = false; (reason ? note : form.querySelector('input[name=reason]')).focus(); return; }
      finish({ reason, note: text });
    });
    dialog.showModal();
  });
}
