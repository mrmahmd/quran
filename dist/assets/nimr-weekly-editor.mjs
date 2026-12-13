// Mohamed al-Nimr writes his weekly report, sends it to the administration and reads its reply
// (nimr-weekly-report.sql, nimr-weekly-review.sql). The administration's side is nimr-weekly-board.mjs.
import { termWeeks, weekEnd, weekNumber } from './evaluation-model.mjs?v=breaks1';
import { formatSelection, narrativeBlock, narrativeDate, parseNarrative } from './nimr-weekly-model.mjs?v=review1';
import {
  arabicNumber, escapeHtml, formattedText, lastDecision, ownerCanEdit, ownerCanSend, ownerHasNewReply,
  ownerStatusLine, reportStatus, statusMeta, threadEntries, threadMarkup,
} from './nimr-weekly-review-model.mjs?v=1';

const shortDate = date => new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(date + 'T00:00:00Z'));
const today = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);

export function createNimrWeeklyEditor({ repo, author, showPdf, confirm, confirmReload, onRepliesChange = () => {} }) {
  const drafts = new Map();
  const panel = document.createElement('section');
  panel.className = 'narrative-editor';
  panel.innerHTML = `
    <div class="section-heading"><div><p class="section-kicker">مراسلة الإدارة</p><h2>التقرير الأسبوعي</h2>
      <p>اكتب تقرير الأسبوع واحفظه مسودة، ثم أرسله للإدارة. يظهر ردّها هنا فوق التقرير.</p></div></div>
    <nav class="nw-strip" aria-label="أسابيع الفصل" data-narrative-strip></nav>
    <div class="nw-legend" aria-hidden="true"><span data-tone="draft">مسودة</span><span data-tone="submitted">مُرسل</span><span data-tone="returned">يحتاج تعديل</span><span data-tone="accepted">معتمد</span></div>
    <section class="nw-status" data-narrative-status></section>
    <section class="nw-decision" data-narrative-decision hidden></section>
    <div class="narrative-editor-grid">
      <section class="narrative-editor-card" data-narrative-writer>
        <label for="narrative-text">نص التقرير</label>
        <div class="narrative-tools" role="group" aria-label="تنسيق التقرير">
          <button type="button" data-narrative-format="paragraph">فقرة</button>
          <button type="button" data-narrative-format="heading">عنوان</button>
          <button type="button" data-narrative-format="bold"><strong>عريض</strong></button>
          <button type="button" data-narrative-format="bullet">• نقاط</button>
          <button type="button" data-narrative-format="numbered">١. ترقيم</button>
        </div>
        <textarea id="narrative-text" rows="13" maxlength="30000" placeholder="اكتب التقرير هنا…"></textarea>
      </section>
      <section class="narrative-editor-card">
        <h3 data-narrative-preview-title>معاينة النص</h3>
        <div class="narrative-text-preview" aria-live="off"></div>
      </section>
    </div>
    <details class="nw-history" data-narrative-history hidden><summary></summary><div></div></details>
    <div class="narrative-actions">
      <span data-narrative-state role="status"></span>
      <button type="button" class="light-button" data-narrative-reload hidden>جلب المسودة المحفوظة</button>
      <button type="button" class="light-button" data-narrative-pdf>معاينة وتحميل PDF</button>
      <button type="button" class="light-button" data-narrative-save>حفظ المسودة</button>
      <button type="button" class="solid-button nw-send" data-narrative-send>إرسال للإدارة ➤</button>
    </div>`;
  const strip = panel.querySelector('[data-narrative-strip]');
  const statusBox = panel.querySelector('[data-narrative-status]');
  const decisionBox = panel.querySelector('[data-narrative-decision]');
  const history = panel.querySelector('[data-narrative-history]');
  const grid = panel.querySelector('.narrative-editor-grid');
  const field = panel.querySelector('textarea');
  const textPreview = panel.querySelector('.narrative-text-preview');
  const previewTitle = panel.querySelector('[data-narrative-preview-title]');
  const state = panel.querySelector('[data-narrative-state]');
  const save = panel.querySelector('[data-narrative-save]');
  const send = panel.querySelector('[data-narrative-send]');
  const exportPdf = panel.querySelector('[data-narrative-pdf]');
  const reload = panel.querySelector('[data-narrative-reload]');
  const tools = [...panel.querySelectorAll('[data-narrative-format]')];
  let term, weeks = [], week = '', rows = new Map(), messages = [], draft, request = 0, working = false;
  const dirty = item => item && item.body !== item.savedBody;
  const key = () => term.id + '/' + week;
  const row = () => rows.get(week) || null;

  function notice(message, error = false) { state.textContent = message; state.dataset.error = String(error); }
  function idleNotice() {
    if (!draft) return;
    notice(dirty(draft) ? 'تعديلات لم تُحفظ' : '');
  }
  function updateControls() {
    const editable = !!draft && ownerCanEdit(row());
    const disabled = working || !draft;
    const hasText = field.value.trim().length > 0;
    strip.querySelectorAll('button').forEach(button => { button.disabled = working; });
    field.disabled = disabled || !editable;
    tools.forEach(button => { button.disabled = disabled || !editable; });
    save.hidden = !editable;
    save.disabled = disabled || !hasText || !dirty(draft);
    send.hidden = !editable;
    send.disabled = disabled || !hasText;
    send.textContent = reportStatus(row()) === 'returned' ? 'أعد الإرسال للإدارة ➤' : 'إرسال للإدارة ➤';
    exportPdf.disabled = disabled || !hasText;
    reload.disabled = working;
  }
  function showText() {
    textPreview.innerHTML = parseNarrative(field.value).map(block => narrativeBlock(block)).join('')
      || '<p class="narrative-placeholder">هيظهر النص المنسق هنا.</p>';
  }
  function drawStrip() {
    const now = today();
    strip.innerHTML = weeks.map((date, index) => {
      const item = rows.get(date);
      const meta = statusMeta(item);
      const future = date > now;
      return `<button type="button" class="nw-chip" data-week="${date}" data-tone="${meta.tone}" aria-pressed="${date === week}"${future ? ' data-future="true"' : ''}
        aria-label="الأسبوع ${arabicNumber(weekNumber(term, index))} · ${meta.label}">
        <b>الأسبوع ${arabicNumber(weekNumber(term, index))}</b><small>${shortDate(date)}</small>
        <i>${meta.icon} ${meta.short}</i>${item && ownerHasNewReply(item) ? '<em>رد جديد</em>' : ''}</button>`;
    }).join('');
    strip.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }
  function drawStatus() {
    const item = row();
    const meta = statusMeta(item);
    const index = weeks.indexOf(week);
    statusBox.dataset.tone = meta.tone;
    statusBox.innerHTML = `<span class="nw-status-icon" aria-hidden="true">${meta.icon}</span>
      <div><strong>الأسبوع ${arabicNumber(weekNumber(term, index))} · ${meta.label}</strong>
      <small>${escapeHtml(narrativeDate(week))} – ${escapeHtml(narrativeDate(weekEnd(week)))}</small>
      <p>${escapeHtml(ownerStatusLine(item))}</p></div>`;
    const decision = ['accepted', 'returned'].includes(reportStatus(item)) ? lastDecision(messages) : null;
    decisionBox.hidden = !decision;
    if (decision) {
      decisionBox.dataset.kind = decision.kind;
      decisionBox.innerHTML = `<header><span aria-hidden="true">${decision.kind === 'accepted' ? '✓' : '↩'}</span>
        <strong>${decision.kind === 'accepted' ? 'اعتمدت الإدارة تقريرك' : 'رد الإدارة'}</strong></header>
        ${decision.body ? '<div class="nw-decision-body">' + formattedText(decision.body) + '</div>' : '<p class="nw-decision-body">بدون ملاحظات.</p>'}`;
    }
    const entries = threadEntries(messages, { owner: true });
    history.hidden = entries.length < 2;
    history.querySelector('summary').textContent = 'سجل المراسلة (' + arabicNumber(entries.length) + ')';
    history.querySelector('div').innerHTML = threadMarkup(entries);
    const editable = ownerCanEdit(item);
    grid.classList.toggle('nw-locked', !editable);
    panel.querySelector('[data-narrative-writer]').hidden = !editable;
    previewTitle.textContent = editable ? 'معاينة النص' : reportStatus(item) === 'accepted' ? 'التقرير المعتمد' : 'التقرير المُرسل';
  }
  async function loadMessages() {
    messages = [];
    if (!['submitted', 'accepted', 'returned'].includes(reportStatus(row()))) return;
    try { messages = await repo.nimrWeeklyMessages(term.id, week) || []; } catch { messages = []; }
  }
  async function markSeen() {
    const item = row();
    if (!item || !ownerHasNewReply(item)) return;
    try {
      await repo.markNimrWeeklySeen(term.id, week);
      item.owner_seen_at = new Date().toISOString();
      drawStrip();
      onRepliesChange();
    } catch { /* stays marked as new; harmless */ }
  }
  function adopt(saved) {
    const item = { ...(rows.get(week) || {}), ...saved, week_start: week };
    rows.set(week, item);
    return item;
  }
  async function selectWeek(next, force = false) {
    const token = ++request;
    week = next;
    draft = undefined;
    field.value = '';
    reload.hidden = true;
    messages = [];
    drawStrip();
    drawStatus();
    showText();
    updateControls();
    if (!week) { notice('لا توجد أسابيع في الفصل المحدد.'); return; }
    notice('جارٍ تحميل التقرير…');
    try {
      if (force) {
        const fresh = await repo.nimrWeeklyReport(term.id, week);
        if (token !== request) return;
        if (fresh) adopt(fresh); else rows.delete(week);
        drafts.delete(key());
      }
      await loadMessages();
      if (token !== request) return;
      const item = row();
      draft = drafts.get(key()) || { body: item?.body || '', savedBody: item?.body || '', revision: item?.revision || 0 };
      if (!ownerCanEdit(item)) { draft.body = draft.savedBody; }
      drafts.set(key(), draft);
      field.value = draft.body;
      idleNotice();
      void markSeen();
    } catch {
      if (token !== request) return;
      reload.hidden = false;
      notice('تعذر تحميل التقرير. جرّب جلب المسودة مرة أخرى.', true);
    } finally {
      if (token === request) { drawStatus(); showText(); updateControls(); }
    }
  }
  function recordInput() {
    if (!draft) return;
    draft.body = field.value;
    showText();
    idleNotice();
    updateControls();
  }
  async function saveDraft(saving) {
    const saved = await repo.saveNimrWeeklyReport(term.id, week, saving.body, saving.revision);
    if (!saved || saved.body !== saving.body || !Number.isInteger(saved.revision)) throw new Error('changed');
    saving.savedBody = saved.body;
    saving.revision = saved.revision;
    adopt(saved);
    return saved;
  }
  function saveFailure(error) {
    if (error?.code === '23505' || error?.message === 'changed' || error?.code === 'P0002') {
      reload.hidden = false;
      notice('تغيّر التقرير من نافذة أخرى. انسخ نصك قبل جلب المسودة المحفوظة.', true);
    } else if (error?.code === '42501') {
      reload.hidden = false;
      notice('التقرير مُرسل للإدارة ولا يُعدَّل حتى تردّ عليه.', true);
    } else notice('تعذر الحفظ. النص ما زال في المحرر.', true);
  }

  strip.addEventListener('click', async event => {
    const button = event.target.closest('[data-week]');
    if (!button || working || button.dataset.week === week) return;
    await selectWeek(button.dataset.week);
  });
  field.addEventListener('input', recordInput);
  panel.querySelector('.narrative-tools').addEventListener('click', event => {
    const button = event.target.closest('[data-narrative-format]');
    if (!button || !draft || working) return;
    const edit = formatSelection(field.value, field.selectionStart, field.selectionEnd, button.dataset.narrativeFormat);
    if (field.value.length - edit.to + edit.from + edit.text.length > field.maxLength) { notice('بلغ التقرير الحد الأقصى للنص.', true); return; }
    field.setRangeText(edit.text, edit.from, edit.to, 'end');
    field.focus();
    field.setSelectionRange(edit.selectFrom, edit.selectTo);
    recordInput();
  });
  reload.addEventListener('click', async () => {
    if (!dirty(draft) || await confirmReload()) await selectWeek(week, true);
  });
  save.addEventListener('click', async () => {
    if (save.disabled) return;
    const saving = draft;
    working = true; updateControls(); notice('جارٍ حفظ المسودة…');
    try {
      await saveDraft(saving);
      if (draft !== saving) return;
      reload.hidden = true;
      drawStrip(); drawStatus();
      notice('تم حفظ المسودة.');
    } catch (error) { if (draft === saving) saveFailure(error); }
    finally { working = false; updateControls(); }
  });
  send.addEventListener('click', async () => {
    if (send.disabled || !ownerCanEdit(row())) return;
    const again = reportStatus(row()) === 'returned';
    if (!await confirm(again ? 'إعادة إرسال التقرير' : 'إرسال التقرير للإدارة',
      'بعد الإرسال يُقفل التقرير حتى تراجعه الإدارة، ويظهر لك ردّها هنا.', again ? 'أعد الإرسال' : 'إرسال')) return;
    const sending = draft;
    working = true; updateControls(); notice('جارٍ الإرسال…');
    try {
      if (dirty(sending) || !sending.revision) await saveDraft(sending);
      if (!ownerCanSend(row())) throw { code: 'P0002' };
      const sent = await repo.submitNimrWeeklyReport(term.id, week, sending.revision);
      adopt(sent);
      await loadMessages();
      if (draft !== sending) return;
      reload.hidden = true;
      drawStrip(); drawStatus();
      notice('✓ أُرسل التقرير للإدارة.');
    } catch (error) { if (draft === sending) saveFailure(error); }
    finally { working = false; updateControls(); }
  });
  exportPdf.addEventListener('click', async () => {
    if (exportPdf.disabled) return;
    const exporting = draft;
    const item = row();
    const details = { term, week, end: weekEnd(week), weekNumber: weekNumber(term, weeks.indexOf(week)), author: author(),
      approvedAt: reportStatus(item) === 'accepted' ? item.decided_at : null };
    working = true; updateControls(); notice('جارٍ تجهيز ملف PDF…');
    try {
      const { prepareNarrativePdf } = await import('./nimr-weekly-pdf.mjs?v=juzlabels');
      const output = await prepareNarrativePdf(details, exporting.body);
      if (draft !== exporting) return;
      if (panel.isConnected) showPdf(output, 'التقرير-الأسبوعي-' + details.weekNumber + '-' + week + '.pdf');
      idleNotice();
    } catch (error) {
      if (draft !== exporting) return;
      notice(/[؀-ۿ]/u.test(error.message || '') ? error.message : 'تعذر تجهيز ملف PDF. حاول مرة أخرى.', true);
    } finally { working = false; updateControls(); }
  });

  return {
    async show(host, selectedTerm, preferredWeek) {
      if (panel.parentElement !== host) host.replaceChildren(panel);
      if (term?.id === selectedTerm.id) return;
      term = selectedTerm;
      weeks = termWeeks(term);
      rows = new Map();
      strip.innerHTML = '';
      notice('جارٍ تحميل التقارير…');
      try {
        (await repo.nimrWeeklyReports(term.id) || []).forEach(item => rows.set(item.week_start, item));
      } catch { notice('تعذر تحميل حالة التقارير.', true); }
      if (term?.id !== selectedTerm.id) return;
      // Open the newest week with an unread reply, otherwise the selected week.
      const replied = weeks.filter(date => rows.get(date) && ownerHasNewReply(rows.get(date))).pop();
      const now = today();
      const fallback = weeks.filter(date => date <= now).pop() || weeks[0] || '';
      await selectWeek(replied || (weeks.includes(preferredWeek) ? preferredWeek : fallback));
    },
    hasUnsaved: () => [...drafts.values()].some(dirty),
  };
}
