// «الترشيح الرابع» لجمعية خيركم — لوحة المعلم (khairkom-fourth-round.sql).
// The teacher sees every student of the ring as a card. A free student opens a sheet: nomination type,
// identity number (checked live against earlier rounds) and the juz by their names (عمّ، تبارك …).
// A student nominated in round 1, 2 or 3 is locked; the teacher can report a mistake to technical support,
// and the card follows the report: pending → block lifted («جاهز للترشيح») or confirmed.
// The database enforces the same rule on save; this view only makes it visible early.
import { juzName, juzSurahs, formatTestParts, normalizeIdentityNumber, validIdentityNumber, validTestParts, nominationRoundLabels } from './khairkom-model.mjs?v=nasfirst';
import { levelGridMarkup, levelLabel, levelName, openLevelDialog, validLevel } from './khairkom-levels.mjs?v=1';

const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const num = new Intl.NumberFormat('ar-EG');
const when = value => value ? new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' }).format(new Date(value)) : '';
const NAS_DUHA = 31;
const STALE_MS = 30000;
const QUICK = [
  { label: 'عمّ فقط', parts: [30] },
  { label: 'تبارك وعمّ', parts: [29, 30] },
  { label: 'آخر ٣ أجزاء', parts: [28, 29, 30] },
  { label: 'آخر ٥ أجزاء', parts: [26, 27, 28, 29, 30] },
];

export function errorMessage(error) {
  if (error?.message && /[؀-ۿ]/.test(error.message)) return error.message;
  return 'تعذر الاتصال بقاعدة البيانات. أعد المحاولة؛ لم تُحفظ التغييرات.';
}

// One line per earlier nomination: «الترشيح الثاني · أ. فلان (5A) · حفظ».
export function priorLines(prior = []) {
  return prior.map(row => {
    const kind = row.kind === 'recitation' ? 'تحسين تلاوة' : 'حفظ';
    const how = row.how === 'identity' ? ' · بنفس رقم الهوية' : '';
    return `${nominationRoundLabels[row.period_no] || 'ترشيح سابق'} · ${row.teacher_name || ''}${row.ring ? ` (\u2068${row.ring}\u2069)` : ''} · ${kind}${how}`;
  });
}

export function roundsText(prior = []) {
  const rounds = [...new Set(prior.map(row => row.period_no))].sort((a, b) => a - b).map(p => nominationRoundLabels[p]);
  return rounds.length > 1 ? rounds.slice(0, -1).join('، ') + ' و' + rounds.at(-1) : rounds[0] || '';
}

// chosen | available | previous | unknown
// Round 4 is open to every student (khairkom-fourth-round-open.sql): an earlier nomination is shown, never a lock.
export function studentState(info, chosen) {
  if (chosen) return 'chosen';
  if (!info) return 'unknown';
  if (info.prior?.length) return 'previous';
  return 'available';
}

// Arabic counting: اختيار واحد، اختياران، ٣–١٠ اختيارات، ١١+ اختيارًا.
export function choicesText(n) {
  return n === 1 ? 'اختيار واحد' : n === 2 ? 'اختياران' : `${num.format(n)} ${n <= 10 ? 'اختيارات' : 'اختيارًا'}`;
}

// مرشح واحد، مرشحان، ٣–١٠ مرشحين، ١١+ مرشحًا.
export function nomineesText(n) {
  return n === 1 ? 'مرشح واحد' : n === 2 ? 'مرشحان' : `${num.format(n)} ${n <= 10 ? 'مرشحين' : 'مرشحًا'}`;
}

export function initials(name) {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean);
  return (words[0]?.[0] || '؟') + (words[1]?.[0] || '');
}

export function draftRows(draft) {
  return [...draft].map(([student_id, row]) => ({
    student_id,
    nomination_type: row.type,
    test_parts: row.type === 'recitation' ? [] : [...row.parts].sort((a, b) => a - b),
    identity_number: normalizeIdentityNumber(row.identity),
    ...(row.type === 'recitation' ? { recitation_level: validLevel(row.level) ? row.level : null } : {}),
  }));
}

export function draftProblems(draft, names = new Map()) {
  const problems = [];
  for (const row of draftRows(draft)) {
    const name = names.get(row.student_id) || 'طالب';
    if (!validIdentityNumber(row.identity_number)) problems.push({ id: row.student_id, text: `اكتب رقم هوية صحيحًا للطالب ${name}` });
    else if (row.nomination_type !== 'recitation' && !validTestParts(row.test_parts, 4)) problems.push({ id: row.student_id, text: `اختر جزءًا واحدًا على الأقل للطالب ${name}` });
    else if (row.nomination_type === 'recitation' && !validLevel(row.recitation_level)) problems.push({ id: row.student_id, text: `اختر مستوى تحسين التلاوة للطالب ${name}` });
  }
  return problems;
}

const stateBadge = {
  chosen: ['◆', 'مُرشَّح في الترشيح الرابع'],
  available: ['○', 'متاح للترشيح'],
  previous: ['○', 'متاح · رُشِّح في ترشيح سابق'],
  unknown: ['○', 'اضغط للترشيح'],
};

export function createRoundFour({ repo, notify, run, confirm }) {
  let ctx = null, key = '', status = new Map(), statusAt = 0, statusError = false;
  let draft = new Map(), baseline = '', filter = 'all', query = '', receipt = null, content = null, saving = false;

  const snapshot = () => JSON.stringify(draftRows(draft).sort((a, b) => a.student_id.localeCompare(b.student_id)));
  const hasUnsaved = () => !!ctx && snapshot() !== baseline;
  const editable = () => !!ctx && ctx.open && !ctx.readOnly;
  // «استكمال مستوى التلاوة»: round 4 closed, the administration opened the level window.
  const levelWindow = () => !!ctx && !ctx.open && ctx.levelsOpen && !ctx.readOnly;
  const savedRecitation = () => ctx.saved.rows.filter(r => r.teacher_username === ctx.teacherId && !r.external && Array.isArray(r.test_parts) && r.test_parts.length === 0);
  const names = () => new Map(ctx.students.map(s => [s.id, s.full_name]));

  function resetDraft() {
    draft = new Map();
    for (const row of ctx.saved.rows.filter(r => r.teacher_username === ctx.teacherId && !r.external)) {
      draft.set(row.student_id, {
        type: Array.isArray(row.test_parts) && row.test_parts.length === 0 ? 'recitation' : 'memorization',
        parts: new Set(row.test_parts || []),
        identity: row.identity_number || '',
        level: validLevel(row.recitation_level) ? row.recitation_level : null,
      });
    }
    baseline = snapshot();
  }

  async function loadStatus(force = false) {
    if (!force && Date.now() - statusAt < STALE_MS) return;
    try {
      const rows = await repo.khairkomRoundFourStatus(ctx.termId, ctx.teacherId);
      status = new Map((rows || []).map(row => [row.student_id, row]));
      statusAt = Date.now(); statusError = false;
    } catch { statusError = true; }
  }

  async function show(target, options) {
    content = target;
    const nextKey = `${options.termId}|${options.teacherId}`;
    const keepDraft = nextKey === key && hasUnsaved();
    ctx = options;
    if (nextKey !== key) { key = nextKey; status = new Map(); statusAt = 0; receipt = null; }
    if (!keepDraft) resetDraft();
    draw(true);
    await loadStatus();
    if (content === target && ctx === options) draw();
  }

  function counts() {
    const all = ctx.students.map(s => studentState(status.get(s.id), draft.has(s.id)));
    const c = k => all.filter(x => x === k).length;
    return { chosen: c('chosen'), free: c('available') + c('previous') + c('unknown'), previous: c('previous') };
  }

  function visibleStudents() {
    const q = query.trim();
    return ctx.students.filter(s => {
      if (q && !s.full_name.includes(q)) return false;
      const state = studentState(status.get(s.id), draft.has(s.id));
      if (filter === 'chosen') return state === 'chosen';
      if (filter === 'free') return ['available', 'previous', 'unknown'].includes(state);
      if (filter === 'previous') return state === 'previous';
      return true;
    });
  }

  function card(student) {
    const info = status.get(student.id), row = draft.get(student.id);
    const state = studentState(info, !!row);
    const [icon, label] = stateBadge[state];
    let detail = '', warn = false;
    if (state === 'chosen') {
      warn = row.type === 'recitation' ? !validLevel(row.level) : !row.parts.size;
      detail = row.type === 'recitation' ? (warn ? 'تحسين التلاوة · ⚠ لم يُحدَّد المستوى' : `تحسين التلاوة · ${levelLabel(row.level)}`) : warn ? 'لم تُحدَّد الأجزاء بعد' : formatTestParts([...row.parts], 4);
    } else if (state === 'previous') detail = `${roundsText(info.prior)} · ${info.prior[0]?.teacher_name || ''}`;
    const action = state === 'chosen' ? (editable() ? 'تعديل ←' : levelWindow() && row.type === 'recitation' ? (validLevel(row.level) ? 'تغيير المستوى ←' : 'حدّد المستوى ←') : 'عرض ←') : (editable() ? 'رشّح ←' : '');
    return `<button type="button" class="r4-card is-${state}" data-r4-student="${esc(student.id)}" aria-label="${esc(student.full_name)} — ${esc(label)}">
      <span class="r4-avatar" aria-hidden="true">${esc(initials(student.full_name))}</span>
      <span class="r4-card-body"><strong>${esc(student.full_name)}</strong><small><bdi dir="ltr">${esc(student.source_class || ctx.className || '')}</bdi></small>
        <span class="r4-badge"><i aria-hidden="true">${icon}</i>${esc(label)}</span>${detail ? `<span class="r4-detail ${warn ? 'is-warn' : ''}">${esc(detail)}</span>` : ''}</span>
      ${action ? `<span class="r4-card-action">${action}</span>` : ''}</button>`;
  }

  function levelBanner() {
    const rows = savedRecitation();
    if (!rows.length) return '<p class="r4-alert is-info">الترشيح الرابع مغلق حاليًا. لا يوجد في حلقتك مرشحون لتحسين التلاوة، فلا يلزمك شيء.</p>';
    const missing = rows.filter(r => !validLevel(r.recitation_level)).length;
    const studentName = new Map(ctx.students.map(s => [s.id, s.full_name]));
    return `<section class="lv-banner ${missing ? '' : 'is-done'}" aria-live="polite">
      <h3>${missing ? `🎙 حدّد مستوى تحسين التلاوة لـ ${missing === 1 ? 'طالب واحد' : missing === 2 ? 'طالبين' : `${num.format(missing)} ${missing <= 10 ? 'طلاب' : 'طالبًا'}`}` : '✓ اكتملت مستويات التلاوة لطلابك'}</h3>
      <p>طلبت جمعية خيركم مستوى من مسار «تحسين التلاوة» (من ١ إلى ١٤) لكل طالب مرشح للتلاوة. الترشيح نفسه محفوظ كما هو؛ اضغط على اسم الطالب واختر مستواه، ويُحفظ فورًا.</p>
      <div class="lv-banner-list">${rows.map(r => `<button type="button" class="${validLevel(r.recitation_level) ? '' : 'is-missing'}" data-r4-level="${esc(r.student_id)}">${esc(studentName.get(r.student_id) || 'طالب')} ${validLevel(r.recitation_level) ? `<span class="lv-chip"><b>${num.format(r.recitation_level)}</b>${esc(levelName(r.recitation_level))}</span>` : '<span class="lv-chip is-missing">حدّد المستوى</span>'}</button>`).join('')}</div>
    </section>`;
  }

  async function openLevel(id) {
    const student = ctx.students.find(s => s.id === id), saved = savedRecitation().find(r => r.student_id === id);
    if (!saved) return;
    const level = await openLevelDialog({
      host: content.closest('.dashboard-shell') || document.body,
      studentName: student?.full_name || 'طالب', subtitle: `${student?.source_class || ctx.className || ''} · مرشح لتحسين التلاوة في الترشيح الرابع`,
      current: saved.recitation_level,
      save: async chosen => {
        const res = await repo.saveKhairkomLevels(ctx.termId, ctx.teacherId, [{ student_id: id, level: chosen }]);
        if (res?.saved !== true) throw new Error('لم يصل تأكيد واضح للحفظ. حدّث الصفحة للتحقق.');
      },
    });
    if (!level) return;
    saved.recitation_level = level;
    const row = draft.get(id); if (row) row.level = level;
    baseline = snapshot();
    draw();
    notify(`✓ حُفظ ${levelName(level)} للطالب ${student?.full_name || ''}.`);
  }

  function draw(loading = false) {
    if (!content || !ctx) return;
    const c = counts(), dirty = hasUnsaved();
    const ownSet = ctx.saved.sets.find(s => s.teacher_username === ctx.teacherId);
    const list = visibleStudents();
    const chip = (id, label, n) => `<button type="button" class="r4-filter ${filter === id ? 'is-active' : ''}" data-r4-filter="${id}" aria-pressed="${filter === id}">${label}<b>${num.format(n)}</b></button>`;
    content.innerHTML = `<div class="r4">
      <header class="r4-hero"><div><p class="r4-kicker">جمعية خيركم · الترشيح الرابع</p><h2>رشّح طلابك.. بخطوات واضحة</h2>
        <p>اضغط على الطالب الذي تريد ترشيحه، اختر نوع الترشيح، واكتب رقم هويته، ثم حدّد الأجزاء بأسمائها، أو مستوى تحسين التلاوة. الترشيح الرابع مفتوح لجميع الطلاب، بمن فيهم من رُشّحوا في ترشيحات سابقة.</p></div>
        <div class="r4-hero-stats"><span><b>${num.format(c.chosen)}</b>مرشح الآن</span><span><b>${num.format(c.free)}</b>متاح</span><span><b>${num.format(c.previous)}</b>رُشّح سابقًا</span></div></header>
      ${ctx.header || ''}
      <ol class="r4-steps" aria-label="خطوات الترشيح"><li><b>١</b>اختر الطالب</li><li><b>٢</b>نوع الترشيح ورقم الهوية</li><li><b>٣</b>الأجزاء أو مستوى التلاوة</li><li><b>٤</b>احفظ الترشيحات</li></ol>
      ${statusError ? '<p class="r4-alert" role="alert">تعذر التحقق من الترشيحات السابقة الآن. يمكنك المتابعة، وسيتحقق النظام عند الحفظ. <button type="button" class="light-button" data-r4-refresh>إعادة المحاولة</button></p>' : ''}
      ${levelWindow() ? levelBanner() : !ctx.open ? '<p class="r4-alert is-info">الترشيح الرابع مغلق حاليًا. يمكنك استعراض ترشيحاتك المحفوظة فقط.</p>' : ''}
      <div class="r4-toolbar"><label class="r4-search"><span aria-hidden="true">⌕</span><input type="search" data-r4-search placeholder="ابحث باسم الطالب" value="${esc(query)}" aria-label="ابحث باسم الطالب"></label>
        <div class="r4-filters" role="group" aria-label="تصفية الطلاب">${chip('all', 'الكل', ctx.students.length)}${chip('free', 'متاحون', c.free)}${chip('chosen', 'المرشحون', c.chosen)}${chip('previous', 'رُشّحوا سابقًا', c.previous)}</div></div>
      ${loading && !status.size ? '<p class="r4-loading"><span class="loading-ring"></span> جارٍ التحقق من الترشيحات السابقة…</p>' : ''}
      ${ctx.students.length ? (list.length ? `<div class="r4-grid">${list.map(card).join('')}</div>` : '<p class="r4-empty">لا يوجد طلاب في هذا التصنيف.</p>')
        : '<p class="r4-empty">لا توجد أسماء طلاب في حلقتك بعد.</p>'}
      <div class="r4-savebar ${dirty ? 'is-dirty' : ''}"><span role="status" aria-live="polite">${saving ? 'جارٍ حفظ الترشيحات…' : dirty ? `● تغييرات لم تُحفظ · ${c.chosen ? nomineesText(c.chosen) : 'بلا مرشحين'}` : ownSet ? (c.chosen ? `✓ محفوظ: ${nomineesText(c.chosen)}` : '✓ تمت المراجعة بلا ترشيحات') : 'لم تُراجع ترشيحات الدورة الرابعة بعد'}</span>
        <div><button type="button" class="light-button" data-view="support">✉ الدعم الفني</button>${editable() ? `<button type="button" class="r4-save" data-r4-save ${saving ? 'disabled' : ''}>${c.chosen ? '✓ حفظ الترشيحات' : '✓ تمت المراجعة بلا ترشيحات'}</button>` : ''}</div></div>
      ${receipt && !dirty ? `<div class="khairkom-save-confirmation" role="status"><strong>✓ تم الحفظ بنجاح</strong><span>${receipt.count ? `تم حفظ ${nomineesText(receipt.count)} في الترشيح الرابع.` : 'تم تسجيل مراجعة الترشيحات بلا مرشحين.'} الترشيحات متاحة في تقرير الإدارة.</span></div>` : ''}
    </div>`;
    bind();
  }

  function bind() {
    const box = content.querySelector('.r4');
    box.addEventListener('click', event => {
      const f = event.target.closest('[data-r4-filter]');
      if (f) { filter = f.dataset.r4Filter; draw(); return; }
      if (event.target.closest('[data-r4-refresh]')) { run(async () => { await loadStatus(true); draw(); }, ''); return; }
      if (event.target.closest('[data-r4-save]')) { save(); return; }
      const lv = event.target.closest('[data-r4-level]');
      if (lv) { openLevel(lv.dataset.r4Level); return; }
      const c = event.target.closest('[data-r4-student]');
      if (c) openStudent(c.dataset.r4Student);
    });
    const search = box.querySelector('[data-r4-search]');
    search?.addEventListener('input', () => {
      query = search.value; const at = search.selectionStart;
      draw();
      const again = content.querySelector('[data-r4-search]'); again.focus(); again.setSelectionRange(at, at);
    });
  }

  function openStudent(id) {
    const student = ctx.students.find(s => s.id === id); if (!student) return;
    const info = status.get(id), state = studentState(info, draft.has(id));
    if (!draft.has(id) && !editable()) return;
    if (levelWindow() && draft.get(id)?.type === 'recitation') { openLevel(id); return; }
    openEditor(student, info);
  }

  function modal(className, html) {
    const dialog = document.createElement('dialog');
    dialog.className = `r4-dialog ${className}`;
    dialog.setAttribute('dir', 'rtl');
    dialog.innerHTML = html;
    (content.closest('.dashboard-shell') || document.body).append(dialog);
    dialog.addEventListener('close', () => dialog.remove());
    dialog.addEventListener('click', event => { if (event.target === dialog || event.target.closest('[data-r4-close]')) dialog.close(); });
    dialog.showModal();
    return dialog;
  }

  // ---------- the nomination sheet ----------
  function openEditor(student, info) {
    const current = draft.get(student.id);
    const work = { type: current?.type || 'memorization', parts: new Set(current?.parts || []), identity: current?.identity || '', level: current?.level || null };
    const can = editable();
    const tiles = [`<button type="button" class="r4-juz r4-juz-nas" data-r4-juz="${NAS_DUHA}" aria-pressed="false" ${can ? '' : 'disabled'}><span class="r4-juz-no">بند مستقل</span><small>من سورة الناس إلى سورة الضحى</small><b>من الناس للضحى</b></button>`];
    for (let n = 30; n >= 1; n--) tiles.push(`<button type="button" class="r4-juz" data-r4-juz="${n}" aria-pressed="false" ${can ? '' : 'disabled'}><span class="r4-juz-no">الجزء ${num.format(n)}</span><small>${esc(juzSurahs(n))}</small><b>${esc(juzName(n))}</b></button>`);
    const dialog = modal('r4-editor', `<form method="dialog" novalidate>
      <header class="r4-dialog-head"><span class="r4-avatar" aria-hidden="true">${esc(initials(student.full_name))}</span><div><p>ترشيح الطالب · الترشيح الرابع</p><h2>${esc(student.full_name)}</h2><small><bdi dir="ltr">${esc(student.source_class || ctx.className || '')}</bdi></small></div><button type="button" class="r4-x" data-r4-close aria-label="إغلاق">×</button></header>
      ${info?.prior?.length ? `<p class="r4-alert is-info">رُشّح هذا الطالب في ${esc(roundsText(info.prior))}، ويمكن ترشيحه مرة أخرى في الترشيح الرابع.</p>` : ''}
      <section class="r4-field"><h3><b>١</b> نوع الترشيح</h3><div class="r4-segment" role="radiogroup" aria-label="نوع الترشيح">
        <button type="button" role="radio" data-r4-type="memorization" ${can ? '' : 'disabled'}><span aria-hidden="true">📖</span><strong>حفظ</strong><small>اختبار في أجزاء محددة</small></button>
        <button type="button" role="radio" data-r4-type="recitation" ${can ? '' : 'disabled'}><span aria-hidden="true">🎙</span><strong>تحسين التلاوة</strong><small>مستوى من ١ إلى ١٤</small></button></div></section>
      <section class="r4-field"><h3><b>٢</b> رقم هوية الطالب</h3><label class="r4-identity"><input name="identity" inputmode="numeric" dir="ltr" autocomplete="off" maxlength="25" placeholder="مثال: 2301234567" value="${esc(work.identity)}" ${can ? '' : 'disabled'} aria-label="رقم هوية الطالب"><span data-r4-identity-note>٦ إلى ٢٠ رقمًا · بالأرقام العربية أو الإنجليزية</span></label></section>
      <section class="r4-field" data-r4-parts><h3><b>٣</b> أجزاء الاختبار <span class="r4-count" data-r4-count></span></h3>
        ${can ? `<div class="r4-quick"><span>اختيار سريع:</span>${QUICK.map((q, i) => `<button type="button" data-r4-quick="${i}">${q.label}</button>`).join('')}
          <label>من عمّ حتى<select data-r4-upto><option value="">— اختر —</option>${Array.from({ length: 29 }, (_, i) => 29 - i).map(n => `<option value="${n}">الجزء ${num.format(n)} — ${esc(juzName(n))}</option>`).join('')}</select></label>
          <button type="button" class="r4-clear" data-r4-quick="clear">مسح الكل</button></div>` : ''}
        <div class="r4-juz-grid">${tiles.join('')}</div>
        <p class="r4-summary" data-r4-summary></p></section>
      <section class="r4-field" data-r4-levels><h3><b>٣</b> مستوى تحسين التلاوة</h3>
        <div role="radiogroup" aria-label="مستوى تحسين التلاوة">${levelGridMarkup(work.level, { disabled: !can })}</div>
        <p class="lv-pick" data-r4-level-pick></p></section>
      <p class="r4-form-error" role="alert"></p>
      <footer class="r4-dialog-foot">${can ? `<button type="submit" class="r4-save" data-r4-confirm>✓ اعتماد الترشيح</button>${current ? '<button type="button" class="r4-remove" data-r4-remove>إلغاء ترشيح الطالب</button>' : ''}` : ''}<button type="button" class="light-button" data-r4-close>${can ? 'رجوع' : 'إغلاق'}</button></footer>
      ${can ? '<small class="r4-footnote">الاعتماد يضيف الطالب لقائمتك. اضغط «حفظ الترشيحات» أسفل الصفحة لإرسالها للإدارة.</small>' : ''}
    </form>`);
    const form = dialog.querySelector('form'), error = dialog.querySelector('.r4-form-error');
    const identityInput = form.elements.namedItem('identity'), note = dialog.querySelector('[data-r4-identity-note]');
    let identityBlocked = null, checkTimer = 0, checkTicket = 0;

    const sync = () => {
      dialog.querySelectorAll('[data-r4-type]').forEach(b => { const on = b.dataset.r4Type === work.type; b.setAttribute('aria-checked', on); b.classList.toggle('is-on', on); });
      const partsBox = dialog.querySelector('[data-r4-parts]'); partsBox.hidden = work.type === 'recitation';
      dialog.querySelector('[data-r4-levels]').hidden = work.type !== 'recitation';
      dialog.querySelectorAll('[data-level]').forEach(b => { const on = Number(b.dataset.level) === work.level; b.classList.toggle('is-on', on); b.setAttribute('aria-checked', on); });
      dialog.querySelector('[data-r4-level-pick]').textContent = work.level ? 'اختيارك: ' + levelLabel(work.level) : 'لم تختر المستوى بعد — اضغط على المستوى المناسب للطالب.';
      dialog.querySelectorAll('[data-r4-juz]').forEach(b => { const on = work.parts.has(Number(b.dataset.r4Juz)); b.setAttribute('aria-pressed', on); b.classList.toggle('is-on', on); });
      const parts = [...work.parts];
      dialog.querySelector('[data-r4-count]').textContent = parts.length ? `· ${choicesText(parts.length)}` : '';
      dialog.querySelector('[data-r4-summary]').textContent = parts.length ? 'اختيارك: ' + formatTestParts(parts, 4) : 'لم تختر أجزاء بعد — اضغط على اسم الجزء لاختياره.';
    };
    const checkIdentity = () => {
      clearTimeout(checkTimer);
      const value = normalizeIdentityNumber(identityInput.value);
      identityBlocked = null; note.className = '';
      if (!value) { note.textContent = '٦ إلى ٢٠ رقمًا · بالأرقام العربية أو الإنجليزية'; return; }
      if (!validIdentityNumber(value)) { note.textContent = 'رقم الهوية يجب أن يكون من ٦ إلى ٢٠ رقمًا'; note.className = 'is-warn'; return; }
      note.textContent = 'جارٍ التحقق من الرقم…';
      const ticket = ++checkTicket;
      checkTimer = setTimeout(async () => {
        try {
          const res = await repo.khairkomCheckIdentity(ctx.termId, ctx.teacherId, student.id, value);
          if (ticket !== checkTicket) return;
          if (res?.prior?.length) { note.textContent = `✓ الرقم صحيح · رُشّح صاحبه في ${roundsText(res.prior)}، ويمكن ترشيحه مرة أخرى`; note.className = 'is-ok'; }
          else { note.textContent = '✓ الرقم صحيح ولم يُرشَّح صاحبه من قبل'; note.className = 'is-ok'; }
        } catch { if (ticket === checkTicket) { note.textContent = 'تعذر التحقق الآن؛ سيتحقق النظام عند الحفظ.'; note.className = ''; } }
      }, 450);
    };

    dialog.addEventListener('click', event => {
      if (!can) return;
      const type = event.target.closest('[data-r4-type]');
      if (type) { work.type = type.dataset.r4Type; error.textContent = ''; sync(); return; }
      const lvl = event.target.closest('[data-level]');
      if (lvl) { work.level = Number(lvl.dataset.level); error.textContent = ''; sync(); return; }
      const juz = event.target.closest('[data-r4-juz]');
      if (juz) { const n = Number(juz.dataset.r4Juz); work.parts.has(n) ? work.parts.delete(n) : work.parts.add(n); error.textContent = ''; sync(); return; }
      const quick = event.target.closest('[data-r4-quick]');
      if (quick) { work.parts = quick.dataset.r4Quick === 'clear' ? new Set() : new Set(QUICK[Number(quick.dataset.r4Quick)].parts); sync(); return; }
      if (event.target.closest('[data-r4-remove]')) { draft.delete(student.id); receipt = null; dialog.close(); draw(); }
    });
    dialog.querySelector('[data-r4-upto]')?.addEventListener('change', event => {
      const n = Number(event.target.value); if (!n) return;
      work.parts = new Set(Array.from({ length: 31 - n }, (_, i) => n + i)); event.target.value = ''; sync();
    });
    identityInput.addEventListener('input', checkIdentity);
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (!can) { dialog.close(); return; }
      const identity = normalizeIdentityNumber(identityInput.value);
      if (!validIdentityNumber(identity)) { error.textContent = 'اكتب رقم هوية صحيحًا من ٦ إلى ٢٠ رقمًا.'; identityInput.focus(); return; }
      if (identityBlocked) { error.textContent = 'رقم الهوية مسجّل لطالب رُشّح من قبل. راجع الرقم، أو أبلغ الدعم الفني إذا كان هذا خطأ.'; identityInput.focus(); return; }
      if (work.type === 'memorization' && !validTestParts([...work.parts], 4)) { error.textContent = 'اختر جزءًا واحدًا على الأقل للاختبار.'; return; }
      if (work.type === 'recitation' && !validLevel(work.level)) { error.textContent = 'اختر مستوى تحسين التلاوة (من ١ إلى ١٤).'; dialog.querySelector('[data-r4-levels]').scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
      draft.set(student.id, { type: work.type, parts: work.type === 'recitation' ? new Set() : work.parts, identity, level: work.type === 'recitation' ? work.level : null });
      receipt = null; dialog.close(); draw();
      notify(`أُضيف ${student.full_name} لقائمتك. لا تنسَ «حفظ الترشيحات».`);
    });
    sync();
    if (work.identity) checkIdentity();
  }

  // ---------- a locked student: evidence and the report form ----------
  function openBlocked(student, info) {
    const issue = info.issue, state = studentState(info, false);
    const canReport = !ctx.readOnly && state !== 'pending';
    const dialog = modal('r4-blocked', `<form novalidate>
      <header class="r4-dialog-head is-locked"><span class="r4-avatar" aria-hidden="true">🔒</span><div><p>لا يمكن ترشيح هذا الطالب مرة أخرى</p><h2>${esc(student.full_name)}</h2><small>تم ترشيحه من قبل في ${esc(roundsText(info.prior))}</small></div><button type="button" class="r4-x" data-r4-close aria-label="إغلاق">×</button></header>
      <section class="r4-evidence"><h3>سجل الترشيح السابق</h3><ul>${priorLines(info.prior).map(line => `<li>${esc(line)}</li>`).join('')}</ul>
        <p>القاعدة: الطالب الذي رُشّح في الترشيح الأول أو الثاني أو الثالث لا يُرشّح في الرابع. يتحقق النظام بالطالب نفسه وسجلاته السابقة عند النقل وبرقم الهوية.</p></section>
      ${state === 'pending' ? `<section class="r4-issue is-pending"><h3>⏳ بلاغك قيد المراجعة</h3><p>أرسلته ${esc(when(issue.created_at))}. سيصلك الرد هنا وفي صفحة «الدعم الفني».</p></section>` : ''}
      ${state === 'rejected' ? `<section class="r4-issue is-rejected"><h3>رد الدعم الفني</h3><p>${esc(issue.reply || '')}</p><small>${esc(when(issue.resolved_at))}</small></section>` : ''}
      ${canReport ? `<section class="r4-report"><h3>هل هذا خطأ؟ أبلغ الدعم الفني</h3><p>اكتب ما تعرفه (مثلًا: الطالب لم يُرشَّح من قبل، أو تشابه في الأسماء). سيراجع الدعم الفني السجلات، وإذا تأكد أن الطالب لم يُرشَّح يفك الحظر ويبلغك أنه جاهز للترشيح.</p>
        <label>رسالتك للدعم الفني<textarea name="message" maxlength="1000" rows="4" required placeholder="مثال: الطالب لم يُرشَّح في أي ترشيح سابق، وربما الاسم مشابه لطالب آخر."></textarea></label>
        <p class="r4-form-error" role="alert"></p></section>` : ''}
      <footer class="r4-dialog-foot">${canReport ? '<button type="submit" class="r4-save">✉ إرسال البلاغ للدعم الفني</button>' : ''}<button type="button" class="light-button" data-r4-close>إغلاق</button></footer>
    </form>`);
    const form = dialog.querySelector('form');
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (!canReport) return;
      const message = String(new FormData(form).get('message') || '').trim(), error = dialog.querySelector('.r4-form-error');
      if (message.length < 5) { error.textContent = 'اكتب وصفًا مختصرًا للمشكلة (٥ أحرف على الأقل).'; return; }
      const send = form.querySelector('[type=submit]'); send.disabled = true; send.textContent = 'جارٍ الإرسال…';
      try {
        await repo.submitPlatformIssue({ p_teacher: ctx.teacherId, p_category: 'khairkom_block', p_message: message, p_student: student.id, p_term: ctx.termId, p_period: 4 });
        dialog.close();
        await loadStatus(true); draw();
        notify('✓ وصل بلاغك للدعم الفني. سيظهر الرد على بطاقة الطالب وفي صفحة «الدعم الفني».');
      } catch (e) { error.textContent = errorMessage(e); send.disabled = false; send.textContent = '✉ إرسال البلاغ للدعم الفني'; }
    });
  }

  // ---------- save ----------
  async function save() {
    if (!editable() || saving) return;
    const problems = draftProblems(draft, names());
    if (problems.length) {
      notify(problems.map(p => p.text).join('، '), true);
      content.querySelector(`[data-r4-student="${CSS.escape(problems[0].id)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    const rows = draftRows(draft);
    if (!rows.length && !await confirm('لا يوجد مرشحون', 'تسجيل أنك راجعت الترشيح الرابع ولا يوجد طلاب مرشحون؟', 'تسجيل المراجعة')) return;
    saving = true; draw();
    await run(async () => {
      try {
        const version = ctx.saved.sets.find(s => s.teacher_username === ctx.teacherId)?.version || 0;
        const saved = await repo.saveKhairkom({ p_period: 4, p_teacher: ctx.teacherId, p_term: ctx.termId, p_rows: rows, p_version: version });
        ctx.saved = ctx.onSaved(saved, rows);
        receipt = { count: rows.length }; baseline = snapshot();
        notify('✓ تم حفظ ترشيحات الترشيح الرابع وظهرت في تقرير الإدارة.');
      } catch (error) {
        notify(errorMessage(error), true);
        if (/ترشيحه من قبل/.test(error?.message || '')) await loadStatus(true);
      }
    }, '');
    saving = false; draw();
  }

  return {
    show,
    hasUnsaved,
    discard() { if (ctx) resetDraft(); },
  };
}
