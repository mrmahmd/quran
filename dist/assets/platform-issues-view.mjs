// «مشاكل المنصة» (khairkom-fourth-round.sql).
// Teachers write to technical support from «الدعم الفني» or from a locked student card in round 4 of
// Khairkom; the platform owner (support_inbox capability) answers here. For a Khairkom block the inbox
// shows the earlier nominations next to the teacher's message, so the decision takes one look:
// «فك الحظر» (the student is ready, the teacher is told) or «إبقاء الحظر» with the reason.
// Any open message also offers «فك الحظر عن طلاب هذا المعلم»: the teacher's blocked students in one list,
// tick some or all, one reply names them (platform-issues-bulk-unblock.sql).
import { priorLines, errorMessage } from './khairkom-round-four.mjs?v=2';
import { whatsappNumberFor } from './support-inbox-view.mjs?v=3';

const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const num = new Intl.NumberFormat('ar-EG');
const when = value => value ? new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' }).format(new Date(value)) : '';

export const ISSUE_CATEGORIES = {
  khairkom_block: 'ترشيحات خيركم · طالب محظور',
  khairkom: 'ترشيحات خيركم',
  evaluation: 'التقييم الأسبوعي',
  monthly: 'التقرير الشهري',
  students: 'قائمة الطلاب',
  account: 'الحساب وتسجيل الدخول',
  other: 'مشكلة أخرى',
};
export const STATUS_LABELS = { open: 'بانتظار الرد', resolved: 'تم الحل', rejected: 'تمت المراجعة' };
const DEFAULT_UNBLOCK = 'تمت المراجعة: الطالب لم يُرشَّح من قبل، وأصبح جاهزًا للترشيح الآن في الترشيح الرابع.';
const DEFAULT_KEEP = 'تمت المراجعة: الطالب مُرشَّح بالفعل في ترشيح سابق، لذلك لا يمكن ترشيحه مرة أخرى.';

export function filterIssues(rows, filter) {
  if (filter === 'open') return rows.filter(r => r.status === 'open');
  if (filter === 'khairkom') return rows.filter(r => r.category.startsWith('khairkom'));
  if (filter === 'other') return rows.filter(r => !r.category.startsWith('khairkom'));
  if (filter === 'closed') return rows.filter(r => r.status !== 'open');
  return rows;
}

// The teacher's students from platform_issue_blocked_students: still blocked first, then already unblocked.
export function splitBlocked(list) {
  const rows = Array.isArray(list) ? list : [];
  return { blocked: rows.filter(r => !r.unblocked), unblocked: rows.filter(r => r.unblocked) };
}

export function studentsCount(n) {
  if (n === 1) return 'طالب واحد';
  if (n === 2) return 'طالبين';
  return `${num.format(n)} ${n >= 3 && n <= 10 ? 'طلاب' : 'طالبًا'}`;
}

export function teacherMessage(row) {
  const subject = row.student_name ? ` بخصوص الطالب ${row.student_name}` : '';
  return `السلام عليكم أ. ${row.teacher_name}،\nتم الرد على رسالتك للدعم الفني${subject}:\n${row.reply}\n\nمنصة يسرناه · الدعم الفني`;
}

// ---------- the platform owner's inbox ----------
export function createIssuesInbox({ repo, notify, run, confirm, onCountChange }) {
  let rows = [], filter = 'open', content = null, loadedAt = 0;
  const openCount = () => rows.filter(r => r.status === 'open').length;

  async function load() {
    rows = await repo.platformIssuesInbox() || [];
    loadedAt = Date.now();
    onCountChange?.(openCount());
  }

  async function show(target) {
    content = target;
    if (!rows.length || Date.now() - loadedAt > 15000) {
      content.innerHTML = '<div class="empty-state"><span class="loading-ring"></span><h2>جارٍ تحميل مشاكل المنصة</h2></div>';
      try { await load(); } catch (error) { content.innerHTML = `<div class="empty-state"><h2>تعذر تحميل الرسائل</h2><p>${esc(errorMessage(error))}</p></div>`; return; }
    }
    if (content === target) draw();
  }

  function evidence(row) {
    if (row.category !== 'khairkom_block') return '';
    const prior = row.prior || [];
    const state = row.unblocked ? '<span class="pi-tag ok">✓ الحظر مرفوع</span>' : prior.length ? '<span class="pi-tag warn">🔒 محظور حاليًا</span>' : '<span class="pi-tag ok">لا يوجد ترشيح سابق الآن</span>';
    return `<div class="pi-evidence"><div class="pi-evidence-head"><strong>الطالب: ${esc(row.student_name || 'غير معروف')}</strong>${row.student_class ? ` <bdi dir="ltr">${esc(row.student_class)}</bdi>` : ''} ${state}${row.nominated_now ? ' <span class="pi-tag">مرشح في الرابع</span>' : ''}</div>
      ${prior.length ? `<p>سجلات الترشيح السابقة في المنصة:</p><ul>${priorLines(prior).map(l => `<li>${esc(l)}</li>`).join('')}</ul>` : '<p>لا توجد ترشيحات سابقة مسجلة لهذا الطالب الآن؛ يبدو أن الحظر لم يعد قائمًا.</p>'}</div>`;
  }

  function card(row) {
    const open = row.status === 'open', block = row.category === 'khairkom_block';
    const wa = whatsappNumberFor(row.teacher_phone);
    return `<article class="pi-card is-${row.status} ${block ? 'is-block' : ''}" data-pi-id="${row.id}">
      <header><span class="pi-cat">${esc(ISSUE_CATEGORIES[row.category] || row.category)}</span><span class="pi-status s-${row.status}">${esc(STATUS_LABELS[row.status])}</span><time>${esc(when(row.created_at))}</time></header>
      <div class="pi-from"><span class="pi-avatar" aria-hidden="true">✉</span><div><strong>${esc(row.teacher_name)}</strong><small>${esc(row.ring || '')}${row.period_no ? ` · ترشيح ${num.format(row.period_no)}` : ''}</small></div></div>
      ${evidence(row)}
      <blockquote class="pi-message">${esc(row.message)}</blockquote>
      ${open ? `<div class="pi-answer"><label>الرد للمعلم<textarea data-pi-reply rows="3" maxlength="1000" placeholder="${block ? 'اتركه فارغًا لإرسال الرد الجاهز' : 'اكتب ردك للمعلم'}"></textarea></label>
        <div class="pi-actions">${block ? `<button type="button" class="teal-button" data-pi-decide="unblock">✓ فك الحظر · الطالب جاهز للترشيح</button><button type="button" class="light-button" data-pi-decide="reject">🔒 الطالب مرشح بالفعل · إبقاء الحظر</button>`
          : `<button type="button" class="teal-button" data-pi-decide="resolve">✓ تم الحل · إرسال الرد</button><button type="button" class="light-button" data-pi-decide="reject">تمت المراجعة · إرسال الرد</button>`}
          <button type="button" class="pi-bulk-open" data-pi-bulk>🔓 فك الحظر عن طلاب هذا المعلم</button></div></div>`
        : `<div class="pi-reply"><strong>ردك (${esc(when(row.resolved_at))})</strong><p>${esc(row.reply || '')}</p>${wa ? `<a class="light-button" target="_blank" rel="noopener" href="https://wa.me/${wa}?text=${encodeURIComponent(teacherMessage(row))}">إبلاغ المعلم عبر واتساب</a>` : ''}</div>`}
    </article>`;
  }

  function draw() {
    if (!content) return;
    const counts = { open: openCount(), khairkom: filterIssues(rows, 'khairkom').length, other: filterIssues(rows, 'other').length, closed: filterIssues(rows, 'closed').length, all: rows.length };
    const tab = (id, label) => `<button type="button" class="pi-tab ${filter === id ? 'is-active' : ''}" data-pi-filter="${id}" aria-pressed="${filter === id}">${label}<b>${num.format(counts[id])}</b></button>`;
    const list = filterIssues(rows, filter);
    content.innerHTML = `<div class="pi">
      <div class="section-heading"><div><p class="section-kicker">الدعم الفني</p><h2>مشاكل المنصة</h2><p>رسائل المعلمين للدعم الفني، ومنها بلاغات ترشيحات خيركم. راجع السجل ثم قرّر؛ يصل ردك للمعلم في لوحته فورًا.</p></div><button type="button" class="light-button" data-pi-refresh>↻ تحديث</button></div>
      <div class="pi-tabs" role="group" aria-label="تصفية الرسائل">${tab('open', 'بانتظار الرد')}${tab('khairkom', 'ترشيحات خيركم')}${tab('other', 'مشاكل أخرى')}${tab('closed', 'تم الرد')}${tab('all', 'الكل')}</div>
      ${list.length ? `<div class="pi-list">${list.map(card).join('')}</div>` : `<div class="empty-state"><span class="empty-symbol">✓</span><h2>${filter === 'open' ? 'لا توجد رسائل تنتظر الرد' : 'لا توجد رسائل هنا'}</h2><p>تظهر رسائل المعلمين هنا فور إرسالها.</p></div>`}</div>`;
    content.querySelector('.pi').addEventListener('click', onClick);
  }

  async function onClick(event) {
    const tab = event.target.closest('[data-pi-filter]');
    if (tab) { filter = tab.dataset.piFilter; draw(); return; }
    if (event.target.closest('[data-pi-refresh]')) { await run(async () => { await load(); draw(); }, 'تم تحديث الرسائل.'); return; }
    const bulk = event.target.closest('[data-pi-bulk]');
    if (bulk) { await openBulk(rows.find(r => r.id === Number(bulk.closest('[data-pi-id]').dataset.piId))); return; }
    const decide = event.target.closest('[data-pi-decide]');
    if (!decide) return;
    const cardEl = decide.closest('[data-pi-id]'), id = Number(cardEl.dataset.piId), row = rows.find(r => r.id === id);
    const decision = decide.dataset.piDecide, reply = cardEl.querySelector('[data-pi-reply]').value.trim();
    const block = row.category === 'khairkom_block';
    if (!block && !reply) { notify('اكتب الرد للمعلم أولًا.', true); cardEl.querySelector('[data-pi-reply]').focus(); return; }
    const text = decision === 'unblock'
      ? `سيُرفع الحظر عن ${row.student_name} ويستطيع ${row.teacher_name} ترشيحه في الترشيح الرابع. الرد: «${reply || DEFAULT_UNBLOCK}»`
      : decision === 'reject' && block ? `سيبقى ${row.student_name} محظورًا. الرد: «${reply || DEFAULT_KEEP}»`
      : `سيصل الرد للمعلم: «${reply}»`;
    if (!await confirm(decision === 'unblock' ? 'فك الحظر عن الطالب' : 'إرسال الرد', text, decision === 'unblock' ? 'فك الحظر' : 'إرسال')) return;
    await run(async () => { await repo.resolvePlatformIssue(id, decision, reply); await load(); draw(); },
      decision === 'unblock' ? `✓ تم فك الحظر عن ${row.student_name} وإبلاغ المعلم أنه جاهز للترشيح.` : '✓ تم إرسال الرد للمعلم.');
  }

  // ---------- «فك الحظر عن طلاب هذا المعلم» ----------
  async function openBulk(row) {
    if (!row) return;
    let list = null;
    await run(async () => { list = await repo.platformIssueBlockedStudents(row.id); }, '');
    if (!list) return;
    const { blocked, unblocked } = splitBlocked(list);
    if (!blocked.length) { notify(unblocked.length ? `كل طلاب ${row.teacher_name} المحظورين فُكّ عنهم الحظر من قبل.` : `لا يوجد طلاب محظورون عند ${row.teacher_name}؛ كل طلابه متاحون للترشيح.`); return; }
    const item = (s, done) => `<label class="pi-bulk-row ${done ? 'is-done' : ''}">
        <input type="checkbox" value="${esc(s.student_id)}" ${done ? 'disabled checked' : ''} data-pi-bulk-student>
        <span><span class="pi-bulk-name"><strong>${esc(s.full_name)}</strong>${s.source_class ? ` <bdi dir="ltr">${esc(s.source_class)}</bdi>` : ''}${done ? ' <span class="pi-tag ok">✓ الحظر مرفوع</span>' : ''}</span>
        <small>${esc(priorLines(s.prior || []).join(' · '))}</small></span></label>`;
    const dialog = document.createElement('dialog');
    dialog.className = 'r4-dialog pi-bulk';
    dialog.setAttribute('dir', 'rtl');
    dialog.innerHTML = `<form method="dialog" novalidate>
      <header class="r4-dialog-head"><span class="r4-avatar" aria-hidden="true">🔓</span><div><p>مشاكل المنصة · ترشيحات خيركم</p><h2>فك الحظر عن طلاب ${esc(row.teacher_name)}</h2><small>${esc(row.ring || '')} · المحظورون من الترشيح الرابع: ${esc(studentsCount(blocked.length))}</small></div><button type="button" class="r4-x" data-pi-close aria-label="إغلاق">×</button></header>
      <p class="pi-bulk-hint">راجع كشف الجمعية، ثم حدّد من لم يُختبر فعلًا. بجانب كل طالب أين رُشّح من قبل.</p>
      <label class="pi-bulk-all"><input type="checkbox" data-pi-bulk-all> تحديد الكل (${esc(studentsCount(blocked.length))})</label>
      <div class="pi-bulk-list">${blocked.map(s => item(s, false)).join('')}${unblocked.map(s => item(s, true)).join('')}</div>
      <label class="pi-bulk-reply">الرد للمعلم <small>(اختياري)</small><textarea rows="3" maxlength="1000" data-pi-bulk-reply placeholder="اتركه فارغًا لإرسال رد جاهز بأسماء الطلاب: «تمت المراجعة: فُكّ الحظر عن الطلاب … وأصبحوا جاهزين للترشيح»"></textarea></label>
      <p class="r4-form-error" role="alert"></p>
      <footer class="r4-dialog-foot"><button type="submit" class="r4-save" data-pi-bulk-go disabled>اختر الطلاب أولًا</button><button type="button" class="light-button" data-pi-close>رجوع</button></footer>
    </form>`;
    (content.closest('.dashboard-shell') || document.body).append(dialog);
    dialog.addEventListener('close', () => dialog.remove());
    const boxes = [...dialog.querySelectorAll('[data-pi-bulk-student]:not(:disabled)')];
    const all = dialog.querySelector('[data-pi-bulk-all]'), go = dialog.querySelector('[data-pi-bulk-go]');
    const picked = () => boxes.filter(b => b.checked).map(b => b.value);
    const sync = () => {
      const n = picked().length;
      all.checked = n === boxes.length; all.indeterminate = n > 0 && n < boxes.length;
      go.disabled = !n; go.textContent = n ? `✓ فك الحظر عن ${studentsCount(n)}` : 'اختر الطلاب أولًا';
    };
    dialog.addEventListener('click', event => { if (event.target === dialog || event.target.closest('[data-pi-close]')) dialog.close(); });
    all.addEventListener('change', () => { boxes.forEach(b => { b.checked = all.checked; }); sync(); });
    boxes.forEach(b => b.addEventListener('change', sync));
    dialog.querySelector('form').addEventListener('submit', async event => {
      event.preventDefault();
      const ids = picked();
      if (!ids.length) return;
      go.disabled = true;
      const reply = dialog.querySelector('[data-pi-bulk-reply]').value.trim();
      let done = null;
      await run(async () => {
        try { done = await repo.unblockTeacherStudents(row.id, ids, reply); }
        catch (error) { dialog.querySelector('.r4-form-error').textContent = errorMessage(error); go.disabled = false; return; }
        dialog.close(); await load(); draw();
      }, '');
      if (done) notify(`✓ فُكّ الحظر عن ${studentsCount(Number(done.unblocked) || ids.length)} عند ${row.teacher_name}، ووصله الرد في لوحته.`);
    });
    dialog.showModal();
    sync();
  }

  return { show, refreshCount: async () => { try { onCountChange?.(await repo.platformIssuesOpenCount()); } catch {} } };
}

// ---------- the teacher's «الدعم الفني» page ----------
export function createTeacherSupport({ repo, notify, run, readOnly = false, onUnseenChange }) {
  let rows = [], content = null, ctx = null, loadedFor = '';
  const unseen = () => rows.filter(r => r.status !== 'open' && !r.teacher_seen).length;

  async function load(teacherId) {
    rows = await repo.myPlatformIssues(teacherId) || [];
    loadedFor = teacherId;
  }

  async function show(target, options) {
    content = target; ctx = options;
    content.innerHTML = '<div class="empty-state"><span class="loading-ring"></span><h2>جارٍ تحميل رسائلك</h2></div>';
    try { await load(ctx.teacherId); } catch (error) { content.innerHTML = `<div class="empty-state"><h2>تعذر تحميل الرسائل</h2><p>${esc(errorMessage(error))}</p></div>`; return; }
    const fresh = new Set(rows.filter(r => r.status !== 'open' && !r.teacher_seen).map(r => r.id));
    if (content === target) draw(fresh);
    if (fresh.size && !readOnly && !ctx.acting) { repo.markPlatformIssuesSeen(ctx.teacherId).then(() => { rows.forEach(r => { r.teacher_seen = true; }); onUnseenChange?.(0); }).catch(() => {}); }
  }

  function item(row, fresh) {
    return `<article class="pi-card is-${row.status} ${fresh.has(row.id) ? 'is-new' : ''}">
      <header><span class="pi-cat">${esc(ISSUE_CATEGORIES[row.category] || row.category)}</span><span class="pi-status s-${row.status}">${esc(STATUS_LABELS[row.status])}</span>${fresh.has(row.id) ? '<span class="pi-tag ok">رد جديد</span>' : ''}<time>${esc(when(row.created_at))}</time></header>
      ${row.student_name ? `<p class="pi-student">الطالب: <strong>${esc(row.student_name)}</strong></p>` : ''}
      <blockquote class="pi-message">${esc(row.message)}</blockquote>
      ${row.reply ? `<div class="pi-reply"><strong>رد الدعم الفني · ${esc(when(row.resolved_at))}</strong><p>${esc(row.reply)}</p>${row.category === 'khairkom_block' && row.status === 'resolved' ? '<button type="button" class="teal-button" data-view="khairkom">الذهاب لترشيح الطالب ←</button>' : ''}</div>` : '<p class="pi-wait">⏳ وصلت رسالتك، وستجد الرد هنا.</p>'}
    </article>`;
  }

  function draw(fresh = new Set()) {
    const students = ctx.students || [];
    content.innerHTML = `<div class="pi">
      <div class="section-heading"><div><p class="section-kicker">الدعم الفني</p><h2>واجهتك مشكلة؟ اكتب لنا</h2><p>أرسل المشكلة للدعم الفني للمنصة، وسيصلك الرد هنا. لبلاغ عن طالب محظور في ترشيحات خيركم افتح بطاقة الطالب في «ترشيحات خيركم».</p></div></div>
      ${readOnly ? '' : `<form class="pi-form" novalidate><div class="pi-form-grid"><label>نوع المشكلة<select name="category">${Object.entries(ISSUE_CATEGORIES).filter(([k]) => k !== 'khairkom_block').map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></label>
        <label>الطالب <small>(اختياري)</small><select name="student"><option value="">— لا يخص طالبًا محددًا —</option>${students.map(s => `<option value="${esc(s.id)}">${esc(s.full_name)}</option>`).join('')}</select></label></div>
        <label>اشرح المشكلة<textarea name="message" rows="4" maxlength="1000" required placeholder="اكتب ما حدث بالتفصيل: ماذا فعلت، وما الرسالة التي ظهرت لك."></textarea></label>
        <p class="r4-form-error" role="alert"></p><div class="pi-actions"><button type="submit" class="solid-button">✉ إرسال للدعم الفني</button></div></form>`}
      <h3 class="pi-subtitle">رسائلك السابقة <b>${num.format(rows.length)}</b></h3>
      ${rows.length ? `<div class="pi-list">${rows.map(r => item(r, fresh)).join('')}</div>` : '<p class="r4-empty">لم ترسل أي رسالة بعد.</p>'}</div>`;
    content.querySelector('.pi-form')?.addEventListener('submit', submit);
  }

  async function submit(event) {
    event.preventDefault();
    const form = event.target, data = new FormData(form), error = form.querySelector('.r4-form-error');
    const message = String(data.get('message') || '').trim();
    if (message.length < 5) { error.textContent = 'اكتب وصفًا للمشكلة (٥ أحرف على الأقل).'; return; }
    const button = form.querySelector('[type=submit]'); button.disabled = true;
    await run(async () => {
      try {
        await repo.submitPlatformIssue({ p_teacher: ctx.teacherId, p_category: data.get('category'), p_message: message, p_student: data.get('student') || null, p_term: ctx.termId || null, p_period: null });
        await load(ctx.teacherId); draw();
        notify('✓ وصلت رسالتك للدعم الفني. سيظهر الرد في هذه الصفحة.');
      } catch (e) { error.textContent = errorMessage(e); button.disabled = false; }
    }, '');
  }

  return {
    show,
    async unseenCount(teacherId) { try { await load(teacherId); return unseen(); } catch { return 0; } },
  };
}
