// The administration reviews Mohamed al-Nimr's weekly reports (nimr-weekly-review.sql): a board of
// colored cards per week, a reader with the exchange, and approve / reply. His side: nimr-weekly-editor.mjs.
import { termWeeks, weekEnd, weekNumber } from './evaluation-model.mjs?v=breaks1';
import { formatSelection, narrativeDate, parseNarrative, narrativeBlock } from './nimr-weekly-model.mjs?v=review1';
import {
  adminIsNew, arabicNumber, boardCards, boardCounts, boardFilters, defaultFilter, escapeHtml, excerpt, filterCards,
  formattedText, reportMoment, reportStatuses, threadEntries, threadMarkup, wordCount,
} from './nimr-weekly-review-model.mjs?v=1';

const today = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
const missing = { label: 'لم يُرسل بعد', short: 'لم يُرسل', tone: 'missing', icon: '…' };
const metaOf = status => reportStatuses[status] || missing;

export function createNimrWeeklyBoard({ repo, readOnly = false, author, showPdf, confirm, onWaitingChange = () => {} }) {
  const panel = document.createElement('section');
  panel.className = 'nw-board';
  let term, weeks = [], rows = [], cards = [], filter = '', opened = null, messages = [], composer = null, working = false, request = 0;

  const numberAt = week => weekNumber(term, weeks.indexOf(week));
  const dates = week => escapeHtml(narrativeDate(week)) + ' – ' + escapeHtml(narrativeDate(weekEnd(week)));

  function rebuild() {
    cards = boardCards(weeks, rows, { today: today(), weekNumberAt: index => weekNumber(term, index) });
  }
  function drawBoard() {
    const counts = boardCounts(cards);
    if (!filter) filter = defaultFilter(counts);
    const list = filterCards(cards, filter);
    const emptyText = { submitted: 'لا توجد تقارير بانتظار المراجعة 🎉', returned: 'لا توجد تقارير مُعادة للتعديل.', accepted: 'لم يُعتمد أي تقرير بعد.', all: 'لا توجد أسابيع في هذا الفصل بعد.' }[filter];
    panel.innerHTML = `<div class="section-heading"><div><p class="section-kicker">مراسلات المعلم</p><h2>التقرير الأسبوعي · ${escapeHtml(author())}</h2>
      <p>${readOnly ? 'اطّلع على التقارير المرسلة وردود الإدارة.' : 'افتح التقرير لتقرأه، ثم اعتمده أو ردّ عليه بطلب تعديل. يظهر ردّك عنده مباشرة.'}</p></div></div>
      <div class="nw-summary">
        <div data-tone="submitted"><b>${arabicNumber(counts.submitted)}</b><span>بانتظار المراجعة${counts.fresh ? ` · <em>${arabicNumber(counts.fresh)} جديد</em>` : ''}</span></div>
        <div data-tone="returned"><b>${arabicNumber(counts.returned)}</b><span>عند المعلم للتعديل</span></div>
        <div data-tone="accepted"><b>${arabicNumber(counts.accepted)}</b><span>معتمد</span></div>
        <div data-tone="missing"><b>${arabicNumber(counts.missing)}</b><span>أسابيع لم يُرسل تقريرها</span></div>
      </div>
      <div class="nw-filters" role="tablist" aria-label="تصفية التقارير">${boardFilters.map(item => `<button type="button" role="tab" data-filter="${item.id}" aria-selected="${item.id === filter}">${item.label}<b>${arabicNumber(counts[item.id])}</b></button>`).join('')}</div>
      <div class="nw-cards">${list.map(card => {
        const meta = metaOf(card.status);
        const fresh = card.row && adminIsNew(card.row);
        return `<button type="button" class="nw-card" data-tone="${meta.tone}" data-open="${card.week}"${card.row ? '' : ' disabled'}>
          <span class="nw-card-ribbon">${meta.icon} ${meta.label}${fresh ? '<em>جديد</em>' : ''}</span>
          <strong>الأسبوع ${arabicNumber(card.number)}</strong>
          <small>${dates(card.week)}</small>
          <p>${card.row ? escapeHtml(excerpt(card.row.body)) : 'لم يُرسل المعلم تقرير هذا الأسبوع بعد.'}</p>
          ${card.row ? `<footer><span>أُرسل ${escapeHtml(reportMoment(card.row.submitted_at))}</span><span>${arabicNumber(wordCount(card.row.body))} كلمة</span></footer>` : ''}
        </button>`;
      }).join('') || `<p class="nw-empty">${emptyText}</p>`}</div>`;
  }

  function drawReader(notice = '', error = false) {
    const row = rows.find(item => item.week_start === opened);
    if (!row) { opened = null; drawBoard(); return; }
    const meta = metaOf(row.status);
    const entries = threadEntries(messages);
    const canReview = !readOnly && row.status === 'submitted';
    panel.innerHTML = `<button type="button" class="light-button nw-back" data-back>→ كل التقارير</button>
      <article class="nw-reader" data-tone="${meta.tone}">
        <header class="nw-reader-head"><span class="nw-card-ribbon">${meta.icon} ${meta.label}</span>
          <div><h2>الأسبوع ${arabicNumber(numberAt(row.week_start))}</h2><small>${dates(row.week_start)} · إعداد ${escapeHtml(author())}</small></div>
          <div class="nw-reader-facts"><span>أُرسل ${escapeHtml(reportMoment(row.submitted_at))}</span><span>${arabicNumber(wordCount(row.body))} كلمة</span>
          <button type="button" class="light-button" data-pdf>تحميل PDF</button></div>
        </header>
        <div class="nw-paper narrative-text-preview">${formattedText(row.body)}</div>
      </article>
      ${entries.length ? `<section class="nw-thread"><h3>سجل المراسلة</h3>${threadMarkup(entries)}</section>` : ''}
      <section class="nw-review"${canReview ? '' : ' hidden'}>
        <h3>قرار الإدارة</h3>
        <div class="nw-review-choices" ${composer ? 'hidden' : ''}>
          <button type="button" class="nw-approve" data-compose="accepted"><span aria-hidden="true">✓</span><b>اعتماد التقرير</b><small>مع ملاحظة قصيرة لو حبيت</small></button>
          <button type="button" class="nw-return" data-compose="returned"><span aria-hidden="true">↩</span><b>رد / طلب تعديل</b><small>يُفتح التقرير للمعلم ليعدّله ويعيد إرساله</small></button>
        </div>
        ${composer ? composerMarkup() : ''}
      </section>
      <p class="nw-notice" role="status" data-error="${error}">${escapeHtml(notice)}</p>`;
    if (composer) {
      const field = panel.querySelector('[data-reply]');
      field.value = composer.text;
      field.focus();
      drawReplyPreview();
    }
  }
  function composerMarkup() {
    const accept = composer.decision === 'accepted';
    return `<div class="nw-composer" data-decision="${composer.decision}">
      <label for="nw-reply">${accept ? 'ملاحظة مع الاعتماد (اختياري)' : 'ردّ الإدارة على المعلم'}</label>
      ${accept ? '' : `<div class="narrative-tools" role="group" aria-label="تنسيق الرد">
        <button type="button" data-format="paragraph">فقرة</button><button type="button" data-format="bold"><strong>عريض</strong></button>
        <button type="button" data-format="bullet">• نقاط</button><button type="button" data-format="numbered">١. ترقيم</button></div>`}
      <textarea id="nw-reply" data-reply rows="${accept ? 3 : 7}" maxlength="5000" placeholder="${accept ? 'مثال: تقرير ممتاز، جزاك الله خيرًا' : 'اكتب ملاحظاتك وما تحب يتعدّل في التقرير…'}"></textarea>
      ${accept ? '' : '<div class="nw-reply-preview narrative-text-preview" aria-live="off"></div>'}
      <div class="nw-composer-actions"><button type="button" class="light-button" data-cancel>إلغاء</button>
      <button type="button" class="solid-button" data-submit-review>${accept ? '✓ اعتماد التقرير' : 'إرسال الرد ↩'}</button></div></div>`;
  }
  function drawReplyPreview() {
    const box = panel.querySelector('.nw-reply-preview');
    if (box) box.innerHTML = parseNarrative(composer.text).map(block => narrativeBlock(block)).join('') || '<p class="narrative-placeholder">هيظهر ردّك المنسق هنا.</p>';
    const submit = panel.querySelector('[data-submit-review]');
    if (submit) submit.disabled = working || (composer.decision === 'returned' && !composer.text.trim());
  }

  async function openReport(week) {
    const token = ++request;
    opened = week; composer = null; messages = [];
    panel.innerHTML = '<p class="nw-empty">جارٍ فتح التقرير…</p>';
    try { messages = await repo.nimrWeeklyMessages(term.id, week) || []; } catch { messages = []; }
    if (token !== request) return;
    drawReader();
    panel.scrollIntoView({ block: 'start', behavior: 'smooth' });
    const row = rows.find(item => item.week_start === week);
    if (!readOnly && row && adminIsNew(row)) {
      try { await repo.markNimrWeeklySeen(term.id, week); row.seen_at = new Date().toISOString(); } catch { /* stays new */ }
    }
  }
  async function refresh() {
    rows = await repo.nimrWeeklyReports(term.id) || [];
    rebuild();
    onWaitingChange();
  }
  async function submitReview() {
    const row = rows.find(item => item.week_start === opened);
    if (!row || !composer || working) return;
    const { decision, text } = composer;
    if (decision === 'returned' && !text.trim()) return;
    if (!await confirm(decision === 'accepted' ? 'اعتماد التقرير' : 'إرسال الرد للمعلم',
      decision === 'accepted' ? 'سيظهر للمعلم أن تقريره معتمد.' : 'سيُفتح التقرير للمعلم ليعدّله ويعيد إرساله، ويظهر له ردّك.',
      decision === 'accepted' ? 'اعتماد' : 'إرسال')) return;
    working = true; drawReplyPreview();
    try {
      await repo.reviewNimrWeeklyReport(term.id, opened, row.revision, decision, text.trim());
      composer = null;
      await refresh();
      messages = await repo.nimrWeeklyMessages(term.id, opened) || [];
      working = false;
      drawReader(decision === 'accepted' ? '✓ تم اعتماد التقرير.' : '✓ أُرسل ردّك للمعلم.');
    } catch (error) {
      working = false;
      const message = error?.code === 'P0002' ? 'تغيّر التقرير أو رُوجع من نافذة أخرى. ارجع لكل التقارير وافتحه من جديد.'
        : error?.code === '42501' ? 'هذا الحساب لا يملك مراجعة التقارير.' : 'تعذر الإرسال. ردّك ما زال في المحرر.';
      drawReader(message, true);
    }
  }

  panel.addEventListener('click', async event => {
    const target = event.target;
    const tab = target.closest('[data-filter]');
    if (tab) { filter = tab.dataset.filter; drawBoard(); return; }
    const card = target.closest('[data-open]');
    if (card) { await openReport(card.dataset.open); return; }
    if (target.closest('[data-back]')) {
      if (composer?.text.trim() && !await confirm('رد لم يُرسل', 'هل تريد الرجوع وترك الرد غير المرسل؟', 'رجوع')) return;
      opened = null; composer = null; drawBoard(); return;
    }
    const compose = target.closest('[data-compose]');
    if (compose) { composer = { decision: compose.dataset.compose, text: '' }; drawReader(); return; }
    if (target.closest('[data-cancel]')) { composer = null; drawReader(); return; }
    if (target.closest('[data-submit-review]')) { await submitReview(); return; }
    const format = target.closest('[data-format]');
    if (format && composer) {
      const field = panel.querySelector('[data-reply]');
      const edit = formatSelection(field.value, field.selectionStart, field.selectionEnd, format.dataset.format);
      field.setRangeText(edit.text, edit.from, edit.to, 'end');
      field.focus();
      field.setSelectionRange(edit.selectFrom, edit.selectTo);
      composer.text = field.value; drawReplyPreview(); return;
    }
    if (target.closest('[data-pdf]')) {
      const row = rows.find(item => item.week_start === opened);
      if (!row || working) return;
      working = true; target.disabled = true;
      try {
        const { prepareNarrativePdf } = await import('./nimr-weekly-pdf.mjs?v=juzlabels');
        const output = await prepareNarrativePdf({ term, week: row.week_start, end: weekEnd(row.week_start), weekNumber: numberAt(row.week_start), author: author(),
          approvedAt: row.status === 'accepted' ? row.decided_at : null }, row.body);
        if (panel.isConnected) showPdf(output, 'التقرير-الأسبوعي-' + numberAt(row.week_start) + '-' + row.week_start + '.pdf');
      } catch { drawReader('تعذر تجهيز ملف PDF. حاول مرة أخرى.', true); }
      finally { working = false; target.disabled = false; }
    }
  });
  panel.addEventListener('input', event => {
    if (!event.target.matches('[data-reply]') || !composer) return;
    composer.text = event.target.value; drawReplyPreview();
  });

  return {
    async show(host, selectedTerm) {
      if (panel.parentElement !== host) host.replaceChildren(panel);
      if (term?.id === selectedTerm.id && opened) return;
      if (term?.id !== selectedTerm.id) {
        term = selectedTerm; weeks = termWeeks(term); filter = ''; opened = null; composer = null;
        panel.innerHTML = '<p class="nw-empty">جارٍ تحميل التقارير…</p>';
      }
      try { await refresh(); } catch { panel.innerHTML = '<p class="nw-empty" data-error="true">تعذر تحميل التقارير. حدّث الصفحة وحاول مرة أخرى.</p>'; return; }
      if (term?.id === selectedTerm.id) drawBoard();
    },
    hasUnsaved: () => !!composer?.text.trim(),
  };
}
