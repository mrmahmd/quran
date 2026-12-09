// «مستوى الطالب»: the teacher rates each student per period (ممتاز / متوسط / متعثر); the administration
// manages the periods and reads the school report. Data: student-levels.sql through dashboard-repository.mjs.
import { LEVELS, levelLabel, levelProblem, mergeLevelRoster, changedLevels, levelProgress, weeklyAveragesInPeriod, suggestLevel,
  applySuggestions, summarizeLevels, followUpList, levelMovement, SUGGESTION_RULES, NOTE_MAX } from './student-levels-model.mjs?v=1';
import { buildStudentLevelsReport } from './report-layout.mjs?v=periods1';

const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const dateText = day => day ? new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`)) : '';
const decimal = new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 1 });
const pct = value => `${Math.round(value * 100)}%`;
const today = () => new Date().toISOString().slice(0, 10);
const STALE_MS = 20000;

// run(work, success): the dashboard's busy/notify wrapper. openReport(markup): the PDF preview.
export function createStudentLevels({ repo, admin = false, readOnly = false, confirm, notify, run, openReport }) {
  const panel = document.createElement('section');
  panel.className = 'levels-workspace';
  let term = null, teacher = '', teachers = [], context = { students: [], reviews: [], evaluations: [] };
  let periods = [], periodId = '', sheet = null, saved = [], rows = new Map(), filter = 'all';
  let overview = null, ring = '', loadedKey = '', loadedAt = 0, loading = false;

  const period = () => periods.find(row => row.id === periodId) || null;
  const editable = () => !admin && !readOnly && !!period()?.is_open;
  const hasUnsaved = () => !admin && changedLevels(rows, saved).length > 0;
  const studentsOf = () => context.students.filter(student => student.teacher_username === teacher || !student.teacher_username);

  function choosePeriod() {
    if (periods.some(row => row.id === periodId)) return;
    const now = today();
    periodId = (periods.find(row => row.is_open && row.starts_on <= now && row.ends_on >= now)
      || periods.filter(row => row.starts_on <= now).at(-1) || periods[0])?.id || '';
  }

  async function load(force = false) {
    if (!term) return;
    const key = [term.id, admin ? 'admin' : teacher, periodId].join('|');
    if (!force && key === loadedKey && Date.now() - loadedAt < STALE_MS) return;
    loading = true; draw();
    try {
      periods = await repo.levelPeriods?.(term.id) || [];
      choosePeriod();
      if (admin) {
        const index = periods.findIndex(row => row.id === periodId);
        overview = await repo.levelsOverview([periodId, periods[index - 1]?.id]);
      } else if (periodId) {
        const data = await repo.levelSheet(teacher, periodId);
        sheet = data.sheet; saved = data.levels;
        rows = mergeLevelRoster(studentsOf(), saved);
      } else { sheet = null; saved = []; rows = new Map(); }
      loadedKey = [term.id, admin ? 'admin' : teacher, periodId].join('|'); loadedAt = Date.now();
    } finally { loading = false; }
  }

  // ---------- teacher ----------
  function teacherHtml() {
    const current = period();
    if (!periods.length) return emptyState('لم تفتح الإدارة فترة لتقدير المستوى بعد', 'عندما تحدد الإدارة فترة (عادة كل شهرين) ستظهر هنا أسماء طلاب حلقتك لتقدير مستوى كل طالب.');
    const averages = weeklyAveragesInPeriod({ reviews: context.reviews, evaluations: context.evaluations, period: current });
    const progress = levelProgress(rows);
    const students = studentsOf().filter(student => rows.has(student.id));
    const visible = students.filter(student => {
      const level = rows.get(student.id).level;
      return filter === 'all' || (filter === 'missing' ? !level : level === filter);
    });
    const suggestible = students.filter(student => !rows.get(student.id).level && suggestLevel(averages.get(student.id)?.average)).length;
    return `${periodBar(current)}
      ${current.is_open ? '' : '<p class="levels-closed">◷ هذه الفترة مغلقة من الإدارة: يمكنك الاطلاع على تقديراتك فقط.</p>'}
      <section class="levels-progress" aria-label="إنجاز التقدير">
        <div><strong>${progress.rated} من ${progress.total}</strong><span>طالبًا تم تقدير مستواهم</span></div>
        <div class="levels-bar" aria-hidden="true">${LEVELS.map(level => `<i class="tone-${level.tone}" style="inline-size:${progress.total ? progress.counts[level.key] * 100 / progress.total : 0}%"></i>`).join('')}</div>
        <div class="levels-counts">${LEVELS.map(level => `<span class="level-pill tone-${level.tone}">${level.label} <b>${progress.counts[level.key]}</b></span>`).join('')}<span class="level-pill">لم يُقدَّر <b>${progress.missing}</b></span></div>
      </section>
      <div class="levels-tools">
        <div class="levels-filters" role="group" aria-label="تصفية الطلاب">${[['all', 'الكل', progress.total], ['missing', 'لم يُقدَّر', progress.missing], ...LEVELS.map(level => [level.key, level.label, progress.counts[level.key]])]
          .map(([key, label, count]) => `<button type="button" data-levels-filter="${key}" aria-pressed="${filter === key}">${label} <b>${count}</b></button>`).join('')}</div>
        ${editable() && suggestible ? `<button type="button" class="light-button" data-levels-suggest>✦ اعتماد المقترح لـ ${suggestible} طالبًا غير مُقدَّر</button>` : ''}
      </div>
      <p class="levels-hint">«المقترح» من متوسط التقييم الأسبوعي للطالب في أسابيع هذه الفترة المعتمدة: ممتاز من ${SUGGESTION_RULES.excellent} فأكثر، متوسط من ${SUGGESTION_RULES.average} فأكثر، وأقل من ذلك متعثر. القرار لك دائمًا.</p>
      <div class="levels-list">${visible.map(student => studentRow(student, averages.get(student.id))).join('') || '<p class="levels-empty-filter">لا يوجد طلاب في هذا التصنيف.</p>'}</div>
      <div class="save-bar levels-save"><span data-levels-state role="status">${saveState()}</span>${editable() ? '<button type="button" class="solid-button" data-levels-save>✓ حفظ المستويات</button>' : ''}</div>`;
  }

  function studentRow(student, average) {
    const row = rows.get(student.id);
    const suggestion = suggestLevel(average?.average);
    const problem = levelProblem(row);
    const disabled = editable() ? '' : 'disabled';
    const noteLabel = row.level === 'struggling' ? 'سبب التعثر (مطلوب)' : 'ملاحظة (اختيارية)';
    return `<article class="level-row" data-level-student="${esc(student.id)}" data-level="${esc(row.level || 'none')}">
      <div class="level-student"><span class="student-avatar" aria-hidden="true">${esc(student.full_name.trim().slice(0, 1))}</span>
        <div><h3>${esc(student.full_name)}</h3><small>${student.source_class ? `<bdi dir="ltr">${esc(student.source_class)}</bdi> · ` : ''}${average ? `متوسط أسبوعي ${decimal.format(average.average)} من ١٢ في ${average.weeks} أسابيع` : 'لا توجد تقييمات أسبوعية معتمدة في الفترة'}${suggestion ? ` · <span class="level-suggestion tone-${suggestion}">المقترح: ${levelLabel(suggestion)}</span>` : ''}</small></div></div>
      <div class="level-choices" role="group" aria-label="مستوى ${esc(student.full_name)}">${LEVELS.map(level => `<button type="button" class="level-choice tone-${level.tone}" data-level-choice="${level.key}" aria-pressed="${row.level === level.key}" ${disabled}>${level.label}</button>`).join('')}</div>
      <label class="level-note${row.level === 'struggling' ? ' required' : ''}"><span>${noteLabel}</span><input type="text" data-level-note maxlength="${NOTE_MAX}" value="${esc(row.note)}" placeholder="${row.level === 'struggling' ? 'مثال: غياب متكرر، ضعف في التسميع' : 'اختياري'}" ${disabled}></label>
      ${problem ? `<p class="level-problem" role="alert">${esc(problem)}</p>` : ''}
    </article>`;
  }

  function saveState() {
    const changed = changedLevels(rows, saved).length;
    if (!period()) return '';
    if (changed) return `◷ ${changed} تعديل لم يُحفظ بعد`;
    return sheet ? `✓ محفوظ · آخر حفظ ${new Intl.DateTimeFormat('ar-EG', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Riyadh' }).format(new Date(sheet.updated_at))}` : 'لم يُحفظ أي تقدير بعد';
  }

  async function save() {
    const payload = changedLevels(rows, saved);
    if (!payload.length) { notify('لا توجد تعديلات جديدة للحفظ.'); return; }
    const problem = payload.map(row => [row, levelProblem(row)]).find(([, message]) => message);
    if (problem) {
      const name = context.students.find(student => student.id === problem[0].student_id)?.full_name || '';
      notify(`${problem[1]}: ${name}`, true);
      filter = 'all'; draw();
      panel.querySelector(`[data-level-student="${CSS.escape(problem[0].student_id)}"] [data-level-note]`)?.focus();
      return;
    }
    await run(async () => {
      sheet = await repo.saveStudentLevels({ p_teacher: teacher, p_period: periodId, p_rows: payload, p_version: sheet?.version ?? 0 });
      const data = await repo.levelSheet(teacher, periodId);
      sheet = data.sheet; saved = data.levels; rows = mergeLevelRoster(studentsOf(), saved, [...rows.values()]);
      loadedAt = Date.now(); draw();
    }, 'تم حفظ مستويات الطلاب.');
  }

  // ---------- administration ----------
  function adminHtml() {
    if (!periods.length && (readOnly || !admin)) return emptyState('لا توجد فترات لتقدير المستوى بعد', 'تحدد الإدارة الفترات من هذه الصفحة.');
    const current = period();
    const index = periods.findIndex(row => row.id === periodId);
    const previous = periods[index - 1] || null;
    const levels = (overview?.levels || []).filter(row => row.period_id === periodId);
    const before = previous ? (overview?.levels || []).filter(row => row.period_id === previous.id) : [];
    const students = overview?.students || [];
    const summary = summarizeLevels({ teachers, students, levels, sheets: (overview?.sheets || []).filter(row => row.period_id === periodId) });
    const follow = followUpList({ teachers, students, levels });
    const movement = previous ? levelMovement({ students, previous: before, current: levels }) : null;
    const ringRow = summary.rows.find(row => row.username === ring);
    return `${readOnly ? '' : periodManager()}
      ${current ? `${periodBar(current)}
      <section class="levels-cards" aria-label="ملخص المدرسة">
        ${LEVELS.map(level => `<div class="levels-card tone-${level.tone}"><strong>${pct(summary.percents[level.key])}</strong><span>${level.label}</span><small>${summary.counts[level.key]} طالبًا</small></div>`).join('')}
        <div class="levels-card"><strong>${summary.teachersComplete} / ${summary.teachersTotal}</strong><span>معلمون أكملوا</span><small>${summary.rated} من ${summary.total} طالبًا مُقدَّرون</small></div>
      </section>
      <div class="levels-report-actions"><button type="button" class="solid-button" data-levels-pdf="school">تقرير المدرسة PDF</button></div>
      ${movement ? `<section class="levels-movement"><h3>مقارنة بـ «${esc(previous.name)}»</h3>${movement.compared
        ? `<p><b class="up">↑ تحسّن ${movement.improved}</b> · <b>= ثبت ${movement.same}</b> · <b class="down">↓ تراجع ${movement.declined}</b> من ${movement.compared} طالبًا قُدِّروا في الفترتين.</p>${movement.transitions['struggling>average'] || movement.transitions['struggling>excellent'] ? `<p>خرج من «متعثر»: <b>${(movement.transitions['struggling>average'] || 0) + (movement.transitions['struggling>excellent'] || 0)}</b> طالبًا.</p>` : ''}`
        : '<p>لا يوجد طلاب قُدِّروا في الفترتين بعد.</p>'}</section>` : ''}
      <section class="levels-rings"><h3>الحلقات</h3><div class="levels-ring-list">${summary.rows.filter(row => row.status !== 'empty').map(row => `<button type="button" class="levels-ring${row.username === ring ? ' selected' : ''}" data-levels-ring="${esc(row.username)}">
        <span class="levels-ring-name"><strong>${esc(row.full_name)}</strong><small>${esc(row.ring_name || row.class_name || '')} · ${row.rated} من ${row.total}</small></span>
        <span class="levels-bar" aria-hidden="true">${LEVELS.map(level => `<i class="tone-${level.tone}" style="inline-size:${row.total ? row.counts[level.key] * 100 / row.total : 0}%"></i>`).join('')}</span>
        <span class="levels-ring-counts">${LEVELS.map(level => `<span class="tone-${level.tone}">${row.counts[level.key]}</span>`).join('')}<em class="status-${row.status}">${row.status === 'complete' ? '✓ مكتمل' : row.status === 'partial' ? '◷ جزئي' : '○ لم يبدأ'}</em></span>
      </button>`).join('')}</div></section>
      ${ringRow ? ringDetail(ringRow, students, levels) : ''}
      <section class="levels-follow"><h3>قائمة المتابعة · الطلاب المتعثرون <b>${follow.length}</b></h3>${follow.length ? `<div class="levels-table-wrap"><table class="levels-table"><thead><tr><th>الطالب</th><th>المعلم</th><th>سبب التعثر</th></tr></thead><tbody>${follow.map(row => `<tr><th scope="row">${esc(row.name)}${row.className ? ` <small><bdi dir="ltr">${esc(row.className)}</bdi></small>` : ''}</th><td>${esc(row.teacher?.full_name || '')}</td><td>${esc(row.note)}</td></tr>`).join('')}</tbody></table></div>` : '<p>لا يوجد طلاب متعثرون في هذه الفترة.</p>'}</section>`
      : emptyState('أضف أول فترة', 'حدد اسم الفترة وتاريخ بدايتها ونهايتها، ثم افتحها للمعلمين.')}`;
  }

  function ringDetail(row, students, levels) {
    const list = ringStudents(row.username, students, levels);
    return `<section class="levels-ring-detail"><h3>${esc(row.full_name)} · ${esc(row.ring_name || row.class_name || '')}</h3>
      <div class="levels-table-wrap"><table class="levels-table"><thead><tr><th>الطالب</th><th>المستوى</th><th>ملاحظة المعلم</th></tr></thead><tbody>${list.map(student => `<tr><th scope="row">${esc(student.full_name)}</th><td><span class="level-pill tone-${student.level || 'none'}">${levelLabel(student.level)}</span></td><td>${esc(student.note || '—')}</td></tr>`).join('')}</tbody></table></div>
      <div class="levels-report-actions"><button type="button" class="light-button" data-levels-pdf="ring">تقرير هذه الحلقة PDF</button></div></section>`;
  }

  function ringStudents(username, students, levels) {
    const roster = mergeLevelRoster(students.filter(student => student.teacher_username === username), levels.filter(row => row.teacher_username === username));
    return students.filter(student => roster.has(student.id)).map(student => ({ ...student, ...roster.get(student.id) }))
      .sort((a, b) => a.full_name.localeCompare(b.full_name, 'ar'));
  }

  function periodManager() {
    return `<details class="levels-periods"${periods.length ? '' : ' open'}><summary>إدارة الفترات <small>${periods.length} فترة</small></summary>
      <div class="levels-table-wrap"><table class="levels-table"><thead><tr><th>الفترة</th><th>من</th><th>إلى</th><th>الحالة</th><th></th></tr></thead><tbody>${periods.map(row => `<tr><th scope="row">${esc(row.name)}</th><td>${dateText(row.starts_on)}</td><td>${dateText(row.ends_on)}</td><td>${row.is_open ? '<span class="level-pill tone-excellent">مفتوحة للمعلمين</span>' : '<span class="level-pill">مغلقة</span>'}</td><td><button type="button" class="light-button" data-levels-toggle="${esc(row.id)}">${row.is_open ? 'إغلاق' : 'فتح'}</button> <button type="button" class="light-button" data-levels-edit="${esc(row.id)}">تعديل</button></td></tr>`).join('') || '<tr><td colspan="5">لا توجد فترات بعد.</td></tr>'}</tbody></table></div>
      <form class="levels-period-form" data-levels-form><input type="hidden" name="id">
        <label>اسم الفترة<input name="name" required maxlength="60" placeholder="مثال: الفترة الأولى · سبتمبر وأكتوبر"></label>
        <label>من<input name="starts_on" type="date" required value="${esc(term?.starts_on || '')}"></label>
        <label>إلى<input name="ends_on" type="date" required></label>
        <label class="levels-open"><input name="is_open" type="checkbox" checked> مفتوحة للمعلمين</label>
        <button class="solid-button" type="submit" data-levels-form-submit>إضافة الفترة</button><button class="light-button" type="reset" hidden data-levels-form-cancel>إلغاء التعديل</button>
      </form></details>`;
  }

  // ---------- shared ----------
  function periodBar(current) {
    return `<div class="levels-period-bar"><label>الفترة<select data-levels-period>${periods.map(row => `<option value="${esc(row.id)}" ${row.id === periodId ? 'selected' : ''}>${esc(row.name)}</option>`).join('')}</select></label>
      ${current ? `<span>${dateText(current.starts_on)} — ${dateText(current.ends_on)}</span><span class="status-pill ${current.is_open ? 'approved' : ''}">${current.is_open ? (admin ? 'مفتوحة للمعلمين' : 'مفتوحة للتقدير') : 'مغلقة'}</span>` : ''}</div>`;
  }
  function emptyState(title, text) { return `<div class="empty-state"><span class="empty-symbol">◎</span><h2>${esc(title)}</h2><p>${esc(text)}</p></div>`; }

  function draw() {
    const heading = admin
      ? '<div class="section-heading"><div><p class="section-kicker">مستوى الطالب</p><h2>مستوى الطلاب · متابعة الإدارة</h2><p>تقدير كل معلم لطلاب حلقته في الفترة: ممتاز، متوسط، متعثر. افتح حلقة لعرض طلابها، وتابع قائمة المتعثرين.</p></div></div>'
      : '<div class="section-heading"><div><p class="section-kicker">مستوى الطالب</p><h2>تقدير مستوى طلاب الحلقة</h2><p>اختر لكل طالب: ممتاز أو متوسط أو متعثر. مع «متعثر» اكتب السبب باختصار ليساعد الإدارة في المتابعة. يمكنك الحفظ على مراحل.</p></div></div>';
    panel.innerHTML = heading + (loading && !periods.length ? '<p class="levels-loading">جارٍ تحميل البيانات…</p>' : admin ? adminHtml() : teacherHtml());
  }

  function updateRow(id) {
    const element = panel.querySelector(`[data-level-student="${CSS.escape(id)}"]`);
    const student = context.students.find(row => row.id === id);
    if (!element || !student) return draw();
    const averages = weeklyAveragesInPeriod({ reviews: context.reviews, evaluations: context.evaluations, period: period() });
    const focused = document.activeElement?.matches?.('[data-level-note]') && element.contains(document.activeElement);
    const caret = focused ? document.activeElement.selectionStart : null;
    element.outerHTML = studentRow(student, averages.get(id));
    if (focused) { const input = panel.querySelector(`[data-level-student="${CSS.escape(id)}"] [data-level-note]`); input?.focus(); input?.setSelectionRange(caret, caret); }
    refreshCounters();
  }
  function refreshCounters() {
    const progress = levelProgress(rows);
    const block = panel.querySelector('.levels-progress');
    if (block) block.outerHTML = new DOMParser().parseFromString(`<div>${teacherHtml()}</div>`, 'text/html').querySelector('.levels-progress').outerHTML;
    panel.querySelectorAll('[data-levels-filter]').forEach(button => {
      const key = button.dataset.levelsFilter;
      button.querySelector('b').textContent = key === 'all' ? progress.total : key === 'missing' ? progress.missing : progress.counts[key];
    });
    const state = panel.querySelector('[data-levels-state]'); if (state) state.textContent = saveState();
  }

  async function changePeriod(next) {
    if (next === periodId) return;
    if (hasUnsaved() && !await confirm('تغييرات لم تُحفظ', 'هل تريد الانتقال لفترة أخرى وترك التقديرات غير المحفوظة؟')) { draw(); return; }
    periodId = next; ring = '';
    await run(() => load(true), '');
    draw();
  }

  async function savePeriod(form) {
    const data = new FormData(form);
    await run(async () => {
      await repo.saveLevelPeriod({ p_id: data.get('id') || null, p_term: term.id, p_name: String(data.get('name') || '').trim(),
        p_starts: data.get('starts_on'), p_ends: data.get('ends_on'), p_open: data.get('is_open') === 'on' });
      await load(true); draw();
    }, data.get('id') ? 'تم تعديل الفترة.' : 'تمت إضافة الفترة.');
  }

  panel.addEventListener('click', async event => {
    const choice = event.target.closest('[data-level-choice]');
    if (choice && editable()) {
      const id = choice.closest('[data-level-student]').dataset.levelStudent;
      const row = rows.get(id);
      row.level = row.level === choice.dataset.levelChoice ? null : choice.dataset.levelChoice;
      updateRow(id);
      if (row.level === 'struggling' && !row.note.trim()) panel.querySelector(`[data-level-student="${CSS.escape(id)}"] [data-level-note]`)?.focus();
      return;
    }
    const filterButton = event.target.closest('[data-levels-filter]');
    if (filterButton) { filter = filterButton.dataset.levelsFilter; draw(); return; }
    if (event.target.closest('[data-levels-suggest]') && editable()) {
      const averages = weeklyAveragesInPeriod({ reviews: context.reviews, evaluations: context.evaluations, period: period() });
      const result = applySuggestions(rows, averages);
      rows = result.rows; draw();
      notify(`تم وضع المقترح لـ ${result.applied} طالبًا. راجعها، وأضف سبب التعثر حيث يلزم، ثم احفظ.`);
      return;
    }
    if (event.target.closest('[data-levels-save]')) { await save(); return; }
    const ringButton = event.target.closest('[data-levels-ring]');
    if (ringButton) { ring = ring === ringButton.dataset.levelsRing ? '' : ringButton.dataset.levelsRing; draw(); panel.querySelector('.levels-ring-detail')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); return; }
    const pdf = event.target.closest('[data-levels-pdf]');
    if (pdf) {
      const levels = (overview?.levels || []).filter(row => row.period_id === periodId);
      const students = overview?.students || [];
      const index = periods.findIndex(row => row.id === periodId);
      const previous = periods[index - 1];
      if (pdf.dataset.levelsPdf === 'ring') {
        const teacherRow = teachers.find(row => row.username === ring);
        openReport(buildStudentLevelsReport({ term, period: period(), ring: { teacher: teacherRow, students: ringStudents(ring, students, levels) } }));
      } else {
        openReport(buildStudentLevelsReport({ term, period: period(),
          summary: summarizeLevels({ teachers, students, levels }), follow: followUpList({ teachers, students, levels }),
          movement: previous ? levelMovement({ students, previous: (overview?.levels || []).filter(row => row.period_id === previous.id), current: levels }) : null }));
      }
      return;
    }
    const toggle = event.target.closest('[data-levels-toggle]');
    if (toggle && admin && !readOnly) {
      const row = periods.find(item => item.id === toggle.dataset.levelsToggle);
      if (!row || !await confirm(row.is_open ? 'إغلاق الفترة' : 'فتح الفترة', row.is_open ? 'لن يستطيع المعلمون تعديل تقديراتهم في هذه الفترة حتى تعيد فتحها.' : 'سيستطيع المعلمون تقدير طلابهم وتعديل تقديراتهم في هذه الفترة.')) return;
      await run(async () => {
        await repo.saveLevelPeriod({ p_id: row.id, p_term: term.id, p_name: row.name, p_starts: row.starts_on, p_ends: row.ends_on, p_open: !row.is_open });
        await load(true); draw();
      }, row.is_open ? 'تم إغلاق الفترة.' : 'تم فتح الفترة للمعلمين.');
      return;
    }
    const edit = event.target.closest('[data-levels-edit]');
    if (edit && admin && !readOnly) {
      const row = periods.find(item => item.id === edit.dataset.levelsEdit);
      const form = panel.querySelector('[data-levels-form]');
      if (!row || !form) return;
      form.elements.id.value = row.id; form.elements.name.value = row.name; form.elements.starts_on.value = row.starts_on;
      form.elements.ends_on.value = row.ends_on; form.elements.is_open.checked = row.is_open;
      form.querySelector('[data-levels-form-submit]').textContent = 'حفظ تعديل الفترة';
      form.querySelector('[data-levels-form-cancel]').hidden = false;
      form.elements.name.focus();
    }
  });
  panel.addEventListener('reset', event => {
    if (!event.target.matches('[data-levels-form]')) return;
    setTimeout(() => {
      event.target.elements.id.value = '';
      event.target.querySelector('[data-levels-form-submit]').textContent = 'إضافة الفترة';
      event.target.querySelector('[data-levels-form-cancel]').hidden = true;
    });
  });
  panel.addEventListener('submit', async event => {
    if (!event.target.matches('[data-levels-form]')) return;
    event.preventDefault();
    if (event.target.elements.ends_on.value < event.target.elements.starts_on.value) { notify('تاريخ نهاية الفترة يجب أن يكون بعد بدايتها.', true); return; }
    await savePeriod(event.target);
  });
  panel.addEventListener('input', event => {
    const note = event.target.closest('[data-level-note]');
    if (!note || !editable()) return;
    const id = note.closest('[data-level-student]').dataset.levelStudent;
    rows.get(id).note = note.value;
    const element = note.closest('.level-row');
    const problem = levelProblem(rows.get(id));
    element.querySelector('.level-problem')?.remove();
    if (problem) element.insertAdjacentHTML('beforeend', `<p class="level-problem" role="alert">${esc(problem)}</p>`);
    const state = panel.querySelector('[data-levels-state]'); if (state) state.textContent = saveState();
  });
  panel.addEventListener('change', event => {
    if (event.target.matches('[data-levels-period]')) changePeriod(event.target.value);
  });

  return {
    // options: { term, teacher (username), teachers, context, reload }
    async show(host, options) {
      // The dashboard asks before leaving unsaved ratings, so a term or teacher change starts clean.
      const termChanged = options.term?.id !== term?.id, teacherChanged = !admin && options.teacher !== teacher;
      term = options.term; teachers = options.teachers || []; context = options.context || context;
      if (termChanged) { periods = []; periodId = ''; ring = ''; }
      if (teacherChanged) { teacher = options.teacher; rows = new Map(); saved = []; sheet = null; filter = 'all'; }
      host.replaceChildren(panel);
      draw();
      try { await load(!!options.reload || termChanged || teacherChanged); }
      catch (error) { notify(error?.message || 'تعذّر تحميل مستويات الطلاب.', true); }
      if (!admin && periodId && !hasUnsaved()) rows = mergeLevelRoster(studentsOf(), saved);
      if (panel.isConnected) draw();
    },
    hasUnsaved,
    discard() { rows = mergeLevelRoster(studentsOf(), saved); },
  };
}
