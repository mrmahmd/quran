// «طلبات الدعم الفني»: parents whose iqama number shows no report (parent-support-requests.sql).
// Visible only to the platform owner's account. From here the number is linked to the right student,
// and the parent can be told on WhatsApp that the report is ready.
// Each open request answers three questions, in order: which student does the number point to now (and
// is it the name the parent wrote)? is that name in the class the parent wrote (with the whole class in a
// folded list)? and, if not, which similar names are in other classes? Linking stays a manual, confirmed step.
import { rankCandidates, normalizeClass, classRoster, currentMatches } from './support-match.mjs?v=2';

const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const digits = new Intl.NumberFormat('ar-EG');
const when = value => new Intl.DateTimeFormat('ar-EG', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Riyadh' }).format(new Date(value));
const reportUrl = () => new URL('parent-report.html', location.href).href;

export function relativeTime(value, now = Date.now()) {
  const minutes = Math.max(0, Math.round((now - new Date(value).getTime()) / 60000));
  if (minutes < 1) return 'الآن';
  if (minutes < 60) return `منذ ${digits.format(minutes)} دقيقة`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `منذ ${digits.format(hours)} ساعة`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'منذ يوم' : days === 2 ? 'منذ يومين' : `منذ ${digits.format(days)} أيام`;
}

// Saudi mobile numbers: 05xxxxxxxx → 9665xxxxxxxx; numbers with a country code are kept.
export function whatsappNumberFor(phone) {
  const value = String(phone || '').replace(/[^\d]/g, '');
  if (/^05\d{8}$/.test(value)) return '966' + value.slice(1);
  if (/^5\d{8}$/.test(value)) return '966' + value;
  if (/^00\d{9,14}$/.test(value)) return value.slice(2);
  return /^\d{10,15}$/.test(value) ? value : '';
}

export function parentMessage(row, studentName, url = reportUrl()) {
  return `السلام عليكم ورحمة الله،\nوصلنا طلبكم بخصوص تقرير الطالب ${studentName || row.student_name}.\nتم ربط رقم الإقامة بحساب الطالب، ويمكنكم الآن عرض تقرير الحفظ والمراجعة من هنا:\n${url}\n\nمنصة يسرناه · مدارس الأندلس الأهلية`;
}

// The first two words of the name are usually enough to find the student.
export const searchSeed = name => String(name || '').trim().split(/\s+/).slice(0, 2).join(' ');

const classTag = value => value ? `<bdi dir="ltr">${esc(value)}</bdi>` : '';

// The suggested students for one request, ready to pick. `suggestions` comes from rankCandidates.
export function suggestionsHtml(row, suggestions, directoryReady = true) {
  if (!directoryReady) return '<div class="support-suggest"><p class="support-muted">جارٍ مقارنة الاسم بطلاب المنصة…</p></div>';
  const wanted = normalizeClass(row.class_name);
  const head = `<p class="support-suggest-title">${wanted ? 'أسماء مشابهة في فصول أخرى' : 'طلاب يشبه اسمهم الاسم المكتوب'}</p>`;
  if (!suggestions.length) return `<div class="support-suggest">${head}<p class="support-muted">لم نجد اسمًا مطابقًا. ابحث يدويًا من «ربط بطالب» بجزء من الاسم.</p></div>`;
  return `<div class="support-suggest">${head}<ol class="support-suggest-list">${suggestions.map(student => {
    const isCurrent = row.current?.id === student.id;
    const classes = [student.ring_class && `الحلقة ${classTag(student.ring_class)}`,
      student.school_class && normalizeClass(student.school_class) !== normalizeClass(student.ring_class) && `الفصل ${classTag(student.school_class)}`].filter(Boolean).join(' · ');
    const classChip = !wanted ? '' : student.sameClass ? '<span class="support-tag same">نفس الفصل ✓</span>'
      : `<span class="support-tag other">فصل مختلف${student.school_class || student.ring_class ? `: ${classTag(student.school_class || student.ring_class)}` : ''}</span>`;
    const numberChip = isCurrent ? '<span class="support-tag same">مربوط بهذا الرقم الآن</span>'
      : student.linked ? '<span class="support-tag warn">له رقم مسجل</span>' : '<span class="support-tag free">بدون رقم</span>';
    return `<li class="support-suggestion level-${esc(student.level)}">
      <span class="support-suggest-main"><strong>${esc(student.name)}</strong>
        <small>${esc(student.teacher || '')}${classes ? ` · ${classes}` : ''}</small>
        <span class="support-tags"><span class="support-tag level">${esc(student.label)}</span>${classChip}${numberChip}</span></span>
      ${row.status === 'new' && !isCurrent ? `<button type="button" class="solid-button" data-support-pick="${esc(student.id)}">ربط</button>` : ''}
    </li>`;
  }).join('')}</ol></div>`;
}

// Does this platform student hold the request's number now? A moved student's number sits on his older
// (inactive) record, so an inactive current record with the same name counts too.
export const holdsNumber = (row, student) => Boolean(row.current) && (row.current.id === student.id
  || (row.current.active === false && row.current.name === student.name));

const numberTag = (row, student) => holdsNumber(row, student) ? '<span class="support-tag same">مربوط بهذا الرقم ✓</span>'
  : student.linked ? '<span class="support-tag warn">له رقم آخر</span>' : '<span class="support-tag free">بدون رقم</span>';

function studentLine(row, student, { showMatch = true } = {}) {
  const canLink = row.status === 'new' && !holdsNumber(row, student);
  const matchTag = showMatch && student.level ? `<span class="support-tag level">${esc(student.label)}</span>` : '';
  return `<li class="support-roster-row${student.level ? ' is-match' : ''}">
    <span class="support-roster-name"><strong>${esc(student.name)}</strong>${student.teacher ? `<small>${esc(student.teacher)}</small>` : ''}</span>
    <span class="support-tags">${matchTag}${numberTag(row, student)}</span>
    ${canLink ? `<button type="button" class="light-button support-pick" data-support-pick="${esc(student.id)}">ربط</button>` : ''}
  </li>`;
}

// Step 1: where the number points now.
export function currentHtml(row) {
  const now = row.current;
  if (!now) return `<div class="support-step bad"><span class="support-step-icon" aria-hidden="true">✗</span>
    <p>رقم الإقامة <strong>غير مربوط بأي طالب</strong>، لذلك لا يظهر تقرير لولي الأمر.</p></div>`;
  const ok = currentMatches(row, now);
  const where = [now.teacher, now.class && `<bdi dir="ltr">${esc(now.class)}</bdi>`].filter(Boolean).map(v => v === now.teacher ? esc(v) : v).join(' · ');
  return `<div class="support-step ${ok ? 'good' : 'bad'}"><span class="support-step-icon" aria-hidden="true">${ok ? '✓' : '!'}</span>
    <p>الرقم مربوط الآن بـ <strong>${esc(now.name)}</strong>${where ? ` <small>(${where})</small>` : ''}<br>
    ${ok ? 'وهو نفس الاسم الذي كتبه ولي الأمر.' : '<b>اسم مختلف عن الذي كتبه ولي الأمر — غالبًا ربط خاطئ، صحّحه من قائمة الفصل.</b>'}</p></div>`;
}

// Step 2: is the written name in the written class? The whole class stays in a folded list.
export function classCheckHtml(row, roster, directoryReady = true, rosterOpen = false) {
  if (!row.class_name) return `<div class="support-step muted"><span class="support-step-icon" aria-hidden="true">?</span>
    <p>ولي الأمر لم يكتب الفصل. ابحث عن الطالب بالاسم من «بحث يدوي».</p></div>`;
  const cls = classTag(row.class_name);
  if (!directoryReady) return `<div class="support-step muted"><span class="support-step-icon" aria-hidden="true">…</span><p>جارٍ تحميل طلاب فصل ${cls}…</p></div>`;
  if (!roster.length) return `<div class="support-step bad"><span class="support-step-icon" aria-hidden="true">✗</span>
    <p>لا يوجد طلاب مسجلون في فصل ${cls} على المنصة. تأكد من الفصل أو ابحث بالاسم.</p></div>`;
  const matches = roster.filter(student => student.level);
  const answer = matches.length
    ? `<div class="support-step good"><span class="support-step-icon" aria-hidden="true">✓</span><p>نعم، الاسم <strong>موجود</strong> في فصل ${cls}:</p></div>
       <ol class="support-roster-list">${matches.map(student => studentLine(row, student)).join('')}</ol>`
    : `<div class="support-step bad"><span class="support-step-icon" aria-hidden="true">✗</span>
       <p>الاسم <strong>غير موجود</strong> في فصل ${cls}. راجع القائمة بنفسك، أو ابحث بالاسم.</p></div>`;
  return `<section class="support-class">${answer}
    <details class="support-roster" data-support-roster${rosterOpen ? ' open' : ''}>
      <summary>عرض كل طلاب فصل ${cls} <span>(${digits.format(roster.length)} طالبًا)</span></summary>
      <ol class="support-roster-list">${roster.map(student => studentLine(row, student, { showMatch: false })).join('')}</ol>
    </details></section>`;
}

export function createSupportInbox({ repo, confirm, notify, run, onCountChange }) {
  const panel = document.createElement('section');
  panel.className = 'support-workspace';
  let rows = [], filter = 'new', openLink = null, results = [], query = '', searching = false, loaded = false;
  let searchTimer = 0, directory = null, directoryLoading = null;
  const openRosters = new Set();
  const suggestionCache = new Map();
  const suggestionsFor = row => {
    if (!directory) return [];
    if (!suggestionCache.has(row.id)) suggestionCache.set(row.id, rankCandidates(row, directory));
    return suggestionCache.get(row.id);
  };

  const counts = () => ({ new: rows.filter(row => row.status === 'new').length, done: rows.filter(row => row.status === 'done').length });

  function card(row) {
    const wa = whatsappNumberFor(row.phone);
    const open = row.status === 'new';
    const facts = `<p class="support-facts-line">
      <span>رقم الإقامة: <bdi dir="ltr" class="support-iqama">${esc(row.iqama)}</bdi><button type="button" class="support-copy" data-support-copy="${esc(row.iqama)}" aria-label="نسخ رقم الإقامة">نسخ</button></span>
      <span>الفصل: ${row.class_name ? `<bdi dir="ltr">${esc(row.class_name)}</bdi>` : '<span class="support-muted">لم يُكتب</span>'}</span>
      ${row.phone ? `<span>الجوال: <bdi dir="ltr">${esc(row.phone)}</bdi></span>` : ''}</p>`;
    let body = '';
    if (open) {
      const roster = directory ? classRoster(row, directory) : [];
      const inClass = roster.some(student => student.level);
      const others = !row.class_name || !inClass ? suggestionsHtml(row, suggestionsFor(row).filter(student => !student.sameClass), Boolean(directory)) : '';
      body = `<div class="support-steps">
          <div><p class="support-step-title">١. لمن الرقم الآن؟</p>${currentHtml(row)}</div>
          <div><p class="support-step-title">٢. هل الطالب في الفصل الذي كتبه ولي الأمر؟</p>${classCheckHtml(row, roster, Boolean(directory), openRosters.has(row.id))}</div>
          ${others && directory ? `<div><p class="support-step-title">٣. أسماء مشابهة خارج الفصل</p>${others}</div>` : ''}
        </div>`;
    } else if (row.linked_student) {
      body = `<p class="support-muted">رُبط الرقم بـ <strong>${esc(row.linked_student)}</strong>.</p>`;
    }
    const linkBox = openLink === row.id ? `<div class="support-link-box">
        <label>ابحث عن الطالب بالاسم<input type="search" data-support-query value="${esc(query)}" placeholder="اكتب الاسم الأول واسم الأب" autocomplete="off"></label>
        <div class="support-results" aria-live="polite">${searching ? '<p class="support-muted">جارٍ البحث…</p>'
          : results.length ? results.map(student => `<button type="button" class="support-result" data-support-pick="${esc(student.id)}">
              <span><strong>${esc(student.name)}</strong><small>${esc(student.teacher || '')}${student.class ? ` · <bdi dir="ltr">${esc(student.class)}</bdi>` : ''}</small></span>
              ${student.linked ? '<em>له رقم آخر</em>' : '<em class="free">بدون رقم</em>'}<b>ربط ←</b></button>`).join('')
          : `<p class="support-muted">${query.trim() ? 'لا يوجد طالب نشط بهذا الاسم. جرّب جزءًا أقصر من الاسم.' : 'اكتب جزءًا من الاسم.'}</p>`}</div>
      </div>` : '';
    return `<article class="support-card ${open ? '' : 'is-done'}" data-support-id="${row.id}">
      <header>
        <div class="support-who"><strong>${esc(row.student_name)}</strong>
          <small>طلب <bdi>#${digits.format(row.id)}</bdi> · <time datetime="${esc(row.created_at)}" title="${esc(when(row.created_at))}">${relativeTime(row.created_at)}</time></small></div>
        ${open ? '' : '<span class="support-chip done">✓ تم الحل</span>'}
      </header>
      ${facts}
      ${row.note ? `<p class="support-note">${esc(row.note)}</p>` : ''}
      ${body}
      <footer>
        ${open ? `<button type="button" class="light-button" data-support-link>${openLink === row.id ? 'إغلاق البحث' : 'بحث يدوي بالاسم'}</button>
          <button type="button" class="light-button" data-support-done>إغلاق الطلب</button>`
          : '<button type="button" class="light-button" data-support-reopen>إعادة فتح</button>'}
        ${wa ? `<a class="light-button support-wa" target="_blank" rel="noopener" href="https://wa.me/${wa}?text=${encodeURIComponent(parentMessage(row, row.linked_student))}">واتساب ولي الأمر</a>` : ''}
      </footer>
      ${linkBox}
    </article>`;
  }

  function draw() {
    const c = counts();
    const list = rows.filter(row => filter === 'all' || row.status === filter);
    panel.innerHTML = `<div class="section-heading"><div><h2>طلبات الدعم الفني</h2>
      <p>في كل طلب: تأكد لمن الرقم الآن، ثم هل الاسم موجود في الفصل. لو الربط غلط اضغط «ربط» بجوار الاسم الصحيح.</p></div></div>
      <div class="support-tabs" role="tablist" aria-label="تصفية الطلبات">
        ${[['new', 'المفتوحة', c.new], ['done', 'المحلولة', c.done], ['all', 'الكل', c.new + c.done]].map(([key, label, n]) => `<button type="button" role="tab" aria-selected="${filter === key}" data-support-filter="${key}">${label} <span>${digits.format(n)}</span></button>`).join('')}
      </div>
      <div class="support-list">${!loaded ? '<p class="support-muted">جارٍ تحميل الطلبات…</p>'
        : list.length ? list.map(card).join('')
        : `<div class="support-empty"><span aria-hidden="true">✓</span><strong>${filter === 'new' ? 'لا توجد طلبات مفتوحة' : 'لا توجد طلبات هنا'}</strong><p>عندما يرسل ولي أمر طلبًا سيظهر هنا مباشرة.</p></div>`}</div>`;
  }

  async function load() {
    try { rows = await repo.supportInbox() || []; } catch (error) { rows = []; notify(error?.message || 'تعذّر تحميل الطلبات.', true); }
    loaded = true;
    suggestionCache.clear();
    onCountChange?.(counts().new);
  }

  // The active students list, fetched once per visit to the inbox (support_student_directory).
  function loadDirectory() {
    if (directory || directoryLoading) return directoryLoading;
    directoryLoading = repo.supportStudentDirectory()
      .then(list => { directory = Array.isArray(list) ? list : []; })
      .catch(() => { directory = []; notify('تعذّر تحميل قائمة الطلاب للمقارنة؛ استخدم البحث اليدوي.', true); })
      .finally(() => { directoryLoading = null; suggestionCache.clear(); if (panel.isConnected) draw(); });
    return directoryLoading;
  }

  async function search() {
    const term = query.trim();
    if (!term) { results = []; searching = false; redrawLinkBox(); return; }
    searching = true; redrawLinkBox();
    try { results = await repo.supportFindStudents(term) || []; } catch { results = []; }
    searching = false; redrawLinkBox();
  }

  // Redraw only the results so the search box keeps focus while typing.
  function redrawLinkBox() {
    const box = panel.querySelector(`[data-support-id="${openLink}"] .support-results`);
    if (!box) return;
    const row = rows.find(item => item.id === openLink);
    const temp = document.createElement('div');
    temp.innerHTML = card(row);
    box.replaceWith(temp.querySelector('.support-results'));
  }

  // Remember which class lists are unfolded, so a redraw keeps them open.
  panel.addEventListener('toggle', event => {
    if (!event.target.matches?.('[data-support-roster]')) return;
    const id = Number(event.target.closest('[data-support-id]')?.dataset.supportId);
    if (event.target.open) openRosters.add(id); else openRosters.delete(id);
  }, true);

  panel.addEventListener('input', event => {
    if (!event.target.matches('[data-support-query]')) return;
    query = event.target.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(search, 250);
  });

  panel.addEventListener('click', async event => {
    const tab = event.target.closest('[data-support-filter]');
    if (tab) { filter = tab.dataset.supportFilter; openLink = null; draw(); return; }
    const copy = event.target.closest('[data-support-copy]');
    if (copy) {
      try { await navigator.clipboard.writeText(copy.dataset.supportCopy); copy.textContent = '✓'; } catch { notify('انسخ الرقم يدويًا.', true); }
      return;
    }
    const article = event.target.closest('[data-support-id]');
    if (!article) return;
    const row = rows.find(item => String(item.id) === article.dataset.supportId);
    if (!row) return;
    if (event.target.closest('[data-support-link]')) {
      if (openLink === row.id) { openLink = null; draw(); return; }
      openLink = row.id; query = searchSeed(row.student_name); results = [];
      draw();
      const input = panel.querySelector('[data-support-query]');
      input?.focus(); input?.setSelectionRange(query.length, query.length);
      search();
      return;
    }
    const pick = event.target.closest('[data-support-pick]');
    if (pick) {
      const student = results.find(item => item.id === pick.dataset.supportPick)
        || (directory || []).find(item => item.id === pick.dataset.supportPick);
      if (!student) return;
      const replaces = student.linked ? ' هذا الطالب له رقم آخر مسجل؛ سيُستبدل بهذا الرقم.' : '';
      const moves = row.current && row.current.id !== student.id ? ` الرقم مربوط الآن بـ ${row.current.name} وسيُنقل.` : '';
      if (!await confirm('ربط رقم الإقامة', `سيُربط الرقم ${row.iqama} بالطالب ${student.name}${student.teacher ? ` (${student.teacher})` : ''}، ويظهر تقريره لولي الأمر فورًا.${moves}${replaces}`, 'ربط الرقم')) return;
      await run(async () => {
        await repo.supportLinkStudent(row.id, student.id);
        openLink = null; directory = null;
        await load(); draw(); loadDirectory();
      }, 'تم ربط الرقم، وأصبح التقرير متاحًا لولي الأمر.');
      return;
    }
    if (event.target.closest('[data-support-done]')) {
      await run(async () => { await repo.supportSetStatus(row.id, 'done'); await load(); draw(); }, 'أُغلق الطلب.');
      return;
    }
    if (event.target.closest('[data-support-reopen]')) {
      await run(async () => { await repo.supportSetStatus(row.id, 'new'); filter = 'new'; await load(); draw(); }, 'أُعيد فتح الطلب.');
    }
  });

  return {
    async refreshCount() { await load(); if (panel.isConnected) draw(); },
    async show(host) {
      host.replaceChildren(panel);
      draw();
      loadDirectory();
      await load();
      if (panel.isConnected) draw();
    },
  };
}
