// منصة يسرناه بشكل «الرواق»: الدخول، والاختيار بين الشكلين، ولوحة المعلم، ولوحة الإدارة.
// ما لم يُنقل بعد إلى هذا الشكل يفتح في الشكل الحالي، بنفس الحساب ومن غير تسجيل دخول جديد.
import { createApi } from './api.mjs?v=9';
import { createWeekSync, isNetworkError } from './week-sync.mjs';
import { isComplete, scoreTotal, sheetRows, sheetStudents, shortNames } from './week-model.mjs';
import { SCORE_FIELDS, termWeeks, weekNumber } from '../assets/evaluation-model.mjs';
import { isPeriodTwo, mergeMonthlyRoster, monthlyAbsent, monthlyLabel, monthlyProblem, monthlyStudentPayload, reportMonths, rosterMonth } from '../assets/monthly-model.mjs';
import { amountSummary, openMonthlyEditor } from '../assets/monthly-editor.mjs?v=4';
import { createPageHistory } from '../assets/page-history.mjs?v=1';
import { startMemorization } from '../assets/period-two-model.mjs';
import { needsStart } from '../assets/period-two-view.mjs';
import { monthHistoryOnly } from '../assets/class-change.mjs';
import { LEVELS, levelLabel } from '../assets/student-levels-model.mjs';
import { rememberLook, rememberedLook } from '../assets/look-choice.mjs?v=3';
import { AYAT, ICONS } from './ui-data.mjs';
import { createAdminWeek, WEEK_TABS } from './admin-week.mjs?v=2';
import { ACCOUNT_TABS, createAdminAccounts } from './admin-accounts.mjs?v=1';
import { createAdminMessages, MESSAGE_TABS } from './admin-messages.mjs?v=2';
import { createAdminHonors, HONOR_TABS } from './admin-honors.mjs?v=1';
import { createTeacherHonors, OWN_HONOR_TABS } from './teacher-honors.mjs?v=1';
import { createNomineeEditor } from './nominee-editor.mjs?v=1';
import { createAdminRing } from './admin-ring.mjs?v=1';
import { createAdminPeriod, PERIOD_TABS } from './admin-period.mjs?v=2';

window.__riwaqReady = true; // index.html offers the current look when this file never runs
const $ = query => document.querySelector(query);
const ar = value => String(value).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]).replace('.', '٫');
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const i = name => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;
Object.assign(ICONS, { cal: 'M4 5h16v16H4zM4 10h16M8 3v4M16 3v4', lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3', gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5M9 19.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
  user: 'M12 12a4.500 4.500 0 1 0 0-9 4.500 4.500 0 0 0 0 9M4 21c0-4.500 3.500-7 8-7s8 2.500 8 7', cup: 'M7 4h10v5a5 5 0 0 1-10 0zM7 6H4c0 3 1 5 3.500 5M17 6h3c0 3-1 5-3.500 5M12 14v6M8 20h8', inbox: 'M4 13 7 5h10l3 8v6H4zM4 13h5l1 3h4l1-3h5', box: 'M3 5h18v4H3zM5 9v10h14V9M10 13h4', alert: 'M12 4 2.500 20h19zM12 10v5M12 17.500v.2' });
const cnt = (n, one, two, few, many) => n === 1 ? one : n === 2 ? two : `${ar(n)} ${n >= 3 && n <= 10 ? few : many}`;
const students = n => cnt(n, 'طالب واحد', 'طالبان', 'طلاب', 'طالبًا');
const rings = n => n ? cnt(n, 'حلقة واحدة', 'حلقتان', 'حلقات', 'حلقة') : 'لا حلقات';
const day = date => new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date());
const P = Object.fromEntries(['door', 'zayed', 'cairo', 'madinah', 'columns', 'mushaf', 'old-look', 'new-look'].map(n => [n, `img/riwaq/${n}.webp`]));
const LOGO = 'img/logo-color.webp', SCHOOL = 'img/school-color.webp', OLD = '../?look=old';
const WEEK_NAMES = ['', 'الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر', 'الحادي عشر', 'الثاني عشر', 'الثالث عشر', 'الرابع عشر', 'الخامس عشر', 'السادس عشر', 'السابع عشر', 'الثامن عشر'];
const FIELD_NAMES = { ...Object.fromEntries(SCORE_FIELDS.map(f => [f.key, f.label])), bonus_memorization: 'تميّز الحفظ', bonus_revision: 'تميّز المراجعة' };
const RATING = ['', 'لم يعجبه', 'مقبول', 'أعجبه'];
const REASONS = [['other_ring', 'ينتقل إلى حلقة أخرى'], ['left_school', 'ترك المدرسة'], ['mistake', 'أُضيف بالخطأ'], ['other', 'سبب آخر']];
const NAV = { teacher: [['week', 'هذا الأسبوع', 'cal'], ['studs', 'طلابي', 'users'], ['month', 'تقرير الفترة', 'book'], ['all', 'كل الأقسام', 'grid']], admin: [['today', 'نظرة عامة', 'cal'], ['rings', 'الحلقات', 'users'], ['set', 'الإعدادات', 'gear'], ['all', 'كل الأقسام', 'grid']] };
// Sections written once for the platform and shown here inside the new look: [id, title, line, icon, tone, who].
const SECTIONS = {
  teacher: [
    ['khairkom', 'ترشيحات خيركم', 'رشّح طلاب حلقتك', 'medal', 'tq'], ['honors', 'التكريم الفصلي', 'اختر المكرّمين', 'star', 'sa'], ['levels', 'مستوى الطالب', 'ممتاز، متوسط، متعثر', 'steps', 'gr'],
    ['setup', 'أسماء الطلاب', 'تعديل الأسماء والطلبات', 'users', 'co', p => !p.acting], ['evaluation', 'التقييم بالتفصيل', 'مع سجل الأسابيع', 'check', 'gr'], ['support', 'الدعم الفني', 'أبلغ عن مشكلة', 'msg', 'pu'], ['account', 'حسابي', 'بياناتك وكلمة المرور', 'lock', 'nk', p => !p.acting],
    ['champions', 'فرسان الأسبوع', 'كل الحلقات', 'star', 'co', p => p.roster], ['khairkomReport', 'مرشحو كل الحلقات', 'تقرير خيركم', 'medal', 'tq', p => p.khairkom],
    ['nimrWeekly', 'التقرير الأسبوعي', 'اكتبه وأرسله للإدارة', 'file', 'pu', p => p.nimr], ['monthlyReport', 'تقارير كل الحلقات', 'الحفظ والمراجعة', 'book', 'pu', p => p.nimr], ['monthlyProgress', 'إنجاز التقارير', 'من أكمل ومن بقي', 'chart', 'gr', p => p.nimr]],
  // In the order of GROUPS. «حسابي» has no group: it opens from the header.
  admin: [
    ['reports', 'إنجاز الأسبوع', 'من اعتمد، وملفات PDF', 'chart', 'gr'], ['champions', 'فرسان الأسبوع', 'أسماء كل الحلقات', 'star', 'gr'], ['evaluation', 'درجات الطلاب', 'تقييم كل حلقة', 'check', 'gr'], ['nimrWeekly', 'تقرير أ. النمر', 'مراجعة واعتماد', 'file', 'gr'],
    ['monthlyProgress', 'إنجاز الفترة', 'من أكمل ومن بقي', 'cal', 'pu'], ['monthly', 'الحفظ والمراجعة', 'تقرير كل حلقة', 'book', 'pu'], ['monthlyComparison', 'مقارنة الفترات', 'بين فترتين', 'swap', 'pu'], ['levels', 'مستوى الطلاب', 'ممتاز، متوسط، متعثر', 'steps', 'pu'],
    ['honors', 'التكريم الفصلي', 'قوائم المكرّمين', 'cup', 'sa'], ['khairkom', 'ترشيحات خيركم', 'المرشحون والمستويات', 'medal', 'sa'],
    ['rosterRequests', 'طلبات المعلمين', 'إضافة ونقل وحذف', 'inbox', 'co'], ['setup', 'قوائم الطلاب', 'إضافة وتعديل الأسماء', 'users', 'co'], ['studentControl', 'النقل والأرشيف', 'وحذف الأسماء المكررة', 'box', 'co', p => p.control],
    ['supportInbox', 'رسائل أولياء الأمور', 'الدعم الفني', 'msg', 'tq', p => p.support], ['platformIssues', 'رسائل المعلمين', 'مشاكل المنصة', 'alert', 'tq', p => p.support],
    ['teacherAccounts', 'حسابات المعلمين', 'الدخول وكلمات المرور', 'lock', 'nk', p => p.accounts], ['account', 'حسابي', 'كلمة المرور', 'user', '']],
};
// The administration's sections by subject, one colour each: [title, tone].
const GROUPS = [['متابعة الأسبوع', 'gr'], ['تقارير الفترة', 'pu'], ['التكريم والترشيح', 'sa'], ['الطلاب', 'co'], ['الرسائل', 'tq'], ['الحسابات', 'nk']];

let can = {}, section = '', switching = false;
let api, me = null, term = null, weeks = [], week = '', states = [], months = [], month = '', monthStates = [];
let view = '', sub = '', cur = null, pickedStudent = '', busy = false, ticket = 0, quiet = false, undo = null, toastTimer;
let data = null, sync = null, monthly = null, starts = new Map(), changes = [], exceptions = [], period = null, level = null, requests = [], look = { audience: 'none', teachers: [] };
let control = null, setTab = 'open';
let school = [], lateOnly = false, moveFrom = '', movers = [], rating = 0;

const errorText = error => isNetworkError(error) ? 'تعذر الاتصال بالإنترنت. تأكد من الشبكة ثم أعد المحاولة.'
  : /[\u0600-\u06ff]/.test(error?.message || '') ? error.message : 'حدث خطأ غير متوقع. أعد المحاولة بعد قليل.';
const expired = error => error?.status === 401 || ['PGRST301', 'PGRST303', 'bad_jwt', 'refresh_token_not_found', 'session_not_found'].includes(error?.code);
const weekTitle = value => { const n = weekNumber(term, weeks.indexOf(value)); return `الأسبوع ${WEEK_NAMES[n] || ar(n)}`; };
const isOpen = value => states.find(row => row.week_start === value)?.is_open !== false;
const canEdit = () => isOpen(week) && week <= today();
const monthOpen = value => monthStates.find(row => row.month_start === value)?.is_open !== false;
const roster = () => sheetStudents(data.students, data.evaluations, sync.review);
const complete = s => isComplete(sync.rows.get(s.id) || {});
const doneCount = () => roster().filter(complete).length;
const active = () => data.students.filter(s => s.active);
const student = id => data.students.find(s => s.id === id);
const monthOptions = () => ({ requireRange: monthly?.rangeRequired, periodTwo: isPeriodTwo(term, month) });
const monthRows = () => mergeMonthlyRoster(data.students, monthly?.entries || [], [], { historyOnly: monthHistoryOnly(changes, me.username, month), month: rosterMonth(exceptions, me.username, month) });
const monthDone = row => !monthlyProblem(row, monthOptions());
const first = name => name.replace(/^أ\.\s*/, '').split(' ')[0];

function toast(text, back) { undo = back || null; $('#toast').innerHTML = `<div>${esc(text)}${back ? '<button data-a="undo">تراجع</button>' : ''}</div>`; clearTimeout(toastTimer); toastTimer = setTimeout(clear, 6000); }
const clear = () => { undo = null; $('#toast').innerHTML = ''; };
// Resolves with the pressed button's value ('' when closed) and the form's fields.
function ask(html, { need = () => '' } = {}) {
  const box = $('#dlg'); box.innerHTML = `<form method="dialog">${html}<p class="bad" id="dbad" role="alert" hidden></p></form>`;
  return new Promise(done => {
    const form = box.firstElementChild, fields = () => Object.fromEntries(new FormData(form));
    form.onsubmit = event => { const value = event.submitter?.value || '', problem = value === 'no' ? '' : need(fields(), value); if (problem) { event.preventDefault(); $('#dbad').hidden = false; $('#dbad').textContent = problem; } };
    box.onclose = () => done({ value: box.returnValue === 'no' ? '' : box.returnValue, ...fields() });
    box.returnValue = ''; box.showModal();
  });
}
const buttons = (yes, no = 'رجوع') => `<div class="act" style="margin-top:18px"><button class="btn" value="yes">${yes}</button><button class="btn x" value="no" formnovalidate>${no}</button></div>`;
const confirm = async (title, text, yes, no) => (await ask(`<h2>${title}</h2><p>${text}</p>${buttons(yes, no)}`)).value === 'yes';

// ---------- أجزاء الرواق ----------
const ayah = `<p class="ayah">${AYAT.qamar[0]}<small>${AYAT.qamar[1]}</small></p>`;
const pressed = on => `aria-pressed="${!!on}"`;
const go = (text, action = '', value = '', extra = '') => `<button class="go" ${action ? `type="button" data-a="${action}" data-v="${esc(value)}"` : ''} ${extra}>${text}</button>`;
const locked = text => go(i('lock') + text, '', '', 'type="button" disabled');
const done = text => go(i('check') + text, '', '', 'type="button" disabled');
const door = (img, body, base, { style = '', form = '' } = {}) => `<${form ? `form id="${form}" novalidate` : 'section'} class="door ogee" style="${style}"><img class="sky" src="${P[img]}" alt=""><div class="in">${body}</div>${base}</${form ? 'form' : 'section'}>`;
const head = (small, title, extra = '') => `<div class="top"><div><p>${small}</p><h1>${title}</h1></div>${extra}</div>`;
const arch = (action, id, tone, title, lines, { on = null, fill = null, label = '' } = {}) => `<button class="ar ${tone}" data-a="${action}" data-v="${esc(id)}" ${fill != null ? `style="--f:${fill}%"` : ''} ${on == null ? '' : pressed(on)} ${label ? `aria-label="${esc(label)}"` : ''}><b>${esc(title)}</b>${lines.map(x => `<small>${esc(x)}</small>`).join('')}</button>`;
const key = items => `<div class="key">${items.map(([color, text]) => `<span><i style="--c:${color}"></i>${text}</span>`).join('')}</div>`;
const columns = n => n > 15 ? 8 : 7;
const weekSelect = () => `<select class="wk" id="week" aria-label="الأسبوع">${weeks.filter(w => w <= today() || w === week).map(w => `<option value="${w}" ${w === week ? 'selected' : ''}>${weekTitle(w)}، ${day(w)}${isOpen(w) ? '' : ' (مغلق)'}</option>`).join('')}</select>`;
const monthSelect = () => `<select class="wk" id="month" aria-label="الفترة">${months.map(m => `<option value="${m}" ${m === month ? 'selected' : ''} ${m > today() ? 'disabled' : ''}>${monthlyLabel(term, m)}${monthOpen(m) ? '' : ' (مغلقة)'}</option>`).join('')}</select>`;
const SAVE = { saved: 'كل التغييرات محفوظة', pending: 'يُحفظ الآن…', saving: 'يُحفظ الآن…', offline: 'محفوظ على هذا الجهاز، ويُرسل عند عودة الإنترنت', conflict: 'درجات تغيّرت من جهاز آخر', error: 'لم يُحفظ' };
const saveLine = () => { const s = sync.state; return `<span class="sv ${s}">${sync.approved && sync.dirty && s === 'pending' ? 'تعديلات لم تُحفظ بعد' : s === 'error' ? esc(sync.message) : SAVE[s]}</span>`; };

// The administration working in a teacher's ring (act-as-teacher.sql): always told whose ring it is.
const actingBar = () => me.acting ? `<div class="acting" role="status"><span>أنت داخل لوحة <b>${esc(me.name)}</b>، حلقة ${esc(me.ring)}. كل ما تحفظه يُحفظ في حلقته.</span><button class="btn l" data-a="exitActing">${i('gear')}العودة للوحة الإدارة</button></div>` : '';
const bar = () => `${actingBar()}<header class="bar"><img src="${LOGO}" alt="شعار يسرناه"><nav aria-label="الأقسام">${NAV[me.role].map(n => `<button data-a="go" data-v="${n[0]}" ${view === n[0] || view === 'section' && n[0] === 'all' && !(me.role === 'admin' && section === 'account') ? 'aria-current="page"' : ''}>${i(n[2])}${n[1]}</button>`).join('')}</nav><div class="end">${me.acting ? '' : me.role === 'teacher' ? `<button class="btn l sw1" data-a="swap">${i('swap')}بدّل الشكل</button>` : `<button class="btn l sw1" data-a="toOld">${i('swap')}الشكل الحالي</button>`}${can.ownRing ? `<button class="btn sw1" data-a="ownRing">${i('users')}حلقتي</button>` : ''}${can.adminReturn || can.adminLink ? `<button class="btn sw1" data-a="toAdmin">${i('gear')}لوحة الإدارة</button>` : ''}<div class="sr">${i('find')}<input id="q" type="search" placeholder="${me.role === 'teacher' ? 'ابحث عن طالب' : 'حلقة أو معلم'}" aria-label="بحث" autocomplete="off"><div id="res"></div></div><div class="who"><b>${esc(me.name)}</b>${me.role === 'teacher' ? `حلقة ${esc(me.ring)}` : rings(school.length)}</div>${me.role === 'admin' ? `<button class="ic" data-a="section" data-v="account" title="${esc(me.name)}: حسابي وكلمة المرور" aria-label="حسابي وكلمة المرور" ${view === 'section' && section === 'account' ? 'aria-current="page"' : ''}>${i('user')}</button>` : ''}${me.acting ? '' : `<button class="ic" data-a="logout" aria-label="تسجيل الخروج">${i('out')}</button>`}</div></header>`;

// ---------- المعلم ----------
function weekPage() {
  const list = roster(), names = shortNames(list), all = list.length, d = doneCount(), full = all > 0 && d === all, edit = canEdit(), ok = sync.approved;
  const knight = student(sync.review?.knight_student_id), rows = [...monthRows().values()], written = rows.filter(monthDone).length;
  const title = !all ? 'لم تُضف أسماء طلابك بعد' : ok ? sync.dirty ? 'لديك تعديلات لم تُحفظ' : knight ? 'اكتمل أسبوعك، بارك الله فيك' : 'اعتُمد الأسبوع، اختر الفارس' : !isOpen(week) ? 'هذا الأسبوع مغلق' : full ? 'الكل جاهز، بقي اعتمادك' : `بقي ${students(all - d)} وتكتمل الحلقة`;
  const step = (h, c, t, bt, img, name, body, base, at = '50%') => `<section class="step ogee" style="--h:${h}%;--c:${c};--t:${t};--b:${c};--bt:${bt};--p:${at}"><img src="${P[img]}" alt=""><div class="tx"><h2>${name}</h2>${body}</div>${base}</section>`;
  return `<div class="sc wkp">${door('door', `<h1>قيّم طلابك</h1>${all ? `<div class="big">${d ? `${ar(d)} <small>من ${ar(all)}</small>` : ar(all)}${d ? "" : ` <small>${all >= 3 && all <= 10 ? "طلاب" : "طالبًا"}</small>`}</div>` : ""}${all ? `<div class="prog">${meter(pct(d, all))}<p>${full ? 'اكتمل تقييم الحلقة' : d ? `${per(pct(d, all))} من الحلقة` : 'لم تبدأ التقييم بعد'}</p></div>` : ''}`, all ? go(!edit ? 'اعرض الدرجات' : ok ? 'اعرض الدرجات أو عدّلها' : full ? 'راجع الدرجات' : 'أكمل التقييم', 'eval') : go('اطلب إضافة طلابك', 'add'), { style: '--b:var(--gr)' })}
  <div class="side">${head(`${weekSelect()} ${saveLine()}`, title)}<div class="steps">
  ${step(100, '#FFD05C', '#FFF3D2', '#33240A', 'columns', 'اعتماد الأسبوع', `<p>${ok ? 'وصلت النتائج إلى الإدارة.' : 'تصل النتائج إلى الإدارة بعد اعتمادك.'}</p>`, ok ? sync.dirty ? go('احفظ التعديلات', 'approve', '', busy ? 'disabled' : '') : done('تم الاعتماد') : !edit ? locked('الأسبوع مغلق') : full ? go(busy ? 'لحظة واحدة…' : 'اعتمد الأسبوع', 'approve', '', busy ? 'disabled' : '') : locked('بعد اكتمال التقييم'))}
  ${step(92, '#F08468', '#FDE5DF', '#2A0B04', 'cairo', 'فارس الأسبوع', knight ? `<div class="val">${esc(names.get(knight.id) || knight.full_name)}</div><p>${ar(scoreTotal(sync.rows.get(knight.id) || {}) ?? '–')} من ١٢ هذا الأسبوع</p>` : '<p>اختيارك وحدك، والدرجات للمساعدة فقط.</p>', !ok ? locked('بعد الاعتماد') : edit ? go(knight ? 'غيّر الفارس' : 'اختر الفارس', 'knight') : done(knight ? 'تم اختياره' : 'الأسبوع مغلق'), '58%')}
  ${step(84, '#5B56A6', '#E8E7F6', '#fff', 'madinah', 'تقرير الفترة', `${written ? `<div class="val">${ar(written)} <small>من ${ar(rows.length)}</small></div>` : ""}<p>${monthlyLabel(term, month)}${written ? "" : "، لم تبدأ بعد"}</p>`, go(written === rows.length ? 'راجع التقارير' : written ? 'أكمل التقارير' : 'ابدأ التقارير', 'go', 'month'))}
  ${step(76, '#3DB8C8', '#DBF2F6', '#04242D', 'zayed', 'ترشيحات خيركم', '<p>رشّح طلاب حلقتك واختر أجزاء الاختبار.</p>', go('افتح الترشيحات', 'section', 'khairkom'))}</div></div></div>`;
}
function evalPage() {
  const list = roster(), d = doneCount(), edit = canEdit(), ok = sync.approved, off = edit ? '' : 'disabled';
  const actions = edit ? ok ? sync.dirty ? `<button class="btn l" data-a="discard">تراجع عن التعديلات</button><button class="btn" data-a="approve" ${d === list.length && !busy ? '' : 'disabled'}>احفظ التعديلات</button>` : '' : d < list.length ? '<button class="btn l" data-a="full">درجة كاملة للباقين</button>' : `<button class="btn" data-a="approve" ${busy ? 'disabled' : ''}>اعتمد الأسبوع</button>` : '';
  return `<div class="full">${head(`تقييم ${weekTitle(week)}، حلقة ${esc(me.ring)}، ${saveLine()}`, `${ar(d)} من ${students(list.length)}`, `<div class="act">${actions}<button class="btn ${d === list.length && edit && !(ok && !sync.dirty) ? 'l' : ''}" data-a="back">ارجع للأسبوع</button></div>`)}
  <div class="sheet" id="sheet" tabindex="0" aria-label="جدول التقييم"><table><thead><tr><th>الطالب</th>${SCORE_FIELDS.map(f => `<th>${f.label} <small>من ${ar(f.max)}</small></th>`).join('')}<th>تميّز إضافي</th><th>المجموع</th></tr></thead><tbody>${list.map(s => { const r = sync.rows.get(s.id), full = complete(s); return `<tr id="r${s.id}" class="${cur === s.id ? 'cur' : full ? 'ok' : ''}"><td>${esc(s.full_name)}</td>${SCORE_FIELDS.map(f => `<td><div class="pt" role="group" aria-label="${f.label}، ${esc(s.full_name)}">${Array.from({ length: f.max + 1 }, (_, p) => `<button data-a="pt" data-v="${s.id}" data-k="${f.key}" data-p="${p}" ${pressed(r[f.key] === p)} ${off}>${ar(p)}</button>`).join('')}</div></td>`).join('')}<td>${[['bonus_memorization', 'الحفظ'], ['bonus_revision', 'المراجعة']].map(([k, t]) => `<button class="ex" data-a="pt" data-v="${s.id}" data-k="${k}" data-p="${r[k] ? 0 : 1}" ${pressed(r[k])} ${off}>${t}</button>`).join('')}</td><td class="tot">${full ? ar(scoreTotal(r)) : '–'} <small>من ١٢</small></td></tr>`; }).join('')}</tbody></table></div></div>`;
}
function knightPage() {
  const list = roster().filter(complete).sort((a, b) => scoreTotal(sync.rows.get(b.id)) - scoreTotal(sync.rows.get(a.id)) || a.full_name.localeCompare(b.full_name, 'ar')), names = shortNames(list);
  return `<div class="full">${head('مرتبون من الأعلى درجة', 'من فارس هذا الأسبوع؟', '<button class="btn l" data-a="back">رجوع</button>')}<div class="wall ${list.length > 14 ? 'many' : ''}" style="--n:7">${list.map(s => arch('pick', s.id, 'k', names.get(s.id), [`${ar(scoreTotal(sync.rows.get(s.id)))} من ١٢`], { on: s.id === sync.review?.knight_student_id, label: s.full_name })).join('')}</div></div>`;
}
const levelOf = id => level?.levels.find(row => row.student_id === id);
function studentsPage() {
  const list = active(), names = shortNames(list), s = list.find(x => x.id === pickedStudent) || list[0];
  if (!s) return `<div class="sc">${door('columns', '<h1>لا طلاب بعد</h1><p>أرسل أسماء طلابك، وتظهر هنا بعد موافقة الإدارة.</p>', me.acting ? locked('تُضاف من لوحة الإدارة') : go('اطلب إضافة طلاب', 'add'))}<div class="side">${head(`حلقة ${esc(me.ring)}`, 'طلابي')}</div></div>`;
  const r = sync.rows.get(s.id) || {}, approved = new Set(data.reviews.filter(x => x.status === 'submitted').map(x => x.id)), marks = data.evaluations.filter(e => e.student_id === s.id && approved.has(e.review_id) && e.total != null), waiting = requests.find(q => q.status === 'pending' && q.student_id === s.id), now = levelOf(s.id)?.level;
  return `<div class="sc">${door('columns', `<h1>${esc(s.full_name)}</h1>${period ? `<div class="seg" role="group" aria-label="مستوى الطالب، ${esc(period.name)}">${LEVELS.map(l => `<button data-a="level" data-v="${s.id}" data-k="${l.key}" ${pressed(now === l.key)} ${period.is_open ? '' : 'disabled'}>${l.label}</button>`).join('')}</div>` : ''}<dl>${SCORE_FIELDS.map(f => `<div><dt>${f.label}</dt><dd>${r[f.key] == null ? 'لم يُقيّم' : `${ar(r[f.key])} من ${ar(f.max)}`}</dd></div>`).join('')}<div><dt>متوسطه السابق</dt><dd>${marks.length ? `${ar((marks.reduce((n, e) => n + e.total, 0) / marks.length).toFixed(1).replace('.0', ''))} من ١٢` : 'لا يوجد بعد'}</dd></div></dl><div class="act" style="justify-content:center"><button class="btn x" data-a="toMonth" data-v="${s.id}">تقرير الفترة</button>${waiting ? '<button class="btn x" disabled>طلبه عند الإدارة</button>' : me.acting ? '' : `<button class="btn x" data-a="leave" data-v="${s.id}">اطلب نقله</button>`}</div>`, sync.rows.has(s.id) ? go(!canEdit() ? 'اعرض درجاته' : complete(s) ? 'عدّل تقييمه' : 'قيّمه الآن', 'eval', s.id) : locked('خارج هذا الأسبوع'), { style: '--b:var(--gr);--sky:31%' })}
  <div class="side">${head(`حلقة ${esc(me.ring)}`, students(list.length), `<div class="act" style="align-items:center;gap:20px">${key([['var(--gr)', 'تم تقييمه'], ['#fff', 'لم يُقيّم']])}${me.acting ? '' : '<button class="btn" data-a="add">اطلب إضافة طالب</button>'}</div>`)}<div class="wall ${list.length > 18 ? 'many' : ''}" style="--n:${columns(list.length)}">${list.map(x => arch('stud', x.id, complete(x) ? 'g' : 'w', names.get(x.id), [period ? levelLabel(levelOf(x.id)?.level) : complete(x) ? `${ar(scoreTotal(sync.rows.get(x.id)))} من ١٢` : 'لم يُقيّم'], { on: x.id === s.id, label: x.full_name })).join('')}</div></div></div>`;
}
function monthPage() {
  const map = monthRows(), list = [...map.keys()].map(student), names = shortNames(list), s = list.find(x => x.id === pickedStudent) || list.find(x => !monthDone(map.get(x.id))) || list[0], written = list.filter(x => monthDone(map.get(x.id))).length;
  const side = `<div class="side">${head(monthSelect(), !list.length ? 'لا طلاب في هذه الفترة' : written === list.length ? 'اكتملت كل التقارير' : `بقي ${students(list.length - written)}`, key([['var(--pu)', 'كُتب'], ['#fff', 'لم يُكتب']]))}<div class="wall ${list.length > 18 ? 'many' : ''}" style="--n:${columns(list.length)}">${list.map(x => arch('mon', x.id, monthDone(map.get(x.id)) ? 'pl' : 'w', names.get(x.id), [monthlyAbsent(map.get(x.id)) ? 'غائب' : monthDone(map.get(x.id)) ? 'كُتب' : 'لم يُكتب'], { on: x.id === s?.id, label: x.full_name })).join('')}</div></div>`;
  if (!s) return `<div class="sc">${door('madinah', `<h1>${monthlyLabel(term, month)}</h1>`, locked('لا يوجد تقرير'))}${side}</div>`;
  pickedStudent = s.id;
  const row = map.get(s.id), edit = monthOpen(month), full = monthDone(row), line = (kind, title) => { const a = amountSummary(row[kind], kind); return `<div class="amt"><span>${title}</span><b>${esc(ar(a.text))}</b>${a.count ? `<small>${cnt(a.count, 'آية واحدة', 'آيتان', 'آيات', 'آية')}</small>` : ''}</div>`; };
  return `<div class="sc">${door('madinah', `<h1>${esc(s.full_name)}</h1>${monthlyAbsent(row) ? '<p>مسجّل غائبًا في هذه الفترة.</p>' : line('memorization', 'ما حفظه') + line('revision', 'ما راجعه')}${row.note ? `<p>${esc(row.note)}</p>` : ''}`, go(!edit ? 'اعرض التقرير' : full ? 'عدّل التقرير' : 'اكتب التقرير', 'report', s.id), { style: '--b:var(--pu);--sky:40%' })}${side}</div>`;
}

// ---------- الإدارة ----------
const TONE = [['#17866A', '#fff'], ['#F08468', '#2A0B04'], ['#5B56A6', '#fff'], ['#3DB8C8', '#04242D']];
const REPORTS = [['التقييم الأسبوعي', 'check', 'reports'], ['فارس الأسبوع', 'star', 'champions'], ['تقرير الفترة', 'book', 'monthlyProgress']];
const pct = (n, of) => of ? Math.round(n * 100 / of) : 0;
const per = n => `${ar(n)}٪`;
const meter = n => `<i class="mt" style="--v:${n}%"></i>`;
// A square ring card: its frame is the progress line, drawn from the top middle towards the left.
const FRAME = 'M50 3H18A15 15 0 0 0 3 18V82A15 15 0 0 0 18 97H82A15 15 0 0 0 97 82V18A15 15 0 0 0 82 3Z';
const ringCard = (r, on) => {
  const n = pct(r.done, r.size), state = r.approved ? 'اعتمدت' : r.size && r.done === r.size ? 'لم تعتمد بعد' : `${ar(r.done)} من ${ar(r.size)}`;
  return `<button class="sq ${r.approved ? 'ok' : ''}" data-a="ring" data-v="${esc(r.username)}" ${on == null ? '' : pressed(on)} aria-label="${esc(`حلقة ${r.ring}، ${r.name}، ${per(n)}، ${state}${r.knight ? '، اختير الفارس' : ''}`)}"><svg viewBox="0 0 100 100" aria-hidden="true"><path d="${FRAME}"/>${n ? `<path class="v" d="${FRAME}" pathLength="100" stroke-dasharray="${n} 100"/>` : ''}</svg><span class="nm ${r.ring.length > 3 ? 'long' : ''}">${esc(r.ring)}${r.knight ? i('star') : ''}</span><span class="tn">${esc(first(r.name))}</span><b>${per(n)}</b><small>${state}</small></button>`;
};
// The largest square that lets every ring show at once, whatever the room left: the best of 6 to 12 columns.
const fitSquare = n => `max(${[6, 7, 8, 9, 10, 11, 12].map(q => { const r = Math.max(1, Math.ceil(n / q)); return `min(${q === 6 ? '100px,' : ''}(100cqw - ${q - 1}*var(--g))/${q} - .1px,(100cqh - ${r - 1}*var(--g))/${r} - .1px)`; }).join(',')})`;
function todayPage() {
  const late = school.filter(r => !r.approved), ok = school.length - late.length, wait = requests.filter(q => q.status === 'pending'), ringOf = u => school.find(r => r.username === u);
  const what = q => `${{ add: 'إضافة', archive: q.reason === 'other_ring' ? 'نقل' : 'حذف', restore: 'استعادة' }[q.kind]} ${esc(q.student_name)}`;
  const only = lateOnly && late.length > 0, shown = wait.slice(0, 3), knights = school.filter(r => r.knight).length, months = school.filter(r => r.monthTotal && r.monthDone === r.monthTotal).length;
  // The same measure as the current look: an approved evaluation and a chosen knight for every ring.
  const tasks = ok + knights, week100 = pct(tasks, school.length * 2);
  return `<div class="sc adm ov">${door('door', `<h1>${late.length || wait.length ? 'يحتاج تدخلك' : 'لا شيء ينتظرك'}</h1><div>${late.length ? `<div class="row"><div><b>${rings(late.length)} لم تعتمد</b><small>${late.slice(0, 8).map(r => esc(r.ring)).join('، ')}${late.length > 8 ? '…' : ''}</small></div></div>` : ''}${shown.map(q => `<div class="row"><div><b>${what(q)}</b><small>حلقة ${esc(ringOf(q.teacher_username)?.ring)}، ${esc(ringOf(q.teacher_username)?.name)}</small></div><div class="act"><button class="btn s" data-a="accept" data-v="${q.id}" aria-label="قبول ${what(q)}" ${busy ? 'disabled' : ''}>قبول</button><button class="btn s x" data-a="reject" data-v="${q.id}" aria-label="رفض ${what(q)}" ${busy ? 'disabled' : ''}>رفض</button></div></div>`).join('')}${wait.length > 3 ? `<div class="row"><div><small>و${cnt(wait.length - 3, 'طلب آخر', 'طلبان آخران', 'طلبات أخرى', 'طلبًا آخر')} بعدها</small></div></div>` : ''}</div><button class="btn x" data-a="section" data-v="reports">${i('file')}تقارير الأسبوع PDF</button>`, late.length ? go(only ? 'اعرض كل الحلقات' : 'اعرض الحلقات المتأخرة', 'late', '', pressed(only)) : done('اعتمدت كل الحلقات'))}
  <div class="side">${head(weekSelect(), !school.length ? 'لا توجد حلقات بعد' : !late.length ? 'اعتمدت كل الحلقات' : ok ? `${rings(ok)} اعتمدت، و${rings(late.length)} تنتظر` : 'لم تعتمد أي حلقة بعد', school.length ? `<div class="score"><b>${per(week100)}</b><div><span>إنجاز الأسبوع</span>${meter(week100)}<small>${ar(tasks)} من ${ar(school.length * 2)}، التقييم والفارس</small></div></div>` : '')}
  <div class="bases three">${[ok, knights, months].map((n, x) => `<button data-a="section" data-v="${REPORTS[x][2]}" style="--c:${TONE[x][0]};--bt:${TONE[x][1]}"><span>${i(REPORTS[x][1])}${REPORTS[x][0]}</span><b>${per(pct(n, school.length))}</b> <small>${ar(n)} من ${ar(school.length)} حلقة</small>${meter(pct(n, school.length))}</button>`).join('')}</div>
  <div class="fit" style="--s:${fitSquare(school.length)}"><div class="wall sqs">${(only ? late : school).map(r => ringCard(r)).join('')}</div></div></div></div>`;
}
const parentSees = value => monthStates.find(row => row.month_start === value)?.parent_visible === true;
const teachersN = n => cnt(n, 'معلم واحد', 'معلمان', 'معلمين', 'معلمًا');
const switchButton = (id, value, title, text, on, color) => `<button class="sw" role="switch" aria-checked="${on}" data-a="${id}" data-v="${value}" style="--c:${color}" ${busy ? 'disabled' : ''}><span>${title}<small>${text}</small></span><i></i></button>`;
function weekCard(w) {
  const p = control.weeks[w] || { approved: 0, knights: 0 }, n = pct(p.approved + p.knights, control.teachers * 2), on = isOpen(w), later = w > today(), now = w === weeks.filter(x => x <= today()).at(-1);
  const name = `أسبوع ${ar(weekNumber(term, weeks.indexOf(w)))}`;
  return `<button class="sq wkc ${on ? '' : 'shut'} ${n === 100 ? 'full' : ''}" role="switch" aria-checked="${on}" data-a="weekOpen" data-v="${w}" ${busy ? 'disabled' : ''} aria-label="${name}، ${day(w)}، ${later ? 'لم يبدأ بعد' : `إنجازه ${per(n)}`}، ${on ? 'مفتوح' : 'مغلق'}"><svg viewBox="0 0 100 100" aria-hidden="true"><path d="${FRAME}"/>${n ? `<path class="v" d="${FRAME}" pathLength="100" stroke-dasharray="${n} 100"/>` : ''}</svg><span class="nm long">${name}</span><span class="tn">${now ? 'هذا الأسبوع' : day(w)}</span><b>${later ? '–' : per(n)}</b><small class="st">${on ? '' : i('lock')}${on ? 'مفتوح' : 'مغلق'}</small></button>`;
}
function periodCard(m) {
  const p = control.months[m], on = monthOpen(m), name = monthlyLabel(term, m);
  return `<section class="pc"><div class="pch"><h2>${name}</h2>${p ? `<b>${per(p.percent)}</b>` : ''}</div>${p ? `${meter(p.percent)}<p>أكمل ${ar(p.completed)} من ${teachersN(p.total)}${p.partial ? `، و${ar(p.partial)} بدأ` : ''}${p.pending ? `، و${ar(p.pending)} لم يبدأ` : ''}</p>` : '<p>لم تبدأ هذه الفترة بعد</p>'}
  ${switchButton('monthOpen', m, 'كتابة التقارير', on ? 'مفتوحة للمعلمين' : 'مغلقة أمام المعلمين', on, 'var(--pu)')}${switchButton('parentSee', m, 'أولياء الأمور', parentSees(m) ? 'يرون هذه الفترة' : 'لا يرون هذه الفترة', parentSees(m), 'var(--gr)')}${p ? `<button class="btn x" data-a="periodRep" data-v="${m}">من أكمل ومن بقي</button>` : ''}</section>`;
}
const SETTABS = [['open', 'الأسابيع والفترات'], ['look', 'تجربة الشكل الجديد']];
const setTabs = () => `<div class="seg" role="group" aria-label="قسم الإعدادات">${SETTABS.map(([v, t]) => `<button data-a="setTab" data-v="${v}" ${pressed(setTab === v)}>${t}</button>`).join('')}</div>`;
const openPart = () => `${head('الإعدادات', 'ما المفتوح للمعلمين الآن؟', setTabs())}${control ? `<div class="ctl" tabindex="0" aria-label="فتح الأسابيع والفترات وإغلاقها"><div class="pcs">${months.map(periodCard).join('')}</div><div class="cap"><h2>أسابيع التقييم</h2><small>اضغط على الأسبوع لتفتحه أو تغلقه. النسبة للتقييم المعتمد واختيار الفارس.</small></div><div class="wall sqs">${weeks.map(weekCard).join('')}</div><div class="cap"><small>فتح جولات خيركم وفترات مستوى الطلاب:</small><button class="btn l s" data-a="section" data-v="khairkom">ترشيحات خيركم</button><button class="btn l s" data-a="section" data-v="levels">مستوى الطلاب</button></div></div>` : '<p role="status">جارٍ حساب نسب الإنجاز…</p>'}`;
function settingsPage() {
  const from = moveFrom || school[0]?.username, option = (r, on) => `<option value="${r.username}" ${on ? 'selected' : ''}>${esc(r.ring)}، ${esc(r.name)}</option>`, guest = u => look.teachers.find(t => t.teacher_username === u) || {}, invited = look.teachers.filter(t => t.invited).length;
  return `<div class="sc">${door('cairo', `<h1>انقل طالبًا</h1><label>من حلقة<select name="from" id="moveFrom">${school.map(r => option(r, r.username === from)).join('')}</select></label><label>الطالب<select name="student">${movers.map(s => `<option value="${s.id}">${esc(s.full_name)}</option>`).join('') || '<option value="">لا طلاب في هذه الحلقة</option>'}</select></label><label>إلى حلقة<select name="to"><option value="">اختر الحلقة</option>${school.filter(r => r.username !== from).map(r => option(r, false)).join('')}</select></label>`, go('انقل الطالب', '', '', busy || !movers.length ? 'disabled' : ''), { form: 'tf' })}
  <div class="side">${setTab === 'open' ? openPart() : `${head('الإعدادات', 'لمن يفتح الشكل الجديد؟', `${look.audience === 'invited' ? `<span class="sv">${invited ? `${cnt(invited, 'معلم مدعو', 'معلمان مدعوان', 'معلمين مدعوين', 'معلمًا مدعوًا')}` : 'لم تدعُ أحدًا بعد'}</span>` : ''}${setTabs()}`)}<div class="sws one"><div class="sw aud"><span>تجربة الشكل الجديد</span><div class="seg" role="group" aria-label="لمن تُفتح تجربة الشكل الجديد">${[['none', 'مغلقة'], ['invited', 'لمن أختارهم'], ['all', 'للجميع']].map(([v, t]) => `<button data-a="audience" data-v="${v}" ${pressed(look.audience === v)} ${busy ? 'disabled' : ''}>${t}</button>`).join('')}</div></div></div>
  <div class="rep" tabindex="0" aria-label="آراء المعلمين في الشكل الجديد"><table><thead><tr><th>المعلم</th><th>الحلقة</th><th>التجربة</th><th>يستخدم الآن</th><th>رأيه</th><th style="width:28%">ملاحظته</th></tr></thead><tbody>${[...school].sort((a, b) => !!guest(b.username).invited - !!guest(a.username).invited).map(r => { const t = guest(r.username); return `<tr><td><b>${esc(r.name)}</b></td><td>${esc(r.ring)}</td><td><button class="btn s ${t.invited ? '' : 'x'}" data-a="invite" data-v="${r.username}" ${pressed(t.invited)} aria-label="${t.invited ? 'ألغِ دعوة' : 'ادعُ'} ${esc(r.name)}" ${busy ? 'disabled' : ''}>${t.invited ? i('check') + 'مدعو' : 'ادعُه'}</button></td><td>${t.tried_at ? t.look === 'new' ? 'الجديد' : 'الحالي' : 'لم يجرّب'}</td><td>${RATING[t.rating] || '–'}</td><td><small>${esc(t.note || '–')}</small></td></tr>`; }).join('')}</tbody></table></div>`}</div></div>`;
}
// ---------- كل الأقسام ----------
const sections = () => SECTIONS[me.role].filter(s => !s[5] || s[5](can));
const tile = s => `<button class="tl t-${s[4]}" data-a="section" data-v="${s[0]}">${i(s[3])}<b>${s[1]}</b><small>${s[2]}</small></button>`;
function allPage() {
  const list = sections();
  if (me.role === 'admin') return `<div class="full">${head('لوحة الإدارة', 'كل الأقسام')}<div class="grps">${GROUPS.map(([title, tone]) => [title, tone, list.filter(s => s[4] === tone)]).filter(g => g[2].length).map(([title, tone, items]) => `<section class="grp t-${tone}" style="--k:${items.length}" aria-labelledby="g-${tone}"><h2 id="g-${tone}">${title}</h2><div>${items.map(tile).join('')}</div></section>`).join('')}</div></div>`;
  return `<div class="full">${head(me.role === 'teacher' ? `حلقة ${esc(me.ring)}` : 'لوحة الإدارة', 'كل الأقسام')}<div class="secs ${list.length <= 8 ? 'few' : ''}" style="--n:${list.length > 12 ? 7 : list.length > 8 ? 6 : Math.ceil(list.length / 2)}">${list.map(tile).join('')}</div></div>`;
}
// These sections are pages of the new look; the rest still open in the frame.
const NATIVE = { admin: { ...WEEK_TABS, ...PERIOD_TABS, ...MESSAGE_TABS, ...ACCOUNT_TABS, ...HONOR_TABS }, teacher: { ...OWN_HONOR_TABS, khairkomReport: 1 } };
const adminOn = tabs => me?.role === 'admin' && view === 'section' && section in tabs;
const onMessages = () => adminOn(MESSAGE_TABS), onAccounts = () => adminOn(ACCOUNT_TABS);
const lostSession = error => { if (!expired(error)) return false; signedOut(); return true; };
const ms = () => adminMessages ||= createAdminMessages({ api, state: () => ({ section }), ui: { ar, esc, i, head, pressed, students, ask, buttons, confirm, toast, guarded, errorText, render, day, failed: lostSession } });
const ac = () => adminAccounts ||= createAdminAccounts({ api, state: () => ({ section, school, me, can }), ui: { ar, esc, i, head, pressed, teachersN, ask, buttons, confirm, toast, guarded, errorText, render, failed: lostSession, openTeacher } });
let adminMessages = null, adminAccounts = null;
// Honours and nominations: the administration's page (a supervising teacher reads the nominees in it), and the teacher's own.
const onOwnHonors = () => me?.role === 'teacher' && view === 'section' && section in OWN_HONOR_TABS;
const onHonors = () => adminOn(HONOR_TABS) || me?.role === 'teacher' && view === 'section' && section === 'khairkomReport' && can.khairkom;
const thisSunday = () => { const d = new Date(`${today()}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - d.getUTCDay()); return d.toISOString().slice(0, 10); };
const honorTabs = () => { const list = me.role === 'admin' ? HONOR_TABS : { ...OWN_HONOR_TABS, ...(can.khairkom ? { khairkomReport: 'كل الحلقات' } : {}) }; return `<div class="seg wktabs" role="group" aria-label="التكريم والترشيح">${Object.entries(list).map(([v, t]) => `<button data-a="section" data-v="${v}" ${pressed(section === v)}>${t}</button>`).join('')}</div>`; };
const honorState = () => ({ term, school, section, role: me.role, me, can, weekOpen: () => isOpen(thisSunday()) });
const honorUi = { ar, esc, i, per, pct, meter, head, pressed, students, teachersN: n => teachersN(n), ask, buttons, confirm, toast, guarded, errorText, render, failed: lostSession, tabs: honorTabs };
const editor = createNomineeEditor({ ar, esc, pressed, ask, buttons });
let adminHonors = null, teacherHonors = null;
const hn = () => adminHonors ||= createAdminHonors({ api, state: honorState, ui: honorUi, editor });
const th = () => teacherHonors ||= createTeacherHonors({ api, state: honorState, ui: honorUi, editor });
const onPeriod = () => me?.role === 'admin' && view === 'section' && section in PERIOD_TABS;
const pd = () => adminPeriod ||= createAdminPeriod({
  api, state: () => ({ term, month, school, section, monthOpen, parentSees }),
  ui: { ar, esc, i, per, meter, head, pressed, students, teachersN, monthSelect, confirm, ask, buttons, toast, errorText, render, day, goSection: v => ACTIONS.section(v),
    failed: error => { if (!expired(error)) return false; signedOut(); return true; } },
});
let adminPeriod = null;
// One ring's file: its students, week, period and levels together.
const onRing = () => me?.role === 'admin' && view === 'rings';
const rg = () => adminRing ||= createAdminRing({
  api, state: () => ({ term, week, month, school }),
  ui: { ar, esc, i, pct, per, meter, head, pressed, students, weekSelect, monthSelect, monthName: value => monthlyLabel(term, value), errorText, render,
    failed: error => { if (!expired(error)) return false; signedOut(); return true; },
    openTeacher: () => can.accounts ? openTeacher : null,
    openIn: (v, username) => { if (v === 'evaluation') wk().setRing(username); else pd().pickRing(username); ACTIONS.section(v); } },
});
let adminRing = null;
const onWeek = () => me?.role === 'admin' && view === 'section' && section in WEEK_TABS;
const wk = () => adminWeek ||= createAdminWeek({
  api, state: () => ({ term, week, school, section, isOpen }),
  ui: { ar, esc, i, pct, per, meter, head, pressed, students, teachersN, weekSelect, confirm, toast, errorText, guarded, render, goSection: v => ACTIONS.section(v),
    failed: error => { if (!expired(error)) return false; signedOut(); return true; },
    reloadSchool: async () => takeSchool(await loadSchool()), openTeacher: () => can.accounts ? openTeacher : null },
});
let adminWeek = null;
const sectionPage = () => onWeek() ? wk().page() : onPeriod() ? pd().page() : onMessages() ? ms().page() : onAccounts() ? ac().page() : onHonors() ? hn().page() : onOwnHonors() ? th().page() : `<div class="full">${head('كل الأقسام', SECTIONS[me.role].find(s => s[0] === section)[1], '<button class="btn l" data-a="go" data-v="all">ارجع لكل الأقسام</button>')}<div class="slot" id="slot" data-section="${section}"><p role="status">جارٍ الفتح…</p></div></div>`;
// One frame for all the sections, opened ahead of time and kept: moving to a section is then immediate.
// It lies over #slot, outside #root, because a frame that moves in the page loads again.
let deck = null, touched = false;
function openDeck(first) {
  const box = document.createElement('div'), frame = document.createElement('iframe');
  box.className = 'deck'; box.inert = true; frame.title = 'قسم من المنصة';
  frame.src = `../?embed=${first}${me.acting ? `&as=${encodeURIComponent(me.username)}` : ''}`;
  box.append(frame); document.body.insertBefore(box, $('#dlg')); deck = { box, frame, asked: first, at: '', time: 0 };
}
function dropDeck() { deck?.box.remove(); deck = null; touched = false; }
function showDeck() {
  const slot = view === 'section' && $('#slot');
  if (slot && !deck) openDeck(section);
  if (!deck) return;
  if (slot && deck.at && deck.asked !== section) {
    const fresh = touched || Date.now() - deck.time > 60000; if (fresh) deck.time = Date.now(); touched = false;
    deck.asked = section; deck.frame.contentWindow.postMessage({ yassarnahu: 'open', section, fresh }, location.origin);
  }
  const on = !!slot && deck.at === section; slot && slot.classList.toggle('ready', on);
  deck.box.classList.toggle('on', on); deck.box.inert = !on; if (!slot) deck.asked = '';
  if (slot) { const r = slot.getBoundingClientRect(); Object.assign(deck.box.style, { left: `${r.left + scrollX}px`, top: `${r.top + scrollY}px`, width: `${r.width}px`, height: `${r.height}px` }); deck.frame.title = SECTIONS[me.role].find(s => s[0] === section)[1]; }
}
addEventListener('resize', () => showDeck());
const warm = () => { if (me && view && !deck && document.visibilityState === 'visible') openDeck(SECTIONS[me.role].find(s => !(s[0] in NATIVE[me.role]))[0]); };
// A section keeps unsaved work inside its frame: ask before leaving it, with the section's own check.
async function mayLeave(action = '') {
  if (['logout', 'toOld', 'ownRing'].includes(action) && !await dropReply()) return false;
  // A reply being written to al-Nimr stays in its place between the pages; only signing out or another account drops it.
  if (onWeek()) return !adminWeek?.unsaved() || !['logout', 'toOld', 'ownRing'].includes(action) || confirm('رد لم يُرسل', 'هل تريد الخروج وترك الرد غير المرسل؟', 'اخرج', 'ابقَ هنا');
  if (onPeriod() || onMessages() || onHonors()) return true;
  if (onOwnHonors()) return th().mayLeave();
  if (onAccounts()) return !ac().typing() || confirm('كلمة مرور لم تُحفظ', 'هل تريد الانتقال وترك ما كتبته؟', 'انتقل دون حفظ', 'ابقَ هنا');
  const frame = view === 'section' && deck?.frame; if (!frame) return true;
  try { const event = new Event('beforeunload', { cancelable: true }); frame.contentWindow.dispatchEvent(event); if (!event.defaultPrevented) return true; } catch { return true; }
  const leave = await confirm('تغييرات لم تُحفظ', 'هل تريد الانتقال وترك التغييرات غير المحفوظة؟', 'انتقل دون حفظ', 'ابقَ هنا');
  if (leave) dropDeck(); // the changes left behind go with it
  return leave;
}
addEventListener('message', event => {
  if (event.origin !== location.origin || !deck || event.source !== deck.frame.contentWindow) return;
  if (event.data?.yassarnahu === 'ready') { deck.at = event.data.section; deck.time ||= Date.now(); showDeck(); }
  if (view !== 'section') return;
  if (event.data?.yassarnahu === 'act' && me?.role === 'admin' && can.accounts) actFor(event.data.teacher);
  if (event.data?.yassarnahu === 'close') { goingUp = true; ACTIONS.go('all'); }
  if (event.data?.yassarnahu === 'missing' && event.data.section && event.data.section !== section) return showDeck();
  if (event.data?.yassarnahu === 'missing') { toast('هذا القسم غير متاح لحسابك'); ACTIONS.go('all'); }
});
const PAGES = { all: allPage, section: sectionPage, week: weekPage, studs: studentsPage, month: monthPage, today: todayPage, rings: () => rg().page(), set: settingsPage };

// ---------- الدخول والاختيار ----------
function login(message = '') {
  const parts = [['#17866A', '#fff', 'zayed', 'التقييم الأسبوعي', 76, '50%', 'أقواس جامع الشيخ زايد'], ['#F08468', '#2A0B04', 'cairo', 'فارس الأسبوع', 88, '58%', 'مآذن القاهرة'], ['#5B56A6', '#fff', 'madinah', 'التقرير الشهري', 79, '50%', 'مظلات المسجد النبوي'], ['#FFD05C', '#33240A', 'columns', 'التكريم الفصلي', 64, '50%', 'أعمدة مسجد حجرية']];
  $('#root').innerHTML = `<main class="rw"><form class="door ogee" id="login" novalidate><img class="sky" src="${P.door}" alt=""><div class="lg"><img class="sch" src="${SCHOOL}" alt="مدارس الأندلس الأهلية"><h1>تسجيل الدخول</h1><div id="bad" role="alert">${message ? `<p class="bad">${esc(message)}</p>` : ''}</div><label>اسم المستخدم<input id="user" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" enterkeyhint="next"></label><label class="pw">كلمة المرور<input id="pass" name="password" type="password" autocomplete="current-password" enterkeyhint="go"><button type="button" data-a="peek" aria-label="إظهار كلمة المرور" aria-pressed="false">${i('eye')}</button></label><div class="two"><a href="../#recover">نسيت كلمة المرور؟</a><a href="../">أول مرة؟ فعّل حسابك</a></div></div><button class="go" id="enter">دخول</button></form>
  <section class="arc" aria-label="أقسام المنصة">${parts.map(p => `<figure class="ogee" style="--h:${p[4]}%;--c:${p[0]};--t:${p[1]};--p:${p[5]}"><img src="${P[p[2]]}" alt="${p[6]}"><figcaption>${p[3]}</figcaption></figure>`).join('')}<img class="mu" src="${P.mushaf}" alt="مصحف مفتوح على حامل خشبي"></section>
  <section class="wel"><img class="logo" src="${LOGO}" alt="شعار يسرناه">${ayah}<p>لمتابعة حفظ القرآن ومراجعته، وتقييم تقدّم الطلاب وتكريمهم</p></section></main>`;
}
function choose() {
  const side = (cls, img, title, shot, alt, text, base) => `<section class="door ogee ${cls}">${img ? `<img class="sky" src="${img}" alt="">` : ''}<div class="in"><h1>${title}</h1><img class="shot" src="${shot}" alt="${alt}"><p>${text}</p></div>${base}</section>`;
  $('#root').innerHTML = `<main class="rw ch">${side('new', P.door, 'الشكل الجديد', P['new-look'], 'صورة من لوحة المعلم في الشكل الجديد', me.role === 'admin' ? 'متابعة كل الحلقات في صفحة واحدة' : 'خطوات الأسبوع كلها في صفحة واحدة', go('جرّب الشكل الجديد', 'look', 'new', 'style="--b:var(--gr)"'))}${side('old', '', 'الشكل الحالي', P['old-look'], 'صورة من المنصة بشكلها الحالي', 'نفس الشاشات التي اعتدت عليها', go('ادخل بالشكل الحالي', 'look', 'old'))}
  <section class="wel"><img class="logo" src="${LOGO}" alt="شعار يسرناه"><h1>${me.role === 'admin' ? 'أهلًا بك' : `أهلًا أ. ${esc(first(me.name))}`}، بأي شكل تحب أن تعمل؟</h1><p>${me.role === 'admin' ? 'بيانات المدرسة' : 'طلابك ودرجاتك'} واحدة في الشكلين، وترجع لأيهما في أي وقت.</p><label class="rem"><input type="checkbox" id="keep">تذكّر اختياري</label></section></main>`;
}
const wait = (text, retry = false) => { $('#root').innerHTML = `<section class="wait"><img src="${LOGO}" alt="شعار يسرناه"><p role="${retry ? 'alert' : 'status'}">${esc(text)}</p>${retry ? `<div class="act"><button class="btn" data-a="retry">أعد المحاولة</button><a class="btn l" href="${OLD}">افتح الشكل الحالي</a></div>` : ''}</section>`; };

let goingUp = false, before = {};
const SCROLLS = ['#sheet', '.rep', '.ctl', '.wks', '.wka', '.mil', '.msd', '.tp'];
function render() {
  if (quiet || !me || !view || me.role === 'teacher' && !sync) return;
  if (view === 'section' && $('#slot')?.dataset.section === section) return; // redrawing would reload the frame
  if (onWeek() && section === 'nimrWeekly' && $('#nimr')) return; // the reply being written keeps its place
  const at = document.activeElement?.dataset, tag = at?.a ? { ...at } : null, field = /^(ms|ac|pw|kh|hn|th)[A-Z]/.test(document.activeElement?.id) ? document.activeElement.id : '', scroll = SCROLLS.map(q => [$(q)?.scrollTop || 0, $(q)?.scrollLeft || 0]), pageAt = scrollY;
  $('#root').innerHTML = `<div class="app ${me.acting ? 'as' : ''}">${bar()}${sub === 'eval' ? evalPage() : sub === 'knight' ? knightPage() : PAGES[view]()}</div>`;
  // On a phone the marks table also scrolls sideways: a press on a mark must leave it, and the page, where they were.
  SCROLLS.forEach((q, k) => { if ($(q)) [$(q).scrollTop, $(q).scrollLeft] = scroll[k]; });
  if (before.view === view && before.sub === sub && scrollY !== pageAt) scrollTo(0, pageAt);
  if (onWeek()) wk().mounted(); else adminWeek?.left();
  if (onPeriod()) pd().mounted(); else adminPeriod?.left();
  if (onRing()) rg().mounted(); else adminRing?.left();
  if (onMessages()) ms().mounted(); else adminMessages?.left();
  if (onAccounts()) ac().mounted(); else adminAccounts?.left();
  if (onHonors()) hn().mounted(); else adminHonors?.left();
  if (onOwnHonors()) th().mounted(); else teacherHonors?.left();
  showDeck(); if (view === 'all') setTimeout(warm, 60);
  // «ارجع» buttons and finished steps reuse the page they came from instead of adding another.
  pages.track({ up: goingUp || before.sub && !sub && before.view === view }); goingUp = false; before = { view, sub };
  if (tag) [...document.querySelectorAll(`#root [data-a="${tag.a}"]`)].find(b => b.dataset.v === tag.v && b.dataset.k === tag.k && (b.dataset.p === tag.p || tag.k?.startsWith('bonus')))?.focus({ preventScroll: true });
  else if (field) $(`#${field}`)?.focus({ preventScroll: true }); // still typing after a background refresh
}

// ---------- زر الرجوع في المتصفح ----------
const who = a => a.role === 'admin' ? 'admin' : `${a.acting ? 'as.' : ''}${a.username}`;
const here = () => ({ who: who(me), view, ...(sub ? { sub } : {}), ...(view === 'section' ? { section } : {}) });
const pages = createPageHistory({
  place: here, home: () => ({ who: me ? who(me) : '', view: me ? NAV[me.role][0][0] : '' }), visit: visitPage,
  onEdge: () => { if (me) toast('اضغط رجوع مرة أخرى للخروج من المنصة'); }, documents: () => [document, view === 'section' ? deck?.frame.contentDocument : null],
});
async function visitPage(target) {
  if (switching || busy) return false;
  if (!me || !view) return 'skip'; // sign-in and choice pages: nothing of the platform is behind them
  if (target.who === who(me) && !PAGES[target.view]) return 'skip'; // a page that no longer exists
  if (view === 'section' && !await mayLeave()) return false;
  if (target.who !== who(me)) {
    const toAdmin = target.who === 'admin';
    if (toAdmin && !(me.acting || can.adminReturn) || !toAdmin && !(me.role === 'admin' && can.ownRing && !target.who.startsWith('as.'))) return 'skip';
    await sync?.flush();
    if (sync?.dirty && !await confirm('لديك درجات لم تُرسل', 'ستبقى محفوظة على هذا الجهاز، وتُرسل عندما تفتح هذه الحلقة منه مرة أخرى.', 'انتقل الآن', 'ابقَ هنا')) return false;
    if (me.acting) await moveTo(me.boss); else await switchAccount(() => toAdmin ? api.returnToAdmin() : api.openOwnRing());
    if (!me || !view || who(me) !== target.who) return true;
  }
  if (sub === 'eval') sync?.flush();
  if (target.view === 'section') { const known = SECTIONS[me.role].find(s => s[0] === target.section); if (!known) return 'skip'; ACTIONS.section(target.section); }
  else if (target.sub) open(target.view, target.sub);
  else ACTIONS.go(target.view);
  return true;
}

// ---------- البيانات ----------
function openWeek(value) {
  sync?.flush(); sync?.close(); week = value; cur = null;
  // The same key as before: marks typed offline on this device are never lost between versions.
  const own = createWeekSync({ api, teacher: me.username, term: term.id, week, storage: localStorage, key: `yassarnahu-term2:${me.id}:${me.acting ? `as-${me.username}:` : ''}${term.id}:${week}`, onChange: () => { if (sync === own) changed(); } });
  sync = own; own.open(data);
}
let asking = false;
async function changed() {
  touched = true;
  render();
  if (sync.state !== 'conflict' || asking) return;
  asking = true; const own = sync, names = new Map(data.students.map(s => [s.id, s.full_name]));
  const mine = await confirm('تغيّرت درجات من جهاز آخر', `</p><div class="cf">${own.conflicts.map(c => `<div><b>${esc(names.get(c.student_id))}</b>، ${FIELD_NAMES[c.key]}<br><small>هنا ${c.mine == null ? 'بلا درجة' : ar(c.mine)}، وفي الجهاز الآخر ${c.theirs == null ? 'بلا درجة' : ar(c.theirs)}</small></div>`).join('')}</div><p>`, 'اعتمد درجات هذا الجهاز', 'اعتمد الجهاز الآخر');
  asking = false; own.resolve(mine);
}
async function loadTeacher() {
  const [context, reportData, periods, sent, next, moved, rules] = await Promise.all([api.context(me.username, term.id), api.monthly(me.username, term.id, month), api.levelPeriods(term.id), api.rosterRequests(),
    isPeriodTwo(term, month) ? api.memorizationContinuations(me.username, term.id) : {}, api.classChanges(), api.rosterExceptions()]);
  const now = today(), open = periods.filter(p => p.is_open), chosen = open.find(p => p.starts_on <= now && p.ends_on >= now) || open.at(-1) || null;
  return { next, moved, rules, context, reportData, chosen, sheet: chosen ? await api.levelSheet(me.username, chosen.id) : null, sent };
}
function takeTeacher(next) { starts = new Map(Object.entries(next.next || {})); changes = next.moved; exceptions = next.rules; data = next.context; monthly = next.reportData; period = next.chosen; level = next.sheet; requests = next.sent; }
async function loadSchool() { const [rows, sent, teachers, audience] = await Promise.all([api.schoolWeek(term.id, week, month), api.rosterRequests(), api.lookTeachers(), api.lookAudience()]); return { rows, sent, look: { audience, teachers } }; }
function takeSchool(next) { school = next.rows; requests = next.sent; look = next.look; }
async function loadControl() { const own = me.id, next = await api.termProgress(term, months.filter(m => m <= today())); if (me?.id === own) control = next; }
async function loadMovers() { const id = moveFrom || school[0]?.username; movers = id ? await api.ringStudents(id) : []; }
async function load() {
  const turn = ++ticket;
  term = await api.term();
  if (!term) throw new Error('لم تُجهّز الإدارة الترم الدراسي بعد.');
  weeks = termWeeks(term); months = reportMonths(term);
  [states, monthStates] = await Promise.all([api.weekStates(term.id), api.monthStates(term.id)]);
  if (!weeks.includes(week)) week = weeks.filter(w => w <= today()).at(-1) || weeks[0];
  if (!months.includes(month)) month = months.filter(m => m <= today()).at(-1) || months[0];
  const [next, allowed] = await Promise.all([me.role === 'teacher' ? loadTeacher() : loadSchool(), api.privileges(me.role)]); if (turn !== ticket) return;
  can = { ...(me.acting ? { acting: true } : allowed), nimr: me.username === 'quran17' };
  if (me.role === 'teacher') { takeTeacher(next); openWeek(week); } else takeSchool(next);
  view ||= NAV[me.role][0][0];
  render(); if (me.role === 'admin') setTimeout(warm, 900);
}
const chosenHere = () => { try { return sessionStorage.getItem('yassarnahu-look-new') === me.id; } catch { return false; } };
const setChosen = on => { try { on ? sessionStorage.setItem('yassarnahu-look-new', me.id) : sessionStorage.removeItem('yassarnahu-look-new'); } catch { /* storage blocked */ } };
async function enter(account) {
  if (account.role === 'none') return location.assign('../'); // report viewers and unlinked accounts belong to the current look
  me = account; view = ''; sub = ''; week = ''; month = '';
  const memory = rememberedLook(me.id), allowed = me.role === 'admin' || await api.lookAllowed();
  if (!allowed || memory === 'old') return location.assign(OLD);
  if (memory !== 'new' && !chosenHere()) return choose();
  wait('جارٍ الفتح…'); await load();
}
async function switchAccount(work) { // «حلقتي» and back
  dropDeck(); sync?.close(); sync = null; switching = true; wait('جارٍ الفتح…');
  try { const account = await work(); reset(); switching = false; if (account) { me = account; setChosen(true); } await enter(account || { role: 'none' }); }
  catch (error) { switching = false; wait(errorText(error), true); }
}
// «فتح لوحته»: the same administration session works in the teacher's ring; the opening is recorded before this runs.
async function moveTo(account, page = '') {
  reset(); me = account; week = ''; month = ''; pickedStudent = ''; view = page; wait('جارٍ الفتح…');
  try { await load(); scrollTo(0, 0); } catch (error) { if (expired(error)) signedOut(); else wait(errorText(error), true); }
}
// An answer being written to a teacher stays between the pages; another account or signing out drops it.
const dropReply = async () => !adminMessages?.unsaved() || confirm('رد لم يُرسل', 'كتبت ردًا على رسالة معلم ولم ترسله. هل تتركه؟', 'اتركه', 'ابقَ هنا');
// Every opening of a teacher's dashboard is written in the log first; the frame's own sections write it themselves.
async function openTeacher(username) {
  if (!await dropReply()) return;
  if (await guarded(() => api.logTeacherOpen(username))) return actFor(username);
}
function actFor(username) {
  const r = school.find(x => x.username === username);
  if (!r) { toast('هذا المعلم غير نشط'); return ACTIONS.go('all'); }
  return moveTo({ id: me.id, role: 'teacher', acting: true, boss: me, username, name: r.name, ring: r.ring });
}
// عند العودة للصفحة: أحدث حالة محفوظة، دون المساس بما لم يُرسل بعد.
async function refresh() {
  if (!me || !term || !view || busy) return;
  const turn = ticket, at = [week, month].join();
  try {
    const [nextStates, nextMonths] = await Promise.all([api.weekStates(term.id), api.monthStates(term.id)]);
    if (me.role === 'teacher' && sync.dirty) await sync.flush();
    const next = me.role === 'teacher' ? await loadTeacher() : await loadSchool();
    if (turn !== ticket || at !== [week, month].join() || busy) return;
    states = nextStates; monthStates = nextMonths;
    if (me.role === 'teacher') { takeTeacher(next); sync.refresh(next.context); refreshPages(); } else { takeSchool(next); render(); refreshPages(); }
  } catch (error) { if (expired(error)) signedOut(); }
}
function reset() { dropDeck(); adminWeek?.reset(); adminPeriod?.reset(); adminRing?.reset(); adminMessages?.reset(); adminAccounts?.reset(); adminHonors?.reset(); teacherHonors?.reset(); lateOnly = false; sync?.close(); sync = null; me = null; data = null; control = null; view = ''; sub = ''; ticket++; clear(); }
function signedOut() { if (!me || switching) return; reset(); login('انتهت الجلسة. سجّل الدخول من جديد، وما لم يُرسل محفوظ على هذا الجهاز.'); }
async function guarded(work) {
  if (busy) return false; busy = true; render(); let ok = false;
  try { await work(); ok = true; touched = true; } catch (error) { if (expired(error)) signedOut(); else if (error.code !== 'conflict') toast(errorText(error)); }
  finally { busy = false; render(); }
  return ok;
}
const open = (next, page = '') => { clear(); view = next; sub = page; render(); scrollTo(0, 0); };

// The report itself is written in the platform's own editor (monthly-editor.mjs), with the same rules in every period.
async function sendReport(rows) {
  touched = true;
  try { await api.saveMonthly({ p_teacher: me.username, p_term: term.id, p_month: month, p_rows: rows, p_version: monthly.report?.version || 0 }); }
  catch (error) { if (expired(error)) signedOut(); else monthly = await api.monthly(me.username, term.id, month).catch(() => monthly); throw new Error(errorText(error)); }
  monthly = await api.monthly(me.username, term.id, month);
}
function openReport(id) {
  const scope = month, map = monthRows(), list = [...map.keys()].map(student), saved = sid => monthly.entries.some(e => e.student_id === sid) && monthDone(monthRows().get(sid));
  openMonthlyEditor({
    students: list, index: list.findIndex(s => s.id === id), saved, options: monthOptions(), canEdit: monthOpen(month), periodLabel: monthlyLabel(term, month), continuation: sid => starts.get(sid) || null,
    // A new third-period row begins from the student's last recorded point.
    getRow: sid => { const row = monthRows().get(sid), start = starts.get(sid); return start && start.state !== 'choose' && !monthlyAbsent(row) && needsStart(row.memorization) ? { ...row, memorization: startMemorization(start) } : row; },
    onSave: async (sid, row, { applyRevisionToAll } = {}) => {
      if (scope !== month) throw new Error('تغيّرت الفترة المعروضة. أغلق النافذة وأعد المحاولة.');
      const rows = monthRows(); rows.set(sid, row);
      await sendReport(monthlyStudentPayload(rows.values(), monthly.entries, sid, monthOptions()));
      toast(`حُفظ تقرير ${student(sid).full_name}`); render();
      if (applyRevisionToAll) await spreadRevision(sid, row.revision);
    },
    onClosed: () => { const next = [...monthRows()].find(([, r]) => !monthDone(r)); if (monthDone(monthRows().get(pickedStudent) || {}) && next) pickedStudent = next[0]; render(); },
  });
}
async function spreadRevision(source, revision) {
  const rows = monthRows(), targets = [...rows].filter(([id, r]) => id !== source && !monthlyAbsent(r) && !r.revision.none);
  if (!targets.length) return toast('لا يوجد طلاب آخرون حاضرون لتطبيق السور عليهم');
  const other = targets.filter(([, r]) => r.revision.surahs?.length && JSON.stringify(r.revision.surahs) !== JSON.stringify(revision.surahs)).length;
  if (!await confirm('تطبيق السور على باقي الطلاب؟', `تُسجَّل نفس سور المراجعة لـ ${students(targets.length)}.${other ? ` منهم ${students(other)} لهم سور مختلفة وستُستبدل.` : ''} لا يتغيّر الغائبون ولا من اخترت لهم «لا توجد مراجعة».`, 'طبّق على الجميع')) return;
  for (const [id, r] of targets) rows.set(id, { ...r, revision: structuredClone(revision) });
  try { await sendReport([...rows.values()]); toast(`طُبّقت السور على ${students(targets.length)}`); } catch (error) { toast(error.message); }
  render();
}
async function decide(id, approve) {
  const q = requests.find(x => x.id === id); let choice = {}, note = '';
  if (approve && q.reason === 'other_ring') {
    const answer = await ask(`<h2>إلى أي حلقة ينتقل ${esc(q.student_name)}؟</h2><label>الحلقة<select name="to"><option value="">اختر الحلقة</option>${school.filter(r => r.username !== q.teacher_username).map(r => `<option value="${r.username}">${esc(r.ring)}، ${esc(r.name)}</option>`).join('')}</select></label><div class="act" style="margin-top:18px;flex-wrap:wrap"><button class="btn" value="yes">انقله</button><button class="btn x" value="only">احذفه من حلقته فقط</button><button class="btn x" value="no">رجوع</button></div>`, { need: (f, value) => value === 'only' || f.to ? '' : 'اختر الحلقة التي ينتقل إليها.' });
    if (!answer.value) return; choice = answer.value === 'only' ? { archiveOnly: true } : { transferTo: answer.to };
  } else if (!approve) { const answer = await ask(`<h2>رفض طلب ${esc(q.student_name)}؟</h2><label>السبب، ويظهر للمعلم<textarea name="note" rows="2" maxlength="500"></textarea></label>${buttons('ارفض الطلب')}`); if (!answer.value) return; note = answer.note || ''; }
  await guarded(async () => { await api.decideRosterRequest(id, approve, note, choice); takeSchool(await loadSchool()); toast(approve ? 'قُبل الطلب' : 'رُفض الطلب'); });
}

const unfinished = v => { const p = onPeriod() && pd().progress(v) || control?.months[v]; return p?.remaining ? ` لم يكمل ${teachersN(p.remaining)} من ${ar(p.total)} تقارير هذه الفترة بعد.` : ''; };
const ACTIONS = {
  section(v) { section = v; open('section'); },
  ownRing() { return switchAccount(() => api.openOwnRing()); }, async toAdmin() {
    await sync?.flush();
    if (sync?.dirty && !await confirm('لديك درجات لم تُرسل', 'ستبقى محفوظة على هذا الجهاز، وتُرسل عندما تفتح حلقتك منه مرة أخرى.', 'انتقل الآن', 'ابقَ هنا')) return;
    if (can.adminReturn) return switchAccount(() => api.returnToAdmin());
    const answer = await ask(`<h2>لوحة الإدارة</h2><p>ادخل بحساب الإدارة. وترجع لحلقتك بعدها من زر «حلقتي» دون كلمة مرور.</p><label>اسم مستخدم الإدارة أو البريد<input name="user" dir="ltr" autocomplete="username" autocapitalize="none" spellcheck="false"></label><label>كلمة المرور<input name="pass" type="password" dir="ltr" autocomplete="current-password"></label>${buttons('افتح لوحة الإدارة')}`, { need: f => f.user.trim() && f.pass ? '' : 'اكتب اسم المستخدم وكلمة المرور.' });
    if (!answer.value) return;
    let account; switching = true; dropDeck();
    await guarded(async () => { account = await api.openAdmin(answer.user.trim(), answer.pass); });
    switching = false;
    if (account) return switchAccount(async () => account);
  },
  go(v) { if (view === 'section') { refresh(); goingUp ||= v === 'all'; } if (v === 'month') pickedStudent = ''; open(v); if (v === 'set') { const fail = error => { if (expired(error)) signedOut(); else toast(errorText(error)); }; loadMovers().then(render, fail); loadControl().then(render, fail); } },
  async exitActing() {
    await sync?.flush();
    if (sync?.dirty && !await confirm('لديك درجات لم تُرسل', 'ستبقى محفوظة على هذا الجهاز، وتُرسل عندما تفتح لوحة هذا المعلم منه مرة أخرى.', 'ارجع للإدارة', 'ابقَ هنا')) return;
    section = 'teacherAccounts'; goingUp = true; return moveTo(me.boss, 'section');
  },
  undo() { const back = undo; clear(); back?.(); }, retry() { start(); },
  look(v) { const keep = $('#keep').checked; rememberLook(me.id, keep ? v : null); setChosen(v === 'new'); if (me.role === 'teacher') api.saveLook(v).catch(() => {}); if (v === 'old') return location.assign(OLD); wait('جارٍ الفتح…'); load().catch(error => wait(errorText(error), true)); },
  toOld() { rememberLook(me.id, null); setChosen(false); location.assign(OLD); },
  async swap() {
    rating = 0;
    const answer = await ask(`<h2>ما رأيك في الشكل الجديد؟</h2><div class="seg" role="group" aria-label="رأيك">${[[3, 'أعجبني'], [2, 'مقبول'], [1, 'لم يعجبني']].map(([v, t]) => `<button type="button" data-a="rate" data-v="${v}" aria-pressed="false">${t}</button>`).join('')}</div><label style="margin-top:14px">ملاحظتك، إن وُجدت<textarea name="note" rows="3" maxlength="500"></textarea></label><div class="act" style="margin-top:16px;flex-wrap:wrap"><button class="btn" value="send">أرسل رأيي</button><button class="btn x" value="old">ارجع للشكل الحالي</button><button class="btn x" value="no">إغلاق</button></div>`, { need: (f, value) => rating || f.note.trim() || value === 'old' ? '' : 'اختر رأيك أو اكتب ملاحظة.' });
    if (!answer.value) return;
    const has = rating || answer.note.trim();
    if (answer.value === 'old') { await sync.flush(); if (sync.dirty && !await confirm('لديك درجات لم تُرسل', 'ستبقى محفوظة على هذا الجهاز، وتُرسل عندما تفتح الشكل الجديد مرة أخرى.', 'انتقل الآن', 'ابقَ هنا')) return; await api.saveLook('old', rating || null, has ? answer.note : null).catch(() => {}); rememberLook(me.id, null); setChosen(false); return location.assign(OLD); }
    await guarded(async () => { await api.saveLook('new', rating || null, answer.note); toast('وصل رأيك إلى الإدارة، شكرًا لك'); });
  },
  rate(v) { rating = +v; document.querySelectorAll('#dlg [data-a=rate]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v)); },
  // المعلم
  eval(v) { clear(); cur = v || roster().find(s => !complete(s))?.id || null; open('week', 'eval'); if (cur) document.getElementById(`r${cur}`)?.scrollIntoView({ block: 'center' }); },
  pt(v, k, b) { cur = v; sync.edit(v, { [k]: +b.dataset.p }); },
  full() {
    const rest = roster().filter(s => !complete(s)), old = rest.map(s => ({ ...sync.rows.get(s.id) })), all = Object.fromEntries(SCORE_FIELDS.map(f => [f.key, f.max]));
    const many = rows => { quiet = true; for (const { student_id, ...marks } of rows) sync.edit(student_id, marks); quiet = false; render(); };
    cur = null; many(rest.map(s => ({ student_id: s.id, ...all }))); toast('سُجلت الدرجة الكاملة للباقين', () => many(old));
  },
  back() { sync.flush(); open('week'); }, knight() { open('week', 'knight'); },
  approve() { const before = sync.approved; return guarded(async () => { await sync.submit(); data = await api.context(me.username, term.id); sub = ''; toast(before ? 'حُفظت التعديلات' : 'اعتُمد الأسبوع ووصلت النتائج إلى الإدارة'); }); },
  async discard() { if (await confirm('تراجع عن التعديلات؟', 'ترجع الدرجات كما هي محفوظة عند الإدارة.', 'نعم، تراجع')) sync.discard(); },
  pick(v) { if (!canEdit()) return; return guarded(async () => { await sync.saveKnight(v); data = await api.context(me.username, term.id); sub = ''; toast(`${student(v).full_name} فارس الأسبوع`); }); },
  stud(v) { pickedStudent = v; if (view === 'studs' && !sub) render(); else open('studs'); }, mon(v) { pickedStudent = v; render(); }, report(v) { openReport(v); }, toMonth(v) { pickedStudent = v; open('month'); },
  async level(v, k) {
    if (levelOf(v)?.level === k) return; let note = '';
    if (k === 'struggling') { const answer = await ask(`<h2>ما سبب تعثر ${esc(student(v).full_name)}؟</h2><label>السبب<textarea name="note" rows="2" maxlength="300">${esc(levelOf(v)?.note)}</textarea></label>${buttons('احفظ المستوى')}`, { need: f => f.note.trim() ? '' : 'اكتب سبب التعثر.' }); if (!answer.value) return; note = answer.note.trim(); }
    await guarded(async () => {
      try { await api.saveStudentLevels({ p_teacher: me.username, p_period: period.id, p_rows: [{ student_id: v, level: k, note }], p_version: level.sheet?.version || 0 }); toast(`مستوى ${student(v).full_name}: ${levelLabel(k)}`); }
      finally { level = await api.levelSheet(me.username, period.id); }
    });
  },
  async add() {
    const answer = await ask(`<h2>إضافة طلاب إلى حلقة ${esc(me.ring)}</h2><label>اكتب كل اسم في سطر<textarea name="names" rows="4"></textarea></label>${buttons('أرسل الطلب')}`, { need: f => f.names.trim() ? '' : 'اكتب اسم طالب واحد على الأقل.' });
    if (!answer.value) return; const list = answer.names.split('\n').map(x => x.trim().replace(/\s+/g, ' ')).filter(Boolean);
    await guarded(async () => { await api.requestRosterAdditions(list.map(full_name => ({ full_name })), me.username); requests = await api.rosterRequests(); toast('وصل الطلب إلى الإدارة'); });
  },
  async leave(v) {
    const s = student(v), answer = await ask(`<h2>لماذا يخرج ${esc(s.full_name)} من حلقتك؟</h2><label>السبب<select name="reason">${REASONS.map(r => `<option value="${r[0]}">${r[1]}</option>`).join('')}</select></label><label style="margin-top:12px">ملاحظة للإدارة<textarea name="note" rows="2" maxlength="300"></textarea></label>${buttons('أرسل الطلب')}`, { need: f => f.reason === 'other' && !f.note.trim() ? 'اكتب السبب في الملاحظة.' : '' });
    if (!answer.value) return;
    await guarded(async () => { await api.requestRosterStatus(v, false, answer.reason, answer.note.trim()); requests = await api.rosterRequests(); toast('وصل الطلب إلى الإدارة'); });
  },
  // الإدارة
  ring(v) { rg().pick(v); if (view !== 'rings') open('rings'); }, late() { lateOnly = !lateOnly; render(); },
  accept(v) { return decide(v, true); }, reject(v) { return decide(v, false); },
  setTab(v) { setTab = v; render(); },
  async weekOpen(v) {
    const to = !isOpen(v), name = weekTitle(v);
    if (!await confirm(to ? `فتح ${name}؟` : `إغلاق ${name}؟`, to ? 'يستطيع كل المعلمين تعديل تقييم هذا الأسبوع حتى تغلقه.' : 'لن يستطيع المعلمون تعديل تقييم هذا الأسبوع حتى تفتحه من جديد. الدرجات المحفوظة لا تتغير.', to ? 'افتح الأسبوع' : 'أغلق الأسبوع')) return;
    await guarded(async () => { await api.setWeekOpen(term.id, v, to); states = await api.weekStates(term.id); toast(to ? `فُتح ${name} للمعلمين` : `أُغلق ${name}`); });
  },
  async monthOpen(v) {
    const to = !monthOpen(v), name = monthlyLabel(term, v);
    if (!await confirm(to ? `فتح تقارير ${name}؟` : `إغلاق تقارير ${name}؟`, to ? 'يستطيع كل المعلمين كتابة تقارير هذه الفترة وتعديلها.' : `لن يستطيع المعلمون كتابة تقارير هذه الفترة حتى تفتحها من جديد. التقارير المحفوظة لا تتغير.${unfinished(v)}`, to ? 'افتح الفترة' : 'أغلق الفترة')) return;
    await guarded(async () => { await api.setMonthOpen(term.id, v, to); monthStates = await api.monthStates(term.id); toast(to ? `فُتحت ${name} للمعلمين` : `أُغلقت ${name}`); });
  },
  async parentSee(v) {
    const to = !parentSees(v), name = monthlyLabel(term, v);
    if (!await confirm(to ? `إظهار ${name} لأولياء الأمور؟` : `إخفاء ${name} عن أولياء الأمور؟`, to ? `تظهر ${name} في صفحة «تقرير ابني» لكل أولياء الأمور.${unfinished(v)}` : 'لن تظهر في صفحة «تقرير ابني» حتى تعيد إظهارها. البيانات المحفوظة لا تتغير.', to ? 'أظهرها' : 'أخفها')) return;
    await guarded(async () => { await api.setMonthParentVisible(term.id, v, to); monthStates = await api.monthStates(term.id); toast(to ? `ظهرت ${name} لأولياء الأمور` : `أُخفيت ${name} عن أولياء الأمور`); });
  },
  async periodRep(v) { if (await guarded(async () => { month = v; takeSchool(await loadSchool()); })) ACTIONS.section('monthlyProgress'); },
  async audience(v) {
    if (v === look.audience) return;
    if (v === 'none' && !await confirm('إغلاق تجربة الشكل الجديد؟', 'يدخل كل المعلمين إلى الشكل الحالي، ولا يتأثر أي شيء حفظوه.', 'أغلق التجربة')) return;
    if (v === 'all' && !await confirm('فتح التجربة لكل المعلمين؟', `تظهر صفحة الاختيار لكل معلمي ${rings(school.length)} عند دخولهم.`, 'افتحها للجميع')) return;
    await guarded(async () => { await api.setLookAudience(v); look.audience = await api.lookAudience(); toast({ none: 'أُغلقت التجربة', invited: 'التجربة الآن لمن تدعوهم فقط', all: 'فُتحت التجربة لكل المعلمين' }[v]); });
  },
  invite(v) { const to = !look.teachers.find(t => t.teacher_username === v)?.invited, r = school.find(x => x.username === v); return guarded(async () => { await api.inviteToLook(v, to); look.teachers = await api.lookTeachers(); toast(to ? `دُعي ${r.name} إلى التجربة` : `أُلغيت دعوة ${r.name}`); }); },
  peek(_, __, button) { const input = $('#pass'), show = input.type === 'password'; input.type = show ? 'text' : 'password'; button.setAttribute('aria-pressed', show); button.setAttribute('aria-label', show ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'); },
  async logout() {
    await sync?.flush();
    if (sync?.dirty && !await confirm('لديك درجات لم تُرسل', 'ستبقى محفوظة على هذا الجهاز، وتُرسل عندما تدخل منه بحسابك مرة أخرى.', 'اخرج', 'ابقَ هنا')) return;
    setChosen(false); reset(); await api.logout(); login();
  },
};
for (const name of ['wkFocus', 'wkShow', 'wkSort', 'wkRing', 'wkRetry', 'wkPdf', 'wkAct', 'wkReopen']) ACTIONS[name] = (...args) => wk().actions[name](...args);
for (const name of ['pdFocus', 'pdShow', 'pdSort', 'pdRing', 'pdRetry', 'pdPdf', 'pdEdit', 'pdReview', 'pdJuz', 'pdWhats', 'pdLevelView', 'pdLevelRing', 'pdLevelNew', 'pdLevelEdit', 'pdLevelOpen']) ACTIONS[name] = (...args) => pd().actions[name](...args);
for (const name of ['rgPick', 'rgSort', 'rgRetry', 'rgAct', 'rgScores', 'rgReport', 'rgLevels']) ACTIONS[name] = (...args) => rg().actions[name](...args);
for (const name of ['msRetry', 'msFilter', 'msBack', 'msPick', 'msCopy', 'msLink', 'msStatus', 'msDecide', 'msBulk', 'msKeep']) ACTIONS[name] = (...args) => ms().actions[name](...args);
for (const name of ['acRetry', 'acFilter', 'acOpen', 'acNew', 'acPass', 'acCopy', 'acTpl', 'acPush']) ACTIONS[name] = (...args) => ac().actions[name](...args);
for (const name of ['hnRetry', 'hnPane', 'hnShow', 'hnHonor', 'hnClear', 'hnPdf', 'hnTeacher', 'hnParts', 'hnRound', 'hnLevels', 'hnRemind', 'hnLevel', 'hnEdit', 'hnWho', 'hnChoose', 'hnAdd']) ACTIONS[name] = (...args) => hn().actions[name](...args);
for (const name of ['thRetry', 'thShow', 'thUndo', 'thHonor', 'thPick', 'thSave']) ACTIONS[name] = (...args) => th().actions[name](...args);
Object.assign(ACTIONS, editor.actions);
const refreshPages = () => { for (const page of [adminWeek, adminPeriod, adminRing, adminMessages, adminAccounts, adminHonors, teacherHonors]) page?.refresh(); };
setInterval(() => { if ((onWeek() || onPeriod() || onRing() || onMessages() || onAccounts() || onHonors() || onOwnHonors()) && document.visibilityState === 'visible' && !busy && !document.querySelector('dialog[open]') && !document.activeElement?.matches('select,textarea,input')) refreshPages(); }, 60000);
addEventListener('beforeunload', event => { if (adminWeek?.unsaved() || adminMessages?.unsaved() || teacherHonors?.unsaved()) event.preventDefault(); });
document.addEventListener('click', event => { const b = event.target.closest('[data-a]'); if (b && !b.disabled) { if ((view === 'section' || adminMessages?.unsaved()) && !b.closest('#dlg') && ['go', 'stud', 'ring', 'logout', 'toOld', 'swap', 'ownRing', 'toAdmin', 'exitActing', onAccounts() || onOwnHonors() ? 'section' : ''].includes(b.dataset.a)) mayLeave(b.dataset.a).then(ok => { if (ok) ACTIONS[b.dataset.a](b.dataset.v, b.dataset.k, b); }); else ACTIONS[b.dataset.a]?.(b.dataset.v, b.dataset.k, b); } else if (!event.target.closest('.sr') && $('#res')) $('#res').innerHTML = ''; });
document.addEventListener('change', async event => {
  const { id, value } = event.target;
  try {
    if (id === 'week') { if (me.role === 'teacher') { openWeek(value); render(); } else { week = value; await load(); } }
    else if (id === 'month') { month = value; pickedStudent = ''; adminPeriod?.monthPicked(); await load(); }
    else if (onPeriod() && pd().change(id, value)) return;
    else if (onMessages() && ms().change(event.target)) return;
    else if (onHonors() && hn().change(id, value)) return;
    else if (onOwnHonors() && id === 'khRound') await th().change(id, value);
    else if (id === 'rgring') rg().pick(value);
    else if (id === 'wkring') wk().pickRing(value);
    else if (id === 'moveFrom') { moveFrom = value; await loadMovers(); render(); }
  } catch (error) { if (expired(error)) signedOut(); else wait(errorText(error), true); }
});
document.addEventListener('toggle', event => { if (onMessages()) ms().toggle(event.target); }, true);
document.addEventListener('input', event => {
  if (onMessages() && ms().input(event.target) || onAccounts() && ac().input(event.target) || editor.input(event.target) || onHonors() && hn().input(event.target) || onOwnHonors() && th().input(event.target)) return;
  if (event.target.id !== 'q') return;
  const q = event.target.value.trim().toLowerCase(), list = (me.role === 'teacher' ? active().map(s => ['stud', s.id, s.full_name]) : school.map(r => ['ring', r.username, `${r.name}، ${r.ring}`])).filter(x => x[2].toLowerCase().includes(q)).slice(0, 6);
  $('#res').innerHTML = q ? `<div class="res">${list.map(x => `<button data-a="${x[0]}" data-v="${esc(x[1])}">${esc(x[2])}</button>`).join('') || '<p>لا توجد نتيجة</p>'}</div>` : '';
});
document.addEventListener('submit', async event => {
  const form = event.target; if (form.id === 'pwf') { event.preventDefault(); return ac().submit(form); }
  if (!['login', 'tf'].includes(form.id)) return; // dialogs handle their own forms
  event.preventDefault(); if (busy) return;
  if (form.id === 'tf') {
    const { student: id, to } = Object.fromEntries(new FormData(form)), s = movers.find(x => x.id === id), target = school.find(r => r.username === to);
    if (!target) return toast('اختر الحلقة التي ينتقل إليها الطالب');
    if (!await confirm(`نقل ${esc(s.full_name)}؟`, `ينتقل إلى حلقة ${esc(target.ring)} مع ${esc(target.name)}، وتبقى درجاته السابقة محفوظة.`, 'انقل الطالب')) return;
    return guarded(async () => { await api.manageStudent({ p_id: s.id, p_name: s.full_name, p_teacher: to, p_active: true }); takeSchool(await loadSchool()); await loadMovers(); toast(`انتقل ${s.full_name} إلى حلقة ${target.ring}`); });
  }
  const user = $('#user').value.trim(), pass = $('#pass').value, bad = text => { $('#bad').innerHTML = `<p class="bad">${esc(text)}</p>`; };
  if (!user || !pass) return bad('اكتب اسم المستخدم وكلمة المرور.');
  busy = true; $('#enter').disabled = true; $('#enter').textContent = 'جارٍ الدخول…'; $('#bad').innerHTML = '';
  let account; try { account = await api.login(user, pass); } catch (error) { bad(errorText(error)); }
  busy = false; if (!account) { $('#enter').disabled = false; $('#enter').textContent = 'دخول'; $('#pass').focus(); return; }
  try { await enter(account); } catch (error) { wait(errorText(error), true); }
});
addEventListener('online', () => sync?.flush());
addEventListener('pagehide', () => sync?.flush());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { refresh(); newer(); } else sync?.flush(); });
// A page left open for days keeps its old files: on coming back to it, a newer published version opens by itself,
// only from a resting page (no unsaved marks, no dialog, no section frame, no acting for a teacher).
const VERSION = new URL(import.meta.url).searchParams.get('v');
async function newer() {
  const resting = () => me && view && (view !== 'section' || onWeek() && !adminWeek?.unsaved() || onPeriod() || onMessages() || onAccounts() || onHonors() || onOwnHonors()) && !teacherHonors?.unsaved() && !adminMessages?.unsaved() && !(onAccounts() && ac().typing()) && !sub && !busy && !me.acting && !sync?.dirty && !document.querySelector('dialog[open]') && !document.activeElement?.matches('input,textarea,select');
  if (!VERSION || !resting()) return;
  try {
    const page = await (await fetch('./', { cache: 'reload' })).text(), latest = page.match(/riwaq\.mjs\?v=(\d+)/)?.[1];
    if (latest && +latest > +VERSION && resting()) location.reload();
  } catch { /* offline: this version keeps working */ }
}

async function start() {
  const config = window.YASSARNAHU_TERM2 || {};
  $('#trial').hidden = config.trial !== true;
  if (!config.supabaseUrl) return wait('قاعدة بيانات التجربة لم تُربط بعد.');
  try { api ??= createApi(window.supabase.createClient, config); api.listening ??= (api.onSignedOut(signedOut), true); const account = await api.account(); if (account) await enter(account); else login(); }
  catch (error) { if (expired(error)) { await api?.logout(); login(); } else wait(errorText(error), true); }
}
start();
