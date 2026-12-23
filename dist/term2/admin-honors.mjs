// التكريم والترشيح: ترشيحات خيركم لكل الحلقات (الإدارة، ومن له صلاحية العرض من المعلمين) وقوائم التكريم الفصلي (الإدارة).
// الإحصاءات والفلاتر والتقارير من وحدات الشكل الحالي، فالأرقام واحدة في الشكلين.
import { applyEditedNominee, filterNominations, formatTestParts, juzName, nominationFilterLabel, nominationGroups, nominationRoundLabels, nominationType, openRound } from '../assets/khairkom-model.mjs?v=nasfirst';
import { reminderText, teacherNominationStats } from '../assets/khairkom-admin-view.mjs?v=3';
import { levelInfo, levelName, missingLevels, validLevel } from '../assets/khairkom-levels.mjs?v=1';
import { nomineesText } from '../assets/khairkom-round-four.mjs?v=levels1';
import { whatsappLink, whatsappNumber } from '../assets/whatsapp-message.mjs';
import { compareByClass } from '../assets/class-order.mjs?v=1';
import { findStudents } from './admin-messages.mjs?v=2';

export const HONOR_TABS = { khairkom: 'ترشيحات خيركم', honors: 'التكريم الفصلي' };
const NO_FILTER = () => ({ parts: [], mode: 'all', teacher: '', className: '' });

// The round to show first: the one open now, else the latest that has nominations, else the first.
export const roundList = access => [1, 2, 3, 4].filter(n => n < 3 || access[n] !== undefined);
export const firstRound = (access, latest) => [4, 3, 2].find(n => access[n] === true) || (roundList(access).includes(latest) ? latest : 1);
// One line for each ring: its honoured students by name, and the teacher's note.
export function honorRings(school, { honors, students }) {
  const names = new Map(students.map(s => [s.id, s]));
  return school.map(r => { const own = honors.filter(h => h.teacher_username === r.username); return { ...r, note: own.find(h => h.note)?.note || '', chosen: own.map(h => names.get(h.student_id)).filter(Boolean).sort((a, b) => a.full_name.localeCompare(b.full_name, 'ar')) }; });
}
export function honorsReport({ reportArticle, reportCell, reportEmpty, reportTable, escapeHtml }, { term, rings }) {
  const rows = [...rings].sort((a, b) => compareByClass({ class_name: a.ring, full_name: a.name }, { class_name: b.ring, full_name: b.name })).flatMap(r => r.chosen.map(s => ({ s, r }))), chose = rings.filter(r => r.chosen.length).length;
  return reportArticle({ tone: 'gold', kicker: 'ثمرة فصل من الاجتهاد', title: 'المكرّمون في الفصل الدراسي', meta: [term.name], stats: [[rows.length, 'طلاب مكرّمون', 'gold'], [chose, 'حلقات اختارت', 'green'], [rings.length - chose, 'حلقات لم تختر بعد', 'coral']],
    body: rows.length ? reportTable([['م', 6], ['الطالب المكرّم', 40, 'start'], ['الفصل', 12], ['الحلقة', 14], ['المعلم', 28, 'start']], rows.map(({ s, r }, n) => `<tr>${reportCell(n + 1, 'rs-no')}<th scope="row">${escapeHtml(s.full_name)}</th>${reportCell(s.source_class || r.ring)}${reportCell(r.ring)}${reportCell(r.name, 'rs-start')}</tr>`)) : reportEmpty('لم تُحفظ أي قائمة تكريم بعد.'), note: 'اختيار المكرّمين للمعلم، بالنظر إلى النقاط والتحسن والاستمرارية.' });
}

export function createAdminHonors({ api, state, ui, editor }) {
  const { ar, esc, i, per, pct, meter, head, pressed, teachersN, ask, buttons, confirm, toast, guarded, errorText, failed, render, tabs } = ui;
  let round = 0, access = null, board = null, list = null, phones = new Map(), on = false, turn = 0, asked = '', problem = '', making = '';
  let pane = 'teachers', show = 'all', filters = NO_FILTER(), honorShow = 'all', candidates = [], picked = null;
  const boss = () => state().role === 'admin', honours = () => boss() && state().section === 'honors', key = () => honours() ? `h|${state().term.id}` : `k|${state().term.id}|${round}`;
  const label = () => nominationRoundLabels[round], roundOpen = () => round === 1 ? state().weekOpen() : access?.[round] === true, manage = () => round === 1 || roundOpen();
  const mayEdit = () => (boss() || state().can.khairkomEdit) && manage(), mayAdd = () => (boss() || state().can.khairkomAdd) && manage();
  const waitBox = () => `<div class="wkno"><p role="status">${problem ? esc(problem) : 'جارٍ التحميل…'}</p>${problem ? '<button class="btn" data-a="hnRetry">أعد المحاولة</button>' : ''}</div>`;
  const pdf = (id, text) => `<button class="btn" data-a="hnPdf" data-v="${id}" ${making ? 'disabled' : ''}>${making === id ? 'جارٍ تجهيز الملف…' : text}</button>`;
  const seg = (action, items, now, name) => `<div class="seg" role="group" aria-label="${name}">${items.map(([v, t]) => `<button data-a="${action}" data-v="${v}" ${pressed(now === v)}>${t}</button>`).join('')}</div>`;
  const teacherOf = username => board.teachers.find(t => t.username === username), studentOf = id => board.students.find(s => s.id === id);
  const matching = () => filterNominations(board, board.teachers, filters, round);
  const stats = () => { const size = new Map(state().school.map(r => [r.username, r.size])); return teacherNominationStats({ teachers: board.teachers, rows: board.rows, sets: board.sets, period: round }).map(r => ({ ...r, size: size.get(r.username) || 0 })); };

  // ---------- ترشيحات خيركم ----------
  const roundSelect = () => access ? `<select class="wk" id="khRound" aria-label="دورة الترشيح">${roundList(access).map(n => `<option value="${n}" ${n === round ? 'selected' : ''}>${nominationRoundLabels[n]}</option>`).join('')}</select> <span class="ck ${round === 1 || roundOpen() ? 'y' : 'g'}">${round === 1 ? 'مرتبط بالأسبوع الرابع' : roundOpen() ? 'مفتوح للمعلمين' : `${i('lock')}مغلق`}</span>` : 'جمعية خيركم';
  function teachersPart(rows) {
    const count = k => k === 'all' ? rows.length : rows.filter(r => r.status === k).length, order = { pending: 0, done: 1, empty: 2 };
    const shown = rows.filter(r => show === 'all' || r.status === show).sort((a, b) => order[a.status] - order[b.status] || compareByClass({ class_name: a.ring, full_name: a.full_name }, { class_name: b.ring, full_name: b.full_name })), missing = missingLevels(board.rows).length;
    return `<div class="wkbar">${seg('hnShow', [['all', `الكل ${ar(count('all'))}`], ['pending', `بقي ${ar(count('pending'))}`], ['done', `رشّح ${ar(count('done'))}`], ['empty', `بلا مرشحين ${ar(count('empty'))}`]], show, 'أي المعلمين')}<div class="act">${pdf('progress', 'إنجاز المعلمين PDF')}
      ${round === 4 ? `<button class="btn l" data-a="hnLevels">${access.levels ? 'أغلق تحديد المستويات' : 'افتح تحديد المستويات'}</button>` : ''}${round === 1 ? '' : `<button class="btn l" data-a="hnRound">${i('lock')}${roundOpen() ? 'أغلق الترشيح' : 'افتح الترشيح'}</button>`}</div></div>
    ${round === 4 && access.levels ? `<p class="wrn"><span>المعلمون يستطيعون الآن تحديد مستوى التلاوة لمرشحيهم${missing ? `. بقي ${nomineesText(missing)} بلا مستوى` : '، واكتملت المستويات'}.</span></p>` : ''}
    <div class="rep wkt khtq" tabindex="0" aria-label="ترشيحات المعلمين"><table><thead><tr><th>الحلقة</th><th>المعلم</th><th>الحالة</th><th>حفظ</th>${openRound(round) ? '<th>تلاوة</th>' : ''}<th>من الحلقة</th><th></th></tr></thead><tbody>${shown.map(r => `<tr><td><b>${esc(r.ring)}</b></td><td>${esc(r.full_name)}</td><td><span class="ck ${r.status === 'pending' ? '' : r.status === 'done' ? 'y' : 'g'}">${r.status === 'pending' ? 'لم يراجع بعد' : r.status === 'done' ? 'حفظ ترشيحاته' : 'راجع، بلا مرشحين'}</span>${r.missingLevels ? ` <span class="ck m">${ar(r.missingLevels)} بلا مستوى</span>` : ''}</td>
      <td>${r.memorization ? ar(r.memorization) : '–'}</td>${openRound(round) ? `<td>${r.recitation ? ar(r.recitation) : '–'}</td>` : ''}<td>${r.total && r.size ? `${ar(r.total)} من ${ar(r.size)}` : '–'}</td><td class="e">${r.total ? `<button class="btn x s" data-a="hnTeacher" data-v="${esc(r.username)}" aria-label="مرشحو ${esc(r.full_name)}">اعرض المرشحين</button>` : r.status === 'pending' && whatsappNumber(phones.get(r.username)) ? `<button class="btn x s" data-a="hnRemind" data-v="${esc(r.username)}" aria-label="ذكّر ${esc(r.full_name)}">ذكّره بواتساب</button>` : ''}</td></tr>`).join('') || '<tr><td class="none" colspan="7">لا يوجد معلم هنا</td></tr>'}</tbody></table></div>`;
  }
  function nomineesPart() {
    const type = pane === 'recitation' && openRound(round) ? 'recitation' : 'memorization', reciting = type === 'recitation', rows = nominationGroups(matching(), round).find(g => g.type === type)?.rows || [], levels = reciting && round === 4, any = filters.teacher || filters.className || filters.parts.length;
    const classes = [...new Set(board.students.map(s => s.source_class).filter(Boolean))].sort(), owners = board.teachers.filter(t => board.rows.some(r => r.teacher_username === t.username)), option = (v, t, now) => `<option value="${esc(v)}" ${v === now ? 'selected' : ''}>${esc(t)}</option>`;
    return `<div class="wkbar"><div class="khf"><select id="khTeacher" aria-label="المعلم"><option value="">كل المعلمين</option>${owners.map(t => option(t.username, t.full_name, filters.teacher)).join('')}</select><select id="khClass" aria-label="الفصل"><option value="">كل الفصول</option>${classes.map(c => option(c, c, filters.className)).join('')}</select>${reciting ? '' : `<button class="btn l" data-a="hnParts">${filters.parts.length ? `الأجزاء: ${ar(filters.parts.length)}` : 'كل الأجزاء'}</button>`}${any ? '<button class="lk" data-a="hnClear">امسح الاختيار</button>' : ''}</div>
      <div class="act">${pdf('nominees', 'تقرير المرشحين PDF')}${mayAdd() ? '<button class="btn l" data-a="hnAdd">أضف طالبًا</button>' : ''}</div></div>
    <div class="rep wkt khtq khn" tabindex="0" aria-label="المرشحون"><table><thead><tr><th>الطالب</th><th>الفصل</th><th>رقم الهوية</th><th>المعلم</th>${reciting ? levels ? '<th>مستوى التلاوة</th>' : '' : '<th>أجزاء الاختبار</th>'}<th></th></tr></thead><tbody>${rows.map(r => { const s = studentOf(r.student_id), t = teacherOf(r.teacher_username), id = `data-v="${esc(r.set_id)}" data-k="${esc(r.student_id)}"`, name = esc(s?.full_name || 'طالب مؤرشف');
      return `<tr><td><b>${name}</b></td><td>${esc(s?.source_class || t?.class_name || '–')}</td><td><bdi dir="ltr">${esc(r.identity_number || '')}</bdi>${r.identity_number ? '' : '<span class="ck">لم يُسجّل</span>'}</td><td>${esc(t?.full_name || r.teacher_username)}</td>${reciting ? levels ? `<td>${validLevel(r.recitation_level) ? `<b>${esc(levelName(r.recitation_level))}</b><small>${esc(levelInfo(r.recitation_level).syllabus)}</small>` : '<span class="ck">لم يُحدّد</span>'}</td>` : '' : `<td class="pt5">${esc(formatTestParts(r.test_parts, round === 4 ? 3 : round))}</td>`}
      <td class="e"><div class="act">${levels && boss() && !r.external ? `<button class="btn x s" data-a="hnLevel" ${id} aria-label="مستوى ${name}">${validLevel(r.recitation_level) ? 'غيّر المستوى' : 'حدّد المستوى'}</button>` : ''}${mayEdit() ? `<button class="btn x s" data-a="hnEdit" ${id} aria-label="عدّل ${name}">عدّل</button>` : ''}</div></td></tr>`; }).join('') || `<tr><td class="none" colspan="6">${any ? 'لا يوجد مرشح بهذا الاختيار' : 'لا مرشحين هنا بعد'}</td></tr>`}</tbody></table></div>`;
  }
  function khairkomPart() {
    if (!board || board.key !== key()) return waitBox();
    const rows = stats(), done = rows.filter(r => r.status !== 'pending').length, [memo, recite] = nominationGroups(board.rows, round), missing = round === 4 ? missingLevels(board.rows).length : 0;
    const cards = [...(boss() ? [['teachers', 'راجعوا ترشيحاتهم', 'check', 'gr', per(pct(done, rows.length)), `${ar(done)} من ${teachersN(rows.length)}`, meter(pct(done, rows.length))]] : []), ['memorization', 'مرشحو الحفظ', 'book', 'tq', ar(memo.rows.length), nomineeWord(memo.rows.length), ''], ...(recite ? [['recitation', 'مرشحو تحسين التلاوة', 'msg', 'pu', ar(recite.rows.length), missing ? `${ar(missing)} بلا مستوى` : nomineeWord(recite.rows.length), '']] : [])];
    if (!cards.some(c => c[0] === pane)) pane = cards[0][0];
    return `<div class="bases wkc4 khc" style="--k:${cards.length}">${cards.map(([id, title, icon, tone, big, small, bar]) => `<button class="t-${tone}" data-a="hnPane" data-v="${id}" ${pressed(pane === id)}><span>${i(icon)}${title}</span><b>${big}</b> <small>${small}</small>${bar}</button>`).join('')}</div>${pane === 'teachers' ? teachersPart(rows) : nomineesPart()}`;
  }
  const nomineeWord = n => n === 1 ? 'مرشح' : n === 2 ? 'مرشحان' : n >= 3 && n <= 10 ? 'مرشحين' : 'مرشحًا';

  // ---------- التكريم الفصلي ----------
  function honorsPart() {
    if (list?.key !== key()) return waitBox();
    const rings = honorRings(state().school, list), chose = rings.filter(r => r.chosen.length), shown = rings.filter(r => honorShow === 'all' || (honorShow === 'done') === !!r.chosen.length);
    return `<div class="wkbar">${seg('hnHonor', [['all', `كل الحلقات ${ar(rings.length)}`], ['done', `اختارت ${ar(chose.length)}`], ['left', `لم تختر ${ar(rings.length - chose.length)}`]], honorShow, 'أي الحلقات')}<div class="act">${pdf('honors', 'قائمة المكرّمين PDF')}</div></div>
    <div class="rep wkt khsa khh" tabindex="0" aria-label="المكرّمون"><table><thead><tr><th>الحلقة</th><th>المعلم</th><th>العدد</th><th>المكرّمون</th></tr></thead><tbody>${shown.map(r => `<tr><td><b>${esc(r.ring)}</b></td><td>${esc(r.name)}</td><td>${r.chosen.length ? ar(r.chosen.length) : '–'}</td><td>${r.chosen.length ? `<div class="khp">${r.chosen.map(s => `<span>${i('star')}${esc(s.full_name)}</span>`).join('')}</div>${r.note ? `<small>${esc(r.note)}</small>` : ''}` : '<span class="ck g">لم يختر المعلم بعد</span>'}</td></tr>`).join('') || '<tr><td class="none" colspan="4">لا توجد حلقات هنا</td></tr>'}</tbody></table></div>`;
  }
  const page = () => `<div class="full wkp2 hnp">${head(honours() ? esc(state().term.name) : roundSelect(), boss() ? 'التكريم والترشيح' : 'مرشحو كل الحلقات', tabs())}${honours() ? honorsPart() : khairkomPart()}</div>`;

  // ---------- البيانات ----------
  async function load(quiet = false) {
    const mine = ++turn, { term } = state(), wanted = honours(); asked = key(); if (!quiet) problem = '';
    try {
      if (wanted) {
        const next = { key: key(), ...await api.honorsList(term.id) }; if (mine !== turn) return;
        const same = quiet && JSON.stringify(next) === JSON.stringify(list); list = next; if (on && honours() && !same) render(); return;
      }
      const [state4, latest, contacts] = await Promise.all([api.khairkomRoundState(term.id), round ? round : api.khairkomLatestRound(term.id), boss() ? api.teacherContacts().catch(() => []) : []]);
      const at = round || firstRound(state4, latest), data = await api.khairkomReport(term.id, at); if (mine !== turn) return;
      const next = { key: `k|${term.id}|${at}`, ...data }, same = quiet && JSON.stringify([next, state4]) === JSON.stringify([board, access]);
      round = at; access = state4; board = next; phones = new Map((contacts || []).map(c => [c.username, c.phone])); asked = key(); if (on && !honours() && !same) render();
    } catch (error) { if (mine !== turn || failed(error) || quiet) return; problem = errorText(error); render(); }
  }
  async function makePdf(kind) {
    if (making) return; making = kind; render();
    try {
      const sheets = await import('../assets/report-sheet.mjs?v=1'), { term } = state(); let markup;
      if (kind === 'honors') markup = honorsReport(sheets, { term, rings: honorRings(state().school, await api.honorsList(term.id)) });
      else {
        const at = round, snapshot = await api.khairkomReport(term.id, at);
        if (kind === 'progress') markup = (await import('../assets/khairkom-teachers-report.mjs?v=sheets1')).khairkomTeachersMarkup({ term, snapshot, roundLabel: nominationRoundLabels[at] });
        else markup = (await import('../assets/report-layout.mjs?v=sheets1')).buildKhairkomReport({ term, teachers: snapshot.teachers, data: { ...snapshot, rows: filterNominations(snapshot, snapshot.teachers, filters, at) }, period: at, filterLabel: `${nominationRoundLabels[at]} · ${nominationFilterLabel(filters, snapshot.teachers, at)}` });
      }
      await sheets.downloadSheets(await sheets.layoutReport(markup), (n, all) => { const b = document.querySelector(`[data-a=hnPdf][data-v=${kind}]`); if (b && all > 1) b.textContent = `صفحة ${ar(n)} من ${ar(all)}…`; });
    } catch (error) { if (!failed(error)) toast('تعذر تجهيز الملف. تحقق من الاتصال وحاول مرة أخرى'); }
    finally { making = ''; render(); }
  }
  const rowOf = (set, student) => board?.rows.find(r => r.set_id === set && r.student_id === student);
  const results = q => q.trim() ? findStudents(q, candidates).slice(0, 5).map(s => `<button type="button" data-a="hnChoose" data-v="${esc(s.id)}">${esc(s.name)}<small>${esc(s.cls)}</small></button>`).join('') || '<p class="hint">لا يوجد طالب بهذا الاسم متاح للترشيح</p>' : '';

  return {
    page,
    mounted() { on = true; if ((honours() ? list : board)?.key !== key() && asked !== key()) load(); },
    left() { on = false; asked = ''; },
    refresh() { if (on && !making && (honours() ? list : board)) load(true); },
    reset() { turn++; on = false; round = 0; access = board = list = null; asked = problem = making = ''; pane = 'teachers'; show = honorShow = 'all'; filters = NO_FILTER(); phones = new Map(); },
    change(id, value) {
      if (id === 'khRound') { round = +value; filters = NO_FILTER(); load(); render(); return true; }
      if (id === 'khTeacher') filters = { ...filters, teacher: value }; else if (id === 'khClass') filters = { ...filters, className: value }; else return false;
      render(); return true;
    },
    input(el) { if (el.id !== 'hnFind') return false; picked = null; document.querySelector('#hnFound').innerHTML = results(el.value); return true; },
    actions: {
      hnRetry() { load(); render(); }, hnPane(v) { pane = v; render(); }, hnShow(v) { show = v; render(); }, hnHonor(v) { honorShow = v; render(); },
      hnClear() { filters = NO_FILTER(); render(); }, hnPdf(v) { return makePdf(v); },
      hnTeacher(v) { filters = { ...NO_FILTER(), teacher: v }; pane = nominationGroups(matching(), round)[0].rows.length ? 'memorization' : 'recitation'; render(); },
      async hnParts() {
        const used = [...new Set([...board.rows.flatMap(r => r.test_parts || []), ...filters.parts])].sort((a, b) => b - a);
        if (!used.length) return toast('لم تُسجّل أجزاء في هذه الدورة بعد');
        const answer = await ask(`<h2>أي أجزاء؟</h2><div class="cf khx">${used.map(n => `<label class="xl"><input type="checkbox" name="p${n}" ${filters.parts.includes(n) ? 'checked' : ''}><b>${n === 31 ? 'من الناس للضحى' : `${ar(n)}، ${esc(juzName(n))}`}</b></label>`).join('')}</div><label>من يظهر<select name="mode"><option value="all">من يُختبر فيها كلها</option><option value="any" ${filters.mode === 'any' ? 'selected' : ''}>من يُختبر في أي جزء منها</option></select></label>${buttons('اعرضهم')}`);
        if (answer.value) { filters = { ...filters, mode: answer.mode, parts: used.filter(n => answer[`p${n}`]) }; render(); }
      },
      async hnRound() {
        const open = !roundOpen(), at = round, set = { 2: api.setKhairkomSecondMonthOpen, 3: api.setKhairkomThirdRoundOpen, 4: api.setKhairkomFourthRoundOpen }[at];
        if (!await confirm(`${open ? 'فتح' : 'إغلاق'} ${label()}؟`, open ? 'يستطيع كل المعلمين حفظ ترشيحاتهم وتعديلها.' : 'يتوقف الحفظ والتعديل، ويبقى المحفوظ ظاهرًا للمعلمين.', open ? 'افتح الترشيح' : 'أغلق الترشيح')) return;
        await guarded(async () => { await set(state().term.id, open); access = { ...access, [at]: open }; toast(open ? 'فُتح الترشيح للمعلمين' : 'أُغلق الترشيح'); });
      },
      async hnLevels() {
        const open = !access.levels;
        if (!await confirm(open ? 'فتح تحديد المستويات؟' : 'إغلاق تحديد المستويات؟', open ? 'يحدّد كل معلم مستوى التلاوة لمرشحيه المحفوظين فقط، ولا يغيّر الترشيح نفسه.' : 'لا يستطيع المعلمون تغيير المستويات، وتستطيع الإدارة ذلك في أي وقت.', open ? 'افتح' : 'أغلق')) return;
        await guarded(async () => { await api.setKhairkomLevelsOpen(state().term.id, open); access = { ...access, levels: open }; toast(open ? 'فُتح تحديد المستويات' : 'أُغلق تحديد المستويات'); });
      },
      async hnRemind(v) {
        const t = teacherOf(v), phone = phones.get(v), answer = await ask(`<h2>تذكير ${esc(t.full_name)}</h2><p>يفتح واتساب والرسالة جاهزة، وأنت من يضغط الإرسال.</p><label>نص الرسالة<textarea name="message" rows="7" maxlength="1500">${esc(reminderText({ name: t.full_name, ring: t.ring_name || t.class_name, round: label() }))}</textarea></label>${buttons('افتح واتساب')}`, { need: f => f.message.trim() ? '' : 'اكتب نص الرسالة.' });
        if (answer.value) window.open(whatsappLink(phone, answer.message), '_blank', 'noopener');
      },
      async hnLevel(set, student) {
        const r = rowOf(set, student), s = studentOf(student); if (!r) return;
        const level = await editor.level({ title: `مستوى ${s?.full_name || 'الطالب'}`, text: `حلقة ${esc(teacherOf(r.teacher_username)?.class_name || '')}، ${esc(teacherOf(r.teacher_username)?.full_name || '')}`, current: r.recitation_level });
        if (!level) return;
        await guarded(async () => { const saved = await api.saveKhairkomLevels(state().term.id, r.teacher_username, [{ student_id: student, level }]); if (saved?.saved !== true) throw new Error('لم يصل تأكيد الحفظ. أعد فتح الصفحة للتأكد.'); board = { ...board, rows: board.rows.map(x => x.set_id === set && x.student_id === student ? { ...x, recitation_level: level } : x) }; toast(`حُفظ ${levelName(level)}`); });
      },
      async hnEdit(set, student) {
        const r = rowOf(set, student), s = studentOf(student), at = round; if (!r) return;
        const answer = await editor.open({ title: 'تعديل المرشح', text: 'تعديل الاسم يخص تقرير الترشيحات فقط، ولا يغيّر قائمة الحلقة.', before: `<label>اسم الطالب<input name="full_name" maxlength="150" value="${esc(s?.full_name || '')}"></label>`, period: at, withLevel: false,
          value: { type: nominationType(at, r.test_parts), parts: r.test_parts, identity: r.identity_number }, yes: 'احفظ التعديل', need: f => f.full_name.trim().length < 3 ? 'اكتب اسم الطالب كاملًا.' : '' });
        if (!answer.value) return;
        const args = { p_set: set, p_student: student, p_name: answer.full_name.trim(), p_identity: answer.identity, p_parts: answer.parts, p_version: board.sets.find(x => x.id === set)?.version };
        await guarded(async () => { board = applyEditedNominee(board, await api.updateKhairkomNominee(args), args); toast('حُفظ التعديل'); });
      },
      hnWho(v) { for (const b of document.querySelectorAll('#dlg [data-a=hnWho]')) b.setAttribute('aria-pressed', b.dataset.v === v); document.querySelector('#hnOld').hidden = v === 'new'; document.querySelector('#hnNew').hidden = v !== 'new'; document.querySelector('#dlg [name=who]').value = v; },
      hnChoose(v) { picked = candidates.find(s => s.id === v); document.querySelector('#hnFind').value = picked.name; document.querySelector('#hnFound').innerHTML = ''; },
      async hnAdd() {
        const at = round, term = state().term.id; let ready = false;
        ready = await guarded(async () => { candidates = (await api.khairkomCandidates(term, at)).map(s => ({ id: s.id, name: s.full_name, cls: s.source_class || teacherOf(s.teacher_username)?.class_name || '' })); });
        if (!ready) return; picked = null;
        const answer = await editor.open({ title: `إضافة طالب إلى ${label()}`, period: at, withLevel: false, yes: 'أضف الطالب', before: `<input type="hidden" name="who" value="old"><div class="seg" role="group" aria-label="من تضيف">${[['old', 'طالب من الحلقات'], ['new', 'اسم غير مسجل']].map(([v, t], n) => `<button type="button" data-a="hnWho" data-v="${v}" ${pressed(!n)}>${t}</button>`).join('')}</div>
          <div id="hnOld"><label>اسم الطالب<input id="hnFind" type="search" autocomplete="off" placeholder="اكتب أول الاسم ثم اختره"></label><div class="khr" id="hnFound"></div></div><div id="hnNew" class="kh2" hidden><label>اسم الطالب كاملًا<input name="full_name" maxlength="150"></label><label>الفصل، إن وُجد<input name="class_name" maxlength="100"></label></div>`,
          need: f => f.who === 'new' ? f.full_name.trim().length < 3 ? 'اكتب اسم الطالب كاملًا.' : '' : picked ? '' : 'اختر الطالب من القائمة.' });
        if (!answer.value) return;
        const fresh = answer.who === 'new';
        await guarded(async () => { await api.addKhairkomNomination({ p_period: at, p_term: term, p_student: fresh ? null : picked.id, p_name: fresh ? answer.full_name.trim() : null, p_class: fresh ? answer.class_name.trim() : null, p_identity: answer.identity, p_parts: answer.parts }); filters = NO_FILTER(); pane = answer.type; await load(true); toast('أُضيف الطالب إلى الترشيحات'); });
      },
    },
  };
}
