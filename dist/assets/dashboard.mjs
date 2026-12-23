import { brandLockup, platformName, schoolName } from './brand.mjs';
import { createNimrWeeklyEditor } from './nimr-weekly-editor.mjs?v=sheets1';
import { createNimrWeeklyBoard } from './nimr-weekly-board.mjs?v=sheets1';
import { createStudentLevels } from './student-levels-view.mjs?v=sheets1';
import { createTeacherAccounts } from './teacher-accounts-view.mjs?v=3';
import { createSupportInbox } from './support-inbox-view.mjs?v=3';
import { createRoundFour } from './khairkom-round-four.mjs?v=levels1';
import { openLevelDialog, levelName } from './khairkom-levels.mjs?v=1';
import { khairkomAdminMarkup, reminderText } from './khairkom-admin-view.mjs?v=3';
import { createIssuesInbox, createTeacherSupport } from './platform-issues-view.mjs?v=4';
import { createStudentControl } from './student-control-view.mjs?v=1';
import {reviewRosterRequests} from './roster-request-bulk.mjs?v=reasons1';
import {askRemovalReason,reasonBlock,transferDecision} from './roster-request-reasons.mjs?v=reasons1';
import {mountMyAccount, renderMyAccountPage} from './my-account.mjs?v=page1';
import { arabicDigits } from './dashboard-numerals.mjs?v=1';
import { monthlyRosterMarkup, openMonthlyEditor, normalizeName } from './monthly-editor.mjs?v=4';
import { foldOpen, foldClose, foldSection, bindFoldMemory } from './fold-section.mjs?v=1';
import {notePlaceholder, teacherComparisonText, whatsappLink, whatsappNumber} from './whatsapp-message.mjs?v=2';
import {mountTeacherAppearance} from './teacher-appearance.mjs?v=account1';
import {mountDashboardIdentity} from './dashboard-identity.mjs?v=monthly-reading5';
import {buildMonthlyReadingTable,monthlyReadingHeading} from './monthly-report-view.mjs?v=periods3c';
import {teacherWeeks} from './teacher-week-model.mjs?v=breaks1';
import { summarizeMonthlyTeachers } from './monthly-progress-model.mjs?v=periods3c';
import { createMonthlyComparison } from './monthly-comparison-view.mjs?v=sheets1';
import { weeklyInsights, evaluationSignature, WEEKLY_MAX } from './weekly-insights-model.mjs?v=class-history2';
import { bindChartTooltips, barDotChart, columnChart, sparkline } from './comparison-charts.mjs?v=3';
import { emptyMonthly, monthlyFreeText, monthlyProblem, monthlyDraftProblem, termMonths, monthlyLabel, SURAHS, monthlyRangeText, monthlyProgress, applyMonthlyAmounts, copyMonthlyAmounts, copyMemorizationToRevision, monthlyAbsent, setMonthlyAbsent, mergeMonthlyRoster, joinedByMonthEnd, rosterMonth, monthlySavedComplete, monthlyStudentPayload, monthlyHasChanges, reportMonths, isPeriodTwo } from './monthly-model.mjs?v=periods3c';
import { startMemorization, periodTwoMemorizationProblem } from './period-two-model.mjs?v=periods3c';
import { revisionFromSurahs, isSurahRevision, normalizeSurahs } from './revision-surahs.mjs?v=periods3c';
import { memorizationBlock, revisionBlock, surahPickerMarkup, pickerCountText, periodTwoHint, needsStart, memorizationStatusMarkup } from './period-two-view.mjs?v=periods3c';
import { SCORE_FIELDS, emptyScores, scoreTotal, validateScores, termWeeks, semesterSummary, weekNumber, weekEnd } from './evaluation-model.mjs?v=breaks1';
import { applyEditedNominee, applySavedNominations, filterNominations, nominationGroups, nominationRoundLabels, nominationType, openRound, nominationFilterLabel, formatTestParts, testPartLabel, testPartOptions, normalizeIdentityNumber, validIdentityNumber, validTestParts } from './khairkom-model.mjs?v=nasfirst';
import { downloadSheets, layoutReport } from './report-sheet.mjs?v=1';
import { buildWeeklyReport, buildKhairkomReport, buildChampionsReport, buildTeacherProgressReport, buildMonthlyReport } from './report-layout.mjs?v=sheets1';
import { summarizeTeacherProgress } from './admin-progress-model.mjs?v=monthly-admin1';
import { createPageHistory } from './page-history.mjs?v=1';
import { classChangeFor, classChangeBanner, classChangeSchoolNote, weekBeforeChange, monthBeforeChange, monthsBeforeChange, monthHistoryOnly, weekHistoryOnly } from './class-change.mjs?v=3';

const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const dateLabel = date => new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date());
// Arabic counting with the noun: ١ طالب، ٢ طالبان، ٣–١٠ طلاب، ١١+ طالبًا.
const nStudents = count => `${count} ${count === 1 ? 'طالب' : count === 2 ? 'طالبان' : count >= 3 && count <= 10 ? 'طلاب' : 'طالبًا'}`;
function errorText(error) {
  if (error?.message && /[\u0600-\u06ff]/.test(error.message) && error?.code !== '42501') return error.message;
  if (error?.code === '23514') return 'تحقق من نطاق النقاط والبيانات المدخلة.';
  if (error?.code === '23505') return 'هذه البيانات موجودة بالفعل. راجع القائمة قبل الإضافة.';
  if (error?.code === '42501') return /[\u0600-\u06ff]/.test(error.message||'')?error.message:'ليس لديك صلاحية لتنفيذ هذا الإجراء.';
  if (error?.message && /[\u0600-\u06ff]/.test(error.message)) return error.message;
  return 'تعذر الاتصال بقاعدة البيانات. أعد المحاولة؛ لم نعتمد تغييراتك.';
}

// onActAsTeacher(teacher): the authorized administration account opens a teacher's dashboard.
// onExitActing(): back from a teacher's dashboard (account.acting_admin) to the administration.
// onSwitchToOwnRing() / onReturnToAdmin(): «حلقتي» switches the session to the linked teacher account and back (own-teacher-switch.sql).
export async function mountDashboard(root, { repository: repo, account, onLogout, onChangePassword, onActAsTeacher, onExitActing, onSwitchToOwnRing, onReturnToAdmin, preview = false, browserPages = false }) {
  const readOnly = account.readOnly === true;
  const acting = account.acting_admin === true;
  // own-teacher-ring.sql / own-teacher-switch.sql: one sign-in for the administration account and its own teacher account.
  const ownRing = account.role === 'admin' && account.act_as_teacher === true && !!account.own_teacher?.username && !!onSwitchToOwnRing;
  const adminReturn = account.role === 'teacher' && !acting && !!onReturnToAdmin;
  root.classList.toggle('dashboard-read-only', readOnly);
  let terms = [], teachers = [], termId = '', teacherId = account.username || '', week = '', view = account.role === 'admin' ? 'reports' : 'home';
  let classChanges = [], classChangesLoaded = false, rosterExceptions = [], teacherPhones = new Map(), context = { students: [], reviews: [], evaluations: [], honors: [] }, overview = null, weekStates = [], monthStates = [], monthlyOverview = {reports:[],entries:[],students:[]};
  let loadedMonthlyScope = '';
  // Second period: student id -> where memorization continues (report-periods.sql).
  let continuations = new Map();
  let scores = new Map(), dirty = false, honorDirty = false, knightDirty = false, busy = false, generation = 0, monthlyDirty = false, month = '', monthlyData = { report: null, entries: [] }, monthlyRows = new Map(), champions = [], chosenKnight = '', selectedHonors = new Set(), khairkomData = { sets: [], rows: [], students: [] }, nominatedStudents = new Map(), identityNumbers = new Map(), nominationDirty = false;
  let messageTimer, editingStudent = '', rosterDirty = false, monthlyTeacherFilter = null, monthlyStudentFilter = 'pending';
  let nominationSaveReceipt = null, rosterRequests = [], requestFilter = 'pending', rosterPollTimer, rosterPolling=false, dashboardClosed=false;
  const selectedRequestIds = new Set(), requestNotes = new Map(), requestTransfers = new Map();
  let rosterBatchReport = '', nominationPeriod;
  let roundAccess = {2:false,3:undefined,4:undefined};
  const nominationTypes = new Map();
  const nominationRoundLabel = () => nominationRoundLabels[nominationPeriod];
  const nominationRounds = () => [1,2,...(roundAccess[3] === undefined ? [] : [3]),...(roundAccess[4] === undefined ? [] : [4])];
  const contextNominationPeriod = () => ['khairkom','khairkomReport'].includes(view) ? nominationPeriod : 1;
  const nominationPeriodControl = () => `<div class="khairkom-month-control"><label>دورة الترشيح<select data-khairkom-period aria-label="دورة ترشيحات خيركم">${nominationRounds().map(period => `<option value="${period}" ${period===nominationPeriod?'selected':''}>${nominationRoundLabels[period]}</option>`).join('')}</select></label></div>`;
  const readRoundAccess = async () => termId
    ? repo.khairkomRoundState ? repo.khairkomRoundState(termId) : {2:await repo.khairkomSecondMonthState(termId)}
    : {2:false};
  let progressFocus = 'weekly', weeklyEditing = false, progressDetailsOpen = false; // teachers' list on the overview: folded until asked for
  let nominationFilters = {parts:[], mode:'all', teacher:'', className:''}, nominationReport = null;
  let kxTeacherFilter = 'all', kxTeacherSearch = '', kxTab = 'memorization'; // صفحة خيركم عند الإدارة: فرز بطاقات المعلمين وتبويب المرشحين
  const nominationViewer = account.role === 'admin' || account.khairkom_viewer === true;
  const identityEditor = !readOnly && (account.role === 'admin' || account.khairkom_identity_editor === true);
  const nominationAdder = !readOnly && (account.role === 'admin' || account.khairkom_nomination_adder === true);
  const reportData = () => nominationReport || {...khairkomData, teachers};
  const filteredNominations = () => filterNominations(reportData(), reportData().teachers, nominationFilters, nominationPeriod);
  const admin = account.role === 'admin';
  // Teachers open "حسابي" as a dashboard page; the administration keeps the dialog.
  const accountPage = !admin && !acting && !!onChangePassword;
  const accountTools = { loadProfile: () => repo.myProfile(), changeLoginName: name => repo.setLoginName(name) };
  const manager = admin || account.roster_manager;
  const canManageRoster = () => manager || teacherId === account.username;
  const weeklyNarrativeOwner = !admin && account.role === 'teacher' && account.username === 'quran17';
  const weeklyNarrativeViewer = weeklyNarrativeOwner || admin;
  const monthlyReader = admin || account.username === 'quran17';
  const monthlyOverviewMode = () => admin || ['monthlyReport','monthlyProgress'].includes(view);
  const selectedTerm = () => terms.find(term => term.id === termId);
  const teacher = () => teachers.find(row => row.username === teacherId) || account;
  const review = () => context.reviews.find(row => row.week_start === week);
  const weekOpen = value => value >= (selectedTerm()?.starts_on || '') && weekStates.find(row => row.week_start === value)?.is_open !== false;
  const currentWeek = () => { const date = new Date(`${today()}T00:00:00Z`); date.setUTCDate(date.getUTCDate() - date.getUTCDay()); return date.toISOString().slice(0,10); };
  const khairkomOpen = () => nominationPeriod === 1 ? weekOpen(currentWeek()) : roundAccess[nominationPeriod] === true;
  const canManageNominees = () => selectedTerm()?.active && (nominationPeriod === 1 || khairkomOpen());
  function nominationAccessControl() {
    if (nominationPeriod === 1) return '';
    const open = khairkomOpen(), label = nominationRoundLabel();
    return `<div class="week-workflow"><div><span class="week-workflow-icon">${open?'◉':'⊘'}</span><div><strong>${label} · ${open?'مفتوح':'مغلق'}</strong><small>${open?'يمكن حفظ الترشيحات.':'يمكنك استعراض الترشيحات المحفوظة.'}</small></div></div>${admin?`<button class="week-toggle ${open?'':'closed'}" id="toggle-khairkom-round" type="button" role="switch" aria-checked="${open}" ${selectedTerm()?.active?'':'disabled'}><b>${open?'إغلاق':'فتح'} ${label}</b></button>`:''}</div>`;
  }
  function loadNomineeDraft(nominations, period) {
    const rows = nominations.rows.filter(row => row.teacher_username === teacherId);
    nominatedStudents = new Map(rows.map(row => [row.student_id,[...(row.test_parts || [])]]));
    identityNumbers = new Map(rows.map(row => [row.student_id,row.identity_number || '']));
    nominationTypes.clear();
    for (const row of rows) nominationTypes.set(row.student_id,nominationType(period,row.test_parts));
  }
  function nominationTypeSelect(attribute, type, disabled = false) {
    if (!openRound(nominationPeriod)) return '';
    return `<label>نوع الترشيح<select ${attribute} ${disabled?'disabled':''}><option value="memorization" ${type==='memorization'?'selected':''}>حفظ</option><option value="recitation" ${type==='recitation'?'selected':''}>تحسين التلاوة</option></select></label>`;
  }
  function bindNominationType(form) {
    const type = form.elements.namedItem('nomination_type');
    if (!type) return;
    const parts = form.querySelector('fieldset');
    const sync = () => {
      parts.hidden = type.value === 'recitation';
      parts.disabled = parts.hidden;
    };
    type.addEventListener('change',sync);
    sync();
  }
  const canEditSavedWeek = () => !readOnly && !admin && teacherId===account.username && selectedTerm()?.active && weekOpen(week) && week<=today() && review()?.status==='submitted';
  const readonly = () => readOnly || admin || teacherId!==account.username || !selectedTerm()?.active || !weekOpen(week) || review()?.status==='submitted' && !weeklyEditing;
  const weekStudents = () => context.students.filter(student => (review()?.status !== 'submitted' && student.active) || context.evaluations.some(row => row.review_id === review()?.id && row.student_id === student.id));
  const completeCount = () => [...scores.values()].filter(row => validateScores(row, true)).length;
  const adminProgress = () => summarizeTeacherProgress(teachers, overview?.reviews || [], champions, khairkomData.rows, week, weekNumber(selectedTerm(), termWeeks(selectedTerm()).indexOf(week)));
  const toolbar = '<section class="dashboard-toolbar" aria-label="مرشحات لوحة التحكم">' +
    '<label data-filter="term">الفصل الدراسي<select id="term-select"></select></label>' +
    (manager ? '<label data-filter="teacher">الحلقة<select id="teacher-select"></select></label>' : '<div class="class-tag">حلقتي <strong>' + esc(account.class_name) + '</strong></div>') +
    '<label data-filter="week">الأسبوع<select id="week-select"></select></label>' +
    '<button class="light-button" id="refresh-dashboard">تحديث البيانات</button></section>';

  root.innerHTML = `<div class="dashboard-shell">
    <header class="dashboard-topbar"><a class="brand" href="#">${brandLockup()}</a><div class="dashboard-user"><span>${esc(account.role === 'admin' ? 'حساب الإدارة' : account.full_name)}</span>${ownRing ? `<button class="solid-button account-switch" id="open-own-ring" type="button" title="فتح حلقة ${esc(account.own_teacher.full_name)}">👨‍🏫 حلقتي</button>` : ''}${adminReturn ? '<button class="solid-button account-switch" id="return-admin" type="button">🛠 لوحة الإدارة</button>' : ''}<button class="light-button" id="dashboard-logout">تسجيل الخروج</button></div></header>
    ${acting ? `<div class="acting-banner" role="status"><span>⚑ أنت داخل لوحة الأستاذ <strong>${esc(account.full_name)}</strong> بصلاحية الإدارة · كل ما تحفظه يُحفظ في حلقته</span><button type="button" class="solid-button" id="exit-acting">العودة للوحة الإدارة</button></div>` : ''}
    ${readOnly ? '<div class="preview-banner">حساب للاطلاع فقط</div>' : preview ? '<div class="preview-banner">معاينة تصميم محلية - جميع الأسماء والدرجات هنا تجريبية</div>' : ''}
    <main class="dashboard-main"><section class="welcome-banner"><div><p class="eyebrow">${admin ? 'إشراف واضح.. ودعم لكل حلقة' : 'خطوة صغيرة.. وأثر كبير'}</p><h1>${admin ? 'لوحة إدارة يسرناه' : `أهلًا بك، ${esc(account.full_name)}`}</h1><p>${admin ? 'تابع التقييمات المعتمدة وفرسان الأسبوع والتكريم الفصلي.' : `حلقة ${esc(account.ring_name || "")} <bdi dir="ltr">${esc(account.class_name)}</bdi> · قيّم اجتهاد كل طالب وتقدمه مقارنة بنفسه.`}</p></div><div class="welcome-symbol" aria-hidden="true">✦</div></section>
    ${admin ? '' : toolbar + '<div id="teacher-save-indicator" class="teacher-save-indicator" role="status"></div><section id="teacher-home" hidden aria-label="ملخص عمل الحلقة"></section>'}
    ${admin ? `<div class="admin-workspace"><aside class="admin-sidebar"><div class="admin-sidebar-title"><span>✦</span><div><strong>مركز الإدارة</strong><small>متابعة الحلقات والتقارير</small></div></div><nav aria-label="أقسام الإدارة"><button data-view="reports"><span>▦</span> نظرة عامة</button><button data-view="evaluation"><span>✓</span> تقييم الحلقة</button><button data-view="champions"><span>★</span> فرسان الأسبوع</button><button data-view="khairkom"><span>◆</span> ترشيحات خيركم</button><div class="admin-nav-group" data-nav-group="reports"><button type="button" class="admin-nav-parent" aria-expanded="false" aria-controls="admin-reports-menu"><span aria-hidden="true">▤</span> تقارير الحفظ والمراجعة <i class="admin-nav-caret" aria-hidden="true">▾</i></button><div class="admin-nav-sub" id="admin-reports-menu" inert><div><button data-view="monthlyProgress"><span aria-hidden="true">◔</span> متابعة الإنجاز</button><button data-view="monthly"><span aria-hidden="true">▤</span> تقارير الحلقات</button><button data-view="monthlyComparison"><span aria-hidden="true">⇄</span> المقارنة بين الفترتين</button></div></div></div><button data-view="levels"><span aria-hidden="true">◎</span> مستوى الطلاب</button><button data-view="honors"><span>✦</span> التكريم الفصلي</button><button data-view="rosterRequests"><span>◷</span> طلبات الطلاب <b data-roster-request-count>0</b></button><button data-view="setup"><span>♧</span> قوائم الطلاب</button>${account.act_as_teacher === true ? '<button data-view="teacherAccounts"><span aria-hidden="true">⚑</span> حسابات المعلمين</button>' : ''}${account.support_inbox === true ? '<button data-view="supportInbox"><span aria-hidden="true">✉</span> طلبات أولياء الأمور <b data-support-count hidden>0</b></button><button data-view="platformIssues"><span aria-hidden="true">⚠</span> مشاكل المنصة <b data-issues-count hidden>0</b></button>' : ''}${account.student_control === true ? '<button data-view="studentControl"><span aria-hidden="true">⚙</span> التحكم في الطلاب والحلقات</button>' : ''}</nav><div class="admin-sidebar-note">في النظرة العامة اختر الأسبوع فقط؛ ولعرض طلاب حلقة افتح «تقييم الحلقة» ثم اختر المعلم.</div></aside><div class="admin-workspace-content">${toolbar}` : `<nav class="dashboard-actions" aria-label="أقسام لوحة التحكم"><button class="action-card home-card" data-view="home"><span class="action-symbol">⌂</span><span><strong>الرئيسية</strong><small>إنجازك وما تبقّى عليك</small></span><span class="action-arrow">←</span></button><button class="action-card blue-card" data-view="evaluation"><span class="action-symbol">✓</span><span><strong>التقييم الأسبوعي</strong><small>نقاط واضحة من ١٢</small></span><span class="action-arrow">←</span></button> ${weeklyNarrativeOwner ? '<button class="action-card blue-card" data-view="nimrWeekly"><span class="action-symbol" aria-hidden="true">▤</span><span><strong>التقرير الأسبوعي</strong><small>اكتب التقرير وأرسله للإدارة</small></span><span class="action-arrow" aria-hidden="true">←</span></button>' : ''}<button class="action-card gold-card" data-view="knight"><span class="action-symbol">★</span><span><strong>فارس الأسبوع</strong><small>احتفِ بالاجتهاد والتحسن</small></span><span class="action-arrow">←</span></button><button class="action-card purple-card" data-view="honors"><span class="action-symbol">✦</span><span><strong>التكريم الفصلي</strong><small>ثمرة رحلة الفصل الدراسي</small></span><span class="action-arrow">←</span></button><button class="action-card teal-card" data-view="monthly"><span class="action-symbol">▤</span><span><strong>التقرير الشهري</strong><small>مقدار الحفظ والمراجعة</small></span><span class="action-arrow">←</span></button><button class="action-card levels-action-card" data-view="levels"><span class="action-symbol" aria-hidden="true">◎</span><span><strong>مستوى الطالب</strong><small>ممتاز · متوسط · متعثر</small></span><span class="action-arrow" aria-hidden="true">←</span></button><button class="action-card khairkom-card" data-view="khairkom"><span class="action-symbol">◆</span><span><strong>ترشيحات جمعية خيركم</strong><small>رشّح طلاب حلقتك</small></span><span class="action-arrow">←</span></button>${!manager ? '<button class="action-card roster-card" data-view="setup"><span class="action-symbol">♧</span><span><strong>طلاب حلقتي</strong><small>طلبات إضافة وحذف · تعديل الاسم</small></span><span class="action-arrow">←</span></button>' : ''}<button class="action-card support-card" data-view="support"><span class="action-symbol" aria-hidden="true">✉</span><span><strong>الدعم الفني</strong><small>أبلغ عن مشكلة · ردود الدعم <b data-issues-count hidden>0</b></small></span><span class="action-arrow" aria-hidden="true">←</span></button>${accountPage ? '<button class="action-card account-card" data-view="account"><span class="action-symbol" aria-hidden="true">☺</span><span><strong>حسابي</strong><small>بياناتك · اسم المستخدم · كلمة المرور</small></span><span class="action-arrow" aria-hidden="true">←</span></button>' : ''}</nav>${manager ? '<div class="admin-tabs"><span>مشرف الطلاب · تقييمات الحلقات الأخرى تخص معلميها</span><button class="gold-button" data-view="champions">★ فرسان الأسبوع</button><button class="light-button" data-view="setup">إدارة قوائم الطلاب</button></div>' : ''}`}
    ${!admin && monthlyReader ? '<div class="admin-tabs"><button class="solid-button" data-view="monthlyReport">▤ استعراض التقارير الشهرية لجميع الحلقات</button><button class="light-button" data-view="monthlyProgress">◔ إنجاز التقارير الشهرية</button></div>' : ''}${!admin && nominationViewer ? '<div class="admin-tabs"><button class="solid-button" data-view="khairkomReport">◆ استعراض ترشيحات جميع المعلمين</button></div>' : ''}${!admin?'<div class="teacher-workspace-return" hidden><button class="solid-button" type="button" data-view="home">⌂ العودة للصفحة الرئيسية</button></div>':''}<div id="week-workflow" class="week-workflow" aria-live="polite"></div><div id="dashboard-message" class="dashboard-message" role="status" hidden></div><section id="dashboard-content" aria-live="polite"></section>
    ${admin ? '</div></div>' : ''}</main><footer class="dashboard-footer">${platformName} · ${schoolName}</footer>
    <dialog id="dashboard-confirm" class="confirm-dialog"><h2></h2><p></p><div><button class="light-button" data-answer="cancel">العودة</button><button class="solid-button" data-answer="confirm">تأكيد</button></div></dialog></div><section id="report-preview" class="report-preview" hidden aria-label="معاينة التقرير"><div class="report-preview-toolbar"><strong>معاينة التقرير</strong><span>اختر «حفظ PDF» من نافذة الطباعة للحصول على الملف.</span><div><a id="report-download-ready" class="achievement-download" hidden>تحميل تقرير الإنجاز PDF</a><button type="button" id="report-print">تحميل PDF</button><button type="button" id="report-paper" hidden>طباعة</button><button type="button" id="report-close">إغلاق المعاينة</button></div></div><div id="report-preview-body"></div></section>`;

  const stopArabicDigits = arabicDigits(root);
  const stopFoldMemory = admin ? bindFoldMemory(root) : () => {};
  if (admin) {
    const nav = root.querySelector('.admin-sidebar nav');
    if (nav && !nav.querySelector('[data-view="nimrWeekly"]')) {
      const button = document.createElement('button');
      button.dataset.view = 'nimrWeekly';
      button.innerHTML = '<span aria-hidden="true">▤</span> التقرير الأسبوعي لمحمد النمر <b data-nimr-waiting hidden></b>';
      nav.append(button);
    }
    // Grouped reports menu: the group opens on click, stays open on its own pages, and remembers its state.
    nav?.querySelectorAll('.admin-nav-group').forEach(group => {
      const parent = group.querySelector('.admin-nav-parent');
      const key = `yassarnahu.adminNav.${group.dataset.navGroup}`;
      parent.addEventListener('click', () => {
        const open = !group.classList.contains('open');
        setNavGroupOpen(group, open);
        try { localStorage.setItem(key, open ? '1' : '0'); } catch {}
      });
      let saved = null; try { saved = localStorage.getItem(key); } catch {}
      if (saved === '1') setNavGroupOpen(group, true);
    });
  }
  function setNavGroupOpen(group, open) {
    group.classList.toggle('open', open);
    group.querySelector('.admin-nav-parent')?.setAttribute('aria-expanded', String(open));
    group.querySelector('.admin-nav-sub')?.toggleAttribute('inert', !open);
  }
  if (onChangePassword && !acting) mountMyAccount(root, account, onChangePassword, admin ? {} : { ...accountTools, openPage: () => {} });
  const teacherAppearance = admin || acting ? null : mountTeacherAppearance(root,repo);
  const content = root.querySelector('#dashboard-content');
  const dashboardIdentity = mountDashboardIdentity(root);
  const termSelect = root.querySelector('#term-select');
  const weekSelect = root.querySelector('#week-select');
  const teacherSelect = root.querySelector('#teacher-select');
  const dialog = root.querySelector('#dashboard-confirm');
  const reportPreview = root.querySelector('#report-preview');
  const monthlyComparison = admin ? createMonthlyComparison({ repo, openPdf: showReportMarkup, openMonthlyReport: openComparedMonthlyReport, canMessage: username => !!whatsappNumber(teacherPhones.get(username)), messageTeacher: (username, months) => openWhatsappMessage(username, months), classChangeNotice: comparisonClassNotice }) : null;
  const studentLevels = createStudentLevels({ repo, admin, readOnly, confirm, notify, run: action, openReport: markup => showReportMarkup(markup, 'levels') });
  const teacherAccounts = admin && account.act_as_teacher === true && onActAsTeacher ? createTeacherAccounts({ repo, confirm, notify, run: action,
    openTeacher: async row => { if (!await mayLeave()) return; await repo.logTeacherOpen(row.username); teardown(); await onActAsTeacher(row); } }) : null;
  // Parents' support requests (parent-support-requests.sql): the platform owner's account only.
  const supportInbox = admin && account.support_inbox === true ? createSupportInbox({ repo, confirm, notify, run: action,
    onCountChange: count => root.querySelectorAll('[data-support-count]').forEach(node => { node.textContent = new Intl.NumberFormat('ar-EG').format(count); node.hidden = !count; }) }) : null;
  if (supportInbox) repo.supportOpenCount().then(count => root.querySelectorAll('[data-support-count]').forEach(node => { node.textContent = new Intl.NumberFormat('ar-EG').format(count); node.hidden = !count; })).catch(() => {});
  // Round 4 of Khairkom and «مشاكل المنصة» (khairkom-fourth-round.sql).
  const roundFour = createRoundFour({ repo, notify, run: action, confirm });
  const setIssueCount = count => root.querySelectorAll('[data-issues-count]').forEach(node => { node.textContent = new Intl.NumberFormat('ar-EG').format(count); node.hidden = !count; });
  const issuesInbox = admin && account.support_inbox === true ? createIssuesInbox({ repo, notify, run: action, confirm, onCountChange: setIssueCount }) : null;
  const teacherSupport = !admin ? createTeacherSupport({ repo, notify, run: action, readOnly, onUnseenChange: setIssueCount }) : null;
  if (issuesInbox) issuesInbox.refreshCount();
  if (teacherSupport && !readOnly) teacherSupport.unseenCount(account.username).then(setIssueCount);
  // Full control over students and rings (student-control-center.sql): the platform owner's account only.
  let controlChanged = false;
  const studentControl = admin && account.student_control === true ? createStudentControl({ repo, notify, run: action, onChanged: () => { controlChanged = true; } }) : null;
  // Mohamed al-Nimr's weekly report: his editor, and the administration's review board (nimr-weekly-review.sql).
  const showNarrativePdf = ({pages,blob},filename)=>{
      clearAchievementDownload();
      root.querySelector('#report-preview-body').replaceChildren(pages);
      const link=root.querySelector('#report-download-ready');
      link.textContent='تحميل PDF';
      link.href=URL.createObjectURL(blob);
      link.download=filename;
      link.hidden=false;
      root.querySelector('#report-print').hidden=true;
      root.querySelector('.report-preview-toolbar>span').textContent='التقرير الأسبوعي';
      reportPreview.hidden=false;
      reportPreview.scrollTop=0;
      document.body.classList.add('report-is-open');
      fitSheets();
      root.querySelector('#report-close').focus();
  };
  const nimrAuthor = () => teachers.find(row=>row.username==='quran17')?.full_name || 'محمد نمر فوزي';
  const weeklyNarrative = weeklyNarrativeOwner ? createNimrWeeklyEditor({
    repo, author:()=>account.full_name, confirm, showPdf:showNarrativePdf, onRepliesChange:()=>refreshNimrBadges(),
    confirmReload:()=>confirm('جلب المسودة المحفوظة','سيظهر آخر نص محفوظ لهذا الأسبوع.'),
  }) : null;
  const nimrBoard = admin ? createNimrWeeklyBoard({
    repo, readOnly, author:nimrAuthor, confirm, showPdf:showNarrativePdf, onWaitingChange:()=>refreshNimrBadges(),
  }) : null;
  async function refreshNimrBadges() {
    try {
      if (admin) {
        const waiting = await repo.nimrWeeklyWaiting();
        root.querySelectorAll('[data-nimr-waiting]').forEach(node => { node.textContent = new Intl.NumberFormat('ar-EG').format(waiting); node.hidden = !waiting; });
      } else if (weeklyNarrativeOwner) {
        const replies = await repo.nimrWeeklyNewReplies();
        root.querySelectorAll('.action-card[data-view="nimrWeekly"]').forEach(card => {
          card.classList.toggle('nw-has-reply', replies > 0);
          card.querySelector('small').textContent = replies ? 'رد جديد من الإدارة' : 'اكتب التقرير وأرسله للإدارة';
        });
      }
    } catch { /* badges are a convenience */ }
  }
  void refreshNimrBadges();
  function updateToolbarVisibility() {
    if (!admin) {
      root.querySelector('[data-filter="week"]').hidden=!['home','evaluation','knight','champions'].includes(view);
      if (manager) root.querySelector('[data-filter="teacher"]').hidden=['monthlyReport','monthlyProgress','khairkomReport','champions','nimrWeekly','account'].includes(view);
      return;
    }
    const showTeacher = ['evaluation', 'monthly', 'honors', 'setup'].includes(view);
    const showWeek = ['reports', 'evaluation', 'champions'].includes(view);
    root.querySelector('[data-filter="term"]').hidden = ['reports','rosterRequests','teacherAccounts','supportInbox','platformIssues','studentControl'].includes(view);
    root.querySelector('[data-filter="teacher"]').hidden = !showTeacher;
    root.querySelector('[data-filter="week"]').hidden = !showWeek;
    root.querySelector('.dashboard-toolbar').setAttribute('aria-label', view === 'reports' ? 'اختيار أسبوع المتابعة العامة' : 'مرشحات ' + (view === 'evaluation' ? 'تقييم الحلقة' : 'لوحة الإدارة'));
    root.querySelector('.dashboard-toolbar').dataset.overview = String(view === 'reports');
  }
  function renderWeekWorkflow() {
    const panel = root.querySelector('#week-workflow');
    if (view === 'khairkom' && nominationPeriod !== 1) { panel.hidden = true; return; }
    if (!termId || !week) { panel.hidden = true; return; }
    const selectedOpen = weekOpen(week), relevantOpen = view === 'khairkom' ? khairkomOpen() : selectedOpen;
    panel.hidden = admin ? !['reports','evaluation','champions'].includes(view) : (relevantOpen || !['evaluation','knight','khairkom'].includes(view));
    if (admin) {
      panel.innerHTML = `<div><span class="week-workflow-icon">${selectedOpen?'◉':'⊘'}</span><div><strong>عمل المعلمين · الأسبوع ${weekNumber(selectedTerm(), termWeeks(selectedTerm()).indexOf(week))}</strong><small>${selectedOpen?'مفتوح لجميع المعلمين: التقييم وفارس الأسبوع. ترشيحات خيركم تكليف الأسبوع الرابع فقط.':'مغلق لجميع المعلمين: لا يمكن حفظ تقييمات أو فارس الأسبوع. وتُغلق ترشيحات خيركم إذا كان هذا هو الأسبوع الجاري.'}</small></div></div><button class="week-toggle ${selectedOpen?'':'closed'}" type="button" id="toggle-week-workflow" role="switch" aria-checked="${selectedOpen}" aria-label="${selectedOpen?'إغلاق':'فتح'} عمل جميع المعلمين في هذا الأسبوع"><span class="week-toggle-track"><i></i></span><b>${selectedOpen?'مفتوح':'مغلق'}</b></button>`;
    } else if (!relevantOpen) {
      panel.innerHTML = `<div><span class="week-workflow-icon">⊘</span><div><strong>${view==='khairkom'?'ترشيحات خيركم متوقفة هذا الأسبوع':'هذا الأسبوع مغلق من الإدارة'}</strong><small>يمكنك قراءة البيانات المحفوظة، لكن الحفظ متوقف حتى تعيد الإدارة فتح الأسبوع.</small></div></div>`;
    }
  }
  function openReport(kind, oneTeacher = false, freshProgress = null) {
    if (kind === 'champions' ? !manager : kind === 'khairkom' ? !nominationViewer : kind === 'monthly' ? !monthlyReader : !admin) return;
    const common = { term: selectedTerm(), week, weekNumber: weekNumber(selectedTerm(), termWeeks(selectedTerm()).indexOf(week)), weekEnd: weekEnd(week) };
    let markup;
    if (kind === 'weekly') markup = buildWeeklyReport({ ...common, teachers, overview, classChanges, teacherUsername: oneTeacher ? teacherId : undefined });
    if (kind === 'khairkom') markup = buildKhairkomReport({ term: selectedTerm(), teachers:reportData().teachers, data:{...reportData(), rows:filteredNominations()}, period:nominationPeriod, filterLabel:nominationRoundLabel()+' · '+nominationFilterLabel(nominationFilters,reportData().teachers,nominationPeriod) });
    if (kind === 'champions') markup = buildChampionsReport({ ...common, champions });
    if (kind === 'monthly') markup = buildMonthlyReport({term:selectedTerm(),label:monthLabel(month),teachers,data:monthlyOverviewData(),teacherUsername:oneTeacher?teacherId:undefined});
    if (kind === 'progress') markup = buildTeacherProgressReport({ ...common, progress: freshProgress || adminProgress() });
    if (markup) showReportMarkup(markup, kind);
  }
  // The reports are laid out as A4 sheets and downloaded as a file. The comparison keeps its charts and
  // goes through the browser's own «save as PDF».
  let sheets = null;
  function showPreview(node, note) {
    root.querySelector('#report-preview-body').replaceChildren(node);
    root.querySelector('.report-preview-toolbar>span').textContent = note;
    reportPreview.hidden = false;
    document.body.classList.add('report-is-open');
    reportPreview.scrollTop = 0;
    fitSheets();
    root.querySelector('#report-close').focus();
  }
  function fitSheets() {
    const pages = reportPreview.hidden ? null : root.querySelector('#report-preview-body .rs-pages');
    if (pages) pages.style.zoom = Math.min(1, (reportPreview.clientWidth - 20) / 1000);
  }
  addEventListener('resize', fitSheets);
  async function showReportMarkup(markup) {
    clearAchievementDownload();
    sheets = null;
    const print = root.querySelector('#report-print'), paper = root.querySelector('#report-paper');
    const holder = document.createElement('div');
    paper.hidden = true; print.disabled = false;
    if (!markup.includes('<article class="rs ')) {
      holder.innerHTML = markup; print.textContent = 'حفظ PDF / طباعة';
      showPreview(holder, 'اختر «حفظ PDF» من نافذة الطباعة للحصول على الملف.');
      return;
    }
    holder.textContent = 'جارٍ ترتيب صفحات التقرير…'; holder.setAttribute('role', 'status');
    print.textContent = 'تحميل PDF'; print.disabled = true;
    showPreview(holder, '');
    try {
      const pages = await layoutReport(markup);
      if (!holder.isConnected) return; // closed, or another report was opened meanwhile
      sheets = pages; print.disabled = false; paper.hidden = false;
      showPreview(pages, pages.children.length === 1 ? 'صفحة واحدة' : `عدد الصفحات: ${pages.children.length}`);
    } catch (error) { if (holder.isConnected) { closeReport(); notify(errorText(error), true); } }
  }
  function clearAchievementDownload() {
    const link = root.querySelector('#report-download-ready');
    if (link.hasAttribute('href')) URL.revokeObjectURL(link.href);
    link.removeAttribute('href'); link.hidden = true;
    root.querySelector('#report-print').hidden = false;
    root.querySelector('#report-paper').hidden = true;
  }
  function closeReport() {
    clearAchievementDownload();
    sheets = null;
    reportPreview.hidden = true;
    root.querySelector('#report-preview-body').replaceChildren();
    document.body.classList.remove('report-is-open');
  }
  function notify(text, error = false) {
    const element = root.querySelector('#dashboard-message');
    clearTimeout(messageTimer);
    element.textContent = text; element.hidden = false; element.classList.toggle('is-error', error);
    if (!error) messageTimer = setTimeout(() => { element.hidden = true; }, 7000);
  }
  function confirm(title, text, yesLabel = 'تأكيد') {
    dialog.querySelector('[data-answer="confirm"]').textContent=yesLabel;
    dialog.querySelector('h2').textContent = title; dialog.querySelector('p').textContent = text;
    return new Promise(resolve => {
      const finish = answer => { dialog.close(); dialog.removeEventListener('click', click); dialog.removeEventListener('cancel', cancel); resolve(answer); };
      const click = event => { const answer = event.target.closest('[data-answer]'); if (answer) finish(answer.dataset.answer === 'confirm'); };
      const cancel = event => { event.preventDefault(); finish(false); };
      dialog.addEventListener('click', click); dialog.addEventListener('cancel', cancel); dialog.showModal();
    });
  }
  async function mayLeave() { return (!dirty && !honorDirty && !knightDirty && !monthlyDirty && !nominationDirty && !rosterDirty && !roundFour.hasUnsaved()) || await confirm('تغييرات لم تُحفظ', 'هل تريد الانتقال وترك التغييرات غير المحفوظة؟'); }
  function updateSelectors() {
    termSelect.innerHTML = terms.length ? terms.map(term => `<option value="${esc(term.id)}">${esc(term.name)}${term.active ? '' : ' (مؤرشف)'}</option>`).join('') : '<option value="">لم تُحدد الفصول الدراسية بعد</option>';
    termSelect.value = termId;
    if (teacherSelect) { teacherSelect.innerHTML = teachers.map(row => `<option value="${esc(row.username)}">${esc(row.ring_name ? row.ring_name + " (" + row.class_name + ")" : row.class_name)} · ${esc(row.full_name)}</option>`).join(''); teacherSelect.value = teacherId; }
    const weeks = selectedTerm() ? termWeeks(selectedTerm()) : [];
    weekSelect.innerHTML = weeks.length ? weeks.map((day, i) => `<option value="${day}">الأسبوع ${weekNumber(selectedTerm(), i)} · ${dateLabel(day)} – ${dateLabel(weekEnd(day))}${day > today() ? ' (قادم)' : ''}</option>`).join('') : '<option value="">بانتظار تواريخ الفصل الدراسي</option>';
    const archived = [...new Set([...(overview?.reviews || []), ...context.reviews].filter(row=>row.term_id===termId && row.week_start<selectedTerm()?.starts_on).map(row=>row.week_start))].sort();
    if (archived.length) weekSelect.innerHTML += '<optgroup label="سجلات سابقة محفوظة">' + archived.map(day=>`<option value="${day}">سجل سابق · ${dateLabel(day)} – ${dateLabel(weekEnd(day))}</option>`).join('') + '</optgroup>';
    weekSelect.value = week; weekSelect.disabled = !weeks.length;
  }
  function loadScores() {
    weeklyEditing = false;
    scores = new Map(weekStudents().map(student => {
      const stored = context.evaluations.find(row => row.student_id === student.id && row.review_id === review()?.id);
      const row = stored ? Object.fromEntries(Object.keys(emptyScores(student.id)).map(key => [key, stored[key]])) : emptyScores(student.id);
      return [student.id, row];
    }));
    chosenKnight = review()?.knight_student_id || '';
    selectedHonors = new Set(context.honors.map(row => row.student_id)); dirty = false; honorDirty = false; knightDirty = false;
  }
  // quiet: what is on screen stays until the new data arrives, and is kept if the person started typing meanwhile.
  async function loadContext({ quiet = false } = {}) {
    const ticket = ++generation;
    const months = termMonths(selectedTerm());
    if (!months.includes(month)) month = months[0] || '';
    const scope = monthlyScope();
    if (!quiet) {
    if (!admin) root.querySelector('#teacher-home').hidden = true;
    content.innerHTML = '<div class="empty-state"><span class="loading-ring"></span><h2>جارٍ تحميل بيانات الحلقة</h2></div>';
    }
    try {
      // Everything at once: one waiting time instead of a dozen in a row. Only the nominations wait, for their open rounds.
      const nominationsReady = readRoundAccess().then(rounds => {
        if (ticket === generation) { roundAccess = rounds; if (!nominationRounds().includes(nominationPeriod)) nominationPeriod = nominationRounds().at(-1); }
        const period = contextNominationPeriod();
        return Promise.all([nominationViewer && termId ? repo.khairkomReport(termId,period) : null, termId ? repo.khairkom(termId,period) : { sets: [], rows: [], students: [] }]);
      });
      const [access, requests, data, report, monthly, monthsAccess, changes, phones, monthsOverview, gallery, [combined, nominations]] = await Promise.all([
        termId ? repo.weekStates(termId) : [], repo.rosterRequests(),
        teacherId ? repo.context(teacherId, termId) : { students: [], reviews: [], evaluations: [], honors: [] },
        admin && termId ? repo.overview(termId) : null,
        teacherId && termId && month ? repo.monthly(teacherId, termId, month) : { report: null, entries: [] },
        termId ? repo.monthStates(termId) : [],
        classChangesLoaded ? null : Promise.all([repo.classChanges?.().catch(() => []) || [], repo.rosterExceptions?.().catch(() => []) || []]),
        admin && !teacherPhones.size ? repo.teacherContacts().catch(() => []) : null,
        monthlyReader && ['monthly','monthlyReport','monthlyProgress'].includes(view) && monthlyOverviewMode() && termId && month ? repo.monthlyOverview(termId,month) : {reports:[],entries:[],students:[]},
        manager && termId ? repo.champions(termId, week) : [],
        nominationsReady,
      ]);
      if (ticket !== generation || scope !== monthlyScope() || dashboardClosed) return;
      if (quiet && (unsaved() || busy || root.querySelector('dialog[open]') || content.contains(document.activeElement) && document.activeElement.matches('input,textarea,select'))) return;
      if (changes) { [classChanges, rosterExceptions] = changes; classChangesLoaded = true; }
      if (phones) teacherPhones = new Map(phones.filter(row => row.phone).map(row => [row.username, row.phone]));
      loadedMonthlyScope = scope;
      rosterRequests=requests; rosterDirty=false; editingStudent=''; nominationReport = combined; context = data; overview = report; weekStates = access; monthlyData = monthly; monthStates=monthsAccess; monthlyOverview=monthsOverview; champions = gallery; khairkomData = nominations; loadNomineeDraft(nominations,contextNominationPeriod()); nominationDirty = false; loadScores(); loadMonthlyRows(); updateSelectors(); insightsRefreshedAt = Date.now(); render();
    } catch (error) { if (ticket !== generation || quiet) return; content.innerHTML = '<div class="empty-state"><h2>تعذر تحميل البيانات</h2><p>اضغط تحديث البيانات للمحاولة مرة أخرى.</p></div>'; notify(errorText(error), true); }
  }
  function empty(title, text, symbol = '✦') { return `<div class="empty-state"><span class="empty-symbol">${symbol}</span><h2>${esc(title)}</h2><p>${esc(text)}</p></div>`; }
  function renderTeacherHome() {
    if (admin) return;
    const panel = root.querySelector('#teacher-home');
    panel.hidden = view !== 'home' || teacherId !== account.username || !selectedTerm();
    if (panel.hidden) return;
    const weeks = teacherWeeks(selectedTerm(),context,khairkomData.rows,account.username,today());
    const state = weeks.find(row => row.start === week);
    if (!state) { panel.hidden = true; return; }
    const open = weekOpen(week) && selectedTerm().active && !state.future;
    const task = (done,title,detail,target) => done&&!state.complete ? '' : `<li class="${done?'done':'pending'}"><span class="task-check" aria-hidden="true">${done?'✓':'○'}</span><div><strong>${title}</strong><span>${esc(detail)}</span></div>${!done&&open?`<button class="light-button" data-view="${target}">${target==='evaluation'?'استكمال التقييم':target==='knight'?'اختيار الفارس':'فتح الترشيحات'} ←</button>`:''}</li>`;
    const status = state.complete ? '✓ أنجزت مهام الأسبوع' : state.future ? 'الأسبوع لم يبدأ بعد' : !open ? 'الأسبوع مغلق · بيانات محفوظة' : 'أكمل مهام أسبوعك';
    panel.innerHTML = `<div class="teacher-home-grid"><article class="teacher-week-card ${state.complete?'complete':''}"><div class="teacher-week-heading"><div><p>متابعة حلقتك</p><h2>${state.label}</h2><span>${dateLabel(week)} – ${dateLabel(weekEnd(week))}</span></div><span class="teacher-week-emblem" aria-hidden="true">${state.complete?'✓':'✦'}</span></div><strong class="teacher-week-status">${status}</strong><div class="teacher-week-meter"><b>${state.percent}<small>٪</small></b><span>المهام المحفوظة: ${state.done} / ${state.taskCount}</span></div><div class="teacher-completion-track" role="progressbar" aria-label="إنجاز مهام الأسبوع المحفوظة" aria-valuenow="${state.percent}" aria-valuemin="0" aria-valuemax="100"><i style="width:${state.percent}%"></i></div><div class="teacher-week-badges"><span>${state.evaluation?'✓ التقييم محفوظ':'○ التقييم لم يُعتمد'}</span><span>${state.champion?'★ الفارس محفوظ':'○ الفارس لم يُختر'}</span></div><p class="teacher-persisted-note">الحالة مبنية على البيانات المحفوظة، وتبقى اختياراتك اليدوية للفارس كما هي.</p></article><article class="teacher-task-card"><p class="teacher-section-eyebrow">خطوتك التالية</p><h2>${state.complete?'أحسنت.. اكتمل المطلوب':'المطلوب منك الآن'}</h2><ul>${task(state.evaluation,'التقييم الأسبوعي',state.evaluation?`تم حفظ تقييم ${nStudents(state.rated)}`:state.total?`${state.rated} من ${nStudents(state.total)} بتقييم محفوظ · ${state.remaining} متبقٍ${state.remaining===0?' · يلزم اعتماد التقييم':''}`:'بانتظار إضافة طلاب الحلقة','evaluation')}${task(state.champion,'فارس الأسبوع',state.champion?state.championName:'اختر طالبًا بنفسك، ثم احفظ الاختيار','knight')}${state.khairkomRequired?task(state.khairkom,'ترشيحات جمعية خيركم',state.khairkom?'تم حفظ مرشح واحد على الأقل':'تكليف الأسبوع الرابع فقط','khairkom'):''}</ul>${!open&&!state.complete?'<p class="teacher-task-note">يمكنك استعراض المحفوظ. الإدخال متاح عندما يكون الأسبوع مفتوحًا وقد بدأ.</p>':''}</article></div>${state.champion?`<article class="teacher-home-champion"><span class="teacher-champion-star" aria-hidden="true">★</span><div><span>فارس ${state.label} · اختيارك المحفوظ</span><h3>${esc(state.championName)}</h3><p>${esc(teacher().ring_name || teacher().class_name)}${state.championNote?' · '+esc(state.championNote):''}</p></div><button class="gold-button" data-view="knight">${open?'تغيير الفارس':'عرض الفارس'} ←</button></article>`:''}<details class="teacher-week-history"><summary><span>سجل أسابيعك</span><small>الأسابيع المكتملة: ${weeks.filter(row=>row.complete).length} · اضغط للاستعراض</small></summary><div class="teacher-history-grid">${weeks.map(row=>`<button type="button" data-teacher-week="${row.start}" class="teacher-history-card ${row.complete?'complete':row.future?'upcoming':'pending'}" aria-current="${row.start===week?'date':'false'}"><strong>${row.label}</strong><span>${dateLabel(row.start)} – ${dateLabel(weekEnd(row.start))}</span><b>${row.complete?'✓ مكتمل':row.future?'◷ قادم':'○ غير مكتمل'}</b><small>${row.evaluation?'✓':'○'} التقييم · ${row.champion?'★':'○'} الفارس${row.khairkomRequired?' · '+(row.khairkom?'✓':'○')+' خيركم':''}</small></button>`).join('')}</div></details>`;
  }
  function updateTeacherSaveState() {
    if (admin) return;
    const node = root.querySelector('#teacher-save-indicator');
    if (!node) return;
    const pending = dirty || honorDirty || knightDirty || monthlyDirty || nominationDirty || rosterDirty;
    const state = busy?'saving':pending?'pending':'saved';
    node.dataset.state = state;
    node.textContent = busy?'◷ جارٍ تنفيذ طلبك…':pending?'● لديك تعديلات لم تُحفظ بعد':'✓ المعروض في ملخص الإنجاز هو المحفوظ فقط';
  }
  // Where the viewer was (section, teacher, term, week, month), kept for a reload of this tab only.
  const placeKey = `yassarnah.place.${account.role}${acting ? '.acting' : ''}.${account.username || account.email || 'viewer'}`;
  function readPlace() { try { return JSON.parse(sessionStorage.getItem(placeKey) || 'null') || {}; } catch { return {}; } }
  function savePlace() { try { sessionStorage.setItem(placeKey, JSON.stringify({ view, teacherId, termId, week, month })); } catch { /* storage off: a reload starts at the home page */ } }
  // The browser's back button (page-history.mjs): off inside the new look's frame, which has its own.
  const who = `${account.role}${acting ? '.acting' : ''}.${account.username || 'admin'}`;
  const pages = browserPages ? createPageHistory({
    place: () => ({ who, view, ...(admin && view === 'evaluation' ? { teacher: teacherId } : {}) }),
    home: () => ({ who, view: admin ? 'reports' : 'home' }),
    visit: visitPage, onEdge: () => notify('اضغط رجوع مرة أخرى للخروج من المنصة.'),
  }) : null;
  async function visitPage(target) {
    if (dashboardClosed || busy) return false;
    if (target.who !== who) {
      const leave = target.who.startsWith('admin.') && (acting ? onExitActing : onReturnToAdmin); if (!leave) return 'skip';
      if (unsaved() && !await confirm('تغييرات لم تُحفظ', 'هل تريد العودة للوحة الإدارة وترك التغييرات غير المحفوظة؟')) return false;
      if (acting) teardown();
      await leave(); return true;
    }
    if (!root.querySelector(`[data-view="${CSS.escape(target.view)}"]`)) return 'skip';
    if (target.view !== view || target.teacher) { if (await openView(target.view) === false) return false; }
    if (target.teacher && target.teacher !== teacherId) { teacherId = target.teacher; updateSelectors(); await loadContext(); }
    return true;
  }
  // Khairkom's own data only, not the whole dashboard again. The other pages show the first round.
  async function loadNominations(thenMonthly) {
    const ticket = ++generation, load = period => Promise.all([nominationViewer && termId ? repo.khairkomReport(termId,period) : null, termId ? repo.khairkom(termId,period) : { sets: [], rows: [], students: [] }]);
    content.innerHTML = '<div class="empty-state"><span class="loading-ring"></span><h2>جارٍ التحميل</h2></div>';
    try {
      const period = contextNominationPeriod(); let [rounds, loaded] = await Promise.all([readRoundAccess(), load(period)]);
      if (ticket !== generation || dashboardClosed) return;
      roundAccess = rounds; if (!nominationRounds().includes(nominationPeriod)) nominationPeriod = nominationRounds().at(-1);
      if (contextNominationPeriod() !== period) { loaded = await load(contextNominationPeriod()); if (ticket !== generation || dashboardClosed) return; }
      [nominationReport, khairkomData] = loaded; loadNomineeDraft(khairkomData, contextNominationPeriod()); nominationDirty = false;
      if (thenMonthly) await refreshMonthlyRoster(); else render();
    } catch (error) { if (ticket !== generation) return; content.innerHTML = '<div class="empty-state"><h2>تعذر تحميل البيانات</h2><p>اضغط تحديث البيانات للمحاولة مرة أخرى.</p></div>'; notify(errorText(error), true); }
  }
  // Opens a section after its unsaved-work check; false: the person chose to stay.
  async function openView(nextView) {
    closeReport(); // an open report preview belongs to the section left behind
    if(rosterDirty){if(!await mayLeave())return false;rosterDirty=false;editingStudent='';}
    if (view === 'khairkom' && nominationDirty) { if (!await mayLeave()) return false; loadNomineeDraft(khairkomData,nominationPeriod); nominationDirty=false; }
    if (view === 'khairkom' && roundFour.hasUnsaved()) { if (!await confirm('تغييرات لم تُحفظ', 'هل تريد الانتقال وترك ترشيحات الترشيح الرابع غير المحفوظة؟')) return false; roundFour.discard(); }
    if (view === 'monthly' && monthlyDirty) { if (!await mayLeave()) return false; loadMonthlyRows(); }
    if (view === 'evaluation' && dirty) { if (!await mayLeave()) return false; loadScores(); }
    if ((view === 'honors' && honorDirty) || (view === 'knight' && knightDirty)) {
      if (!await mayLeave()) return false;
      selectedHonors = new Set(context.honors.map(row => row.student_id)); honorDirty = false;
      chosenKnight = review()?.knight_student_id || ''; knightDirty = false;
    }
    if (view === 'levels' && studentLevels.hasUnsaved()) { if (!await confirm('تغييرات لم تُحفظ', 'هل تريد الانتقال وترك تقديرات المستوى غير المحفوظة؟')) return false; studentLevels.discard(); }
    if (nextView === 'nimrWeekly' && !weeklyNarrative && !nimrBoard) return;
    if(view==='evaluation' && nextView!=='evaluation') weeklyEditing=false;
    if (view === 'studentControl' && controlChanged && nextView !== 'studentControl') { controlChanged = false; view = nextView; await action(loadContext, ''); return; }
    if (!admin && nextView === 'home' && teacherId !== account.username) { teacherId = account.username; view = nextView; updateSelectors(); await loadContext(); return; }
    if(!admin && ['monthlyReport','monthlyProgress'].includes(view) && !['monthlyReport','monthlyProgress','setup','champions','khairkomReport'].includes(nextView)){teacherId=account.username;view=nextView;updateSelectors();await loadContext();return;}
    if (['khairkom','khairkomReport'].includes(nextView)||['khairkom','khairkomReport'].includes(view)) {
      const leaving = !['khairkom','khairkomReport'].includes(nextView);
      view=nextView;await action(()=>loadNominations(leaving && ['monthly','monthlyReport','monthlyProgress'].includes(nextView)),'');
    } else if(['monthlyReport','monthlyProgress'].includes(nextView)&&monthlyReader){view=nextView;await action(refreshMonthlyRoster,'');}
    else if(nextView==='monthly'){view=nextView;await action(refreshMonthlyRoster,'');}
    else { view = nextView; render(); }
  }
  function render() { renderView(); injectClassChangeNotice(); }
  // Class changes (class-change.mjs): pages recorded before a ring changed class say whose students they show.
  // Called after every render of the pages concerned; it replaces its own earlier notice.
  function injectClassChangeNotice() {
    content.querySelectorAll('[data-cc-notice]').forEach(node => node.remove());
    const change = termId && classChangeFor(classChanges, teacherId);
    if (!change) return;
    const about = admin || teacherId !== account.username;
    const options = { change, teacherName: teacher()?.full_name || '', admin: about, canSwitch: admin };
    let html = '', anchor = content.querySelector(':scope > .section-heading');
    if (['evaluation', 'knight'].includes(view) && weekBeforeChange(change, week)) html = classChangeBanner({ ...options, period: 'week' });
    else if (['monthly', 'monthlyReport'].includes(view) && monthBeforeChange(change, month) && loadedMonthlyScope === monthlyScope()) html = classChangeBanner({ ...options, period: 'month' });
    else if (view === 'honors' || admin && view === 'evaluation' && termWeeks(selectedTerm()).some(day => weekBeforeChange(change, day))) {
      html = classChangeBanner({ ...options, period: 'trend', compact: true });
      if (admin && view === 'evaluation') anchor = content.querySelector('.wi-section')?.previousElementSibling || anchor;
    }
    if (!html) return;
    const holder = document.createElement('div');
    holder.innerHTML = html;
    const notice = holder.firstElementChild;
    notice.dataset.ccNotice = '';
    anchor ? anchor.after(notice) : content.prepend(notice);
  }
  function comparisonClassNotice(username, months, teacherNames) {
    if (!username) return classChangeSchoolNote(classChanges, teacherNames, months);
    const change = classChangeFor(classChanges, username);
    const before = monthsBeforeChange(change, months);
    if (!before.length) return '';
    const name = teacherNames.get(username)?.full_name || '';
    const period = before.length === months.length ? 'months' : 'trend';
    return { screen: classChangeBanner({ change, teacherName: name, admin: true, switchAttr: 'data-mc-switch-teacher', period }),
      print: classChangeBanner({ change, teacherName: name, admin: true, period, print: true }),
      classThen: period === 'months' ? change.class_before : '',
      historyMonths: months.map(month => monthBeforeChange(change, month)) };
  }
  function renderView() {
    savePlace(); queueMicrotask(() => pages?.track());
    if (!admin && account.roster_manager && teacherId !== account.username && !['champions','setup','khairkomReport','nimrWeekly','account',...(monthlyReader?['monthlyReport','monthlyProgress']:[])].includes(view)) view = 'setup';
    teacherAppearance?.setView(view);
    const returnBar=root.querySelector('.teacher-workspace-return');if(returnBar)returnBar.hidden=view==='home';
    root.querySelector('.dashboard-shell').dataset.workspace = view;
    updateToolbarVisibility();
    renderWeekWorkflow();
    updateRosterRequestBadges();
    renderTeacherHome(); updateTeacherSaveState();
    root.querySelectorAll('[data-view]').forEach(button => { button.classList.toggle('selected', button.dataset.view === view); button.setAttribute('aria-current', button.dataset.view === view ? 'page' : 'false'); });
    root.querySelectorAll('.admin-nav-group').forEach(group => { const here = !!group.querySelector('.admin-nav-sub .selected'); group.classList.toggle('has-selected', here); if (here) setNavGroupOpen(group, true); });
    if (view === 'setup') { renderSetup(); return; }
    if (view === 'rosterRequests' && admin) { renderRosterRequests(); return; }
    if (view === 'account' && accountPage) { renderMyAccountPage(content, account, onChangePassword, accountTools); return; }
    if (view === 'teacherAccounts' && teacherAccounts) { teacherAccounts.show(content, { teachers }); return; }
    if (view === 'supportInbox' && supportInbox) { supportInbox.show(content); return; }
    if (view === 'platformIssues' && issuesInbox) { issuesInbox.show(content); return; }
    if (view === 'support' && teacherSupport) { teacherSupport.show(content, { teacherId, termId, students: context.students.filter(s => s.active), acting }); return; }
    if (view === 'studentControl' && studentControl) { studentControl.show(content); return; }
    if (!termId) { content.innerHTML = empty('جاهزون لبدء الرحلة', 'ستظهر التقييمات بعد إضافة تواريخ الفصل الدراسي وقوائم الطلاب التي سترسلها الإدارة.'); return; }
    if (view === 'home') { content.replaceChildren(); return; }
    if (view === 'monthlyComparison' && monthlyComparison) { monthlyComparison.show(content, selectedTerm(), teachers); return; }
    if (view === 'nimrWeekly' && nimrBoard) { nimrBoard.show(content,selectedTerm()); return; }
    if (view === 'nimrWeekly' && weeklyNarrative) { weeklyNarrative.show(content,selectedTerm(),week); return; }
    if (view === 'levels') { studentLevels.show(content, { term: selectedTerm(), teacher: teacherId, teachers, context }); return; }
    if (view === 'champions') { renderChampions(); return; }
    if (view === 'khairkomReport' && nominationViewer) { renderKhairkom(); return; }
    if (view === 'khairkom') { renderKhairkom(); return; }
    if (view === 'monthlyProgress' && monthlyReader) { renderMonthlyProgress(); return; }
    if (view === 'monthly' || view === 'monthlyReport' && monthlyReader) { renderMonthly(); return; }
    if (admin && view === 'evaluation') { renderAdminStudents(); return; }
    if (admin && view === 'knight') { renderChampions(); return; }
    if (view === 'reports') { renderReports(); return; }
    if (!context.students.length) { content.innerHTML = empty('قائمة طلاب الحلقة قيد التجهيز', 'ستظهر أسماء طلاب هذه الحلقة فور إضافتها، لتقييمهم واختيار فارس الأسبوع والمكرَّمين.'); return; }
    if (view === 'evaluation') admin ? renderAdminStudents() : renderEvaluation();
    if (view === 'knight') renderKnight();
    if (view === 'honors') renderHonors();
  }
  function scoreCard(student) {
    const row = scores.get(student.id), total = scoreTotal(row);
    return `<article class="student-score-card" data-student="${esc(student.id)}"><header><span class="student-avatar" aria-hidden="true">${esc(student.full_name.trim().slice(0, 1))}</span><div><h3>${esc(student.full_name)}</h3><small>${student.source_class ? `الفصل الأصلي: <bdi dir="ltr">${esc(student.source_class)}</bdi>` : student.student_code && !/^(DOC17-|TRANSFER-)/.test(student.student_code) ? `رقم الطالب: ${esc(student.student_code)}` : student.active ? 'طالب الحلقة' : 'طالب مؤرشف · تقييم محفوظ'}</small></div><span class="total-badge">${total === null ? '—' : total}<small>/ ١٢</small></span></header><div class="score-groups">${SCORE_FIELDS.map(field => `<div class="score-group"><span id="label-${esc(student.id)}-${field.key}">${field.label}<small>${field.max} نقاط</small></span><div role="group" aria-labelledby="label-${esc(student.id)}-${field.key}">${Array.from({ length: field.max + 1 }, (_, n) => `<button type="button" class="point-chip" data-score="${field.key}" data-point="${n}" aria-pressed="${row[field.key] === n}" aria-label="${field.label}: ${n} نقاط" ${readonly() ? 'disabled' : ''}>${n}</button>`).join('')}</div></div>`).join('')}</div><div class="bonus-row"><label><input type="checkbox" data-bonus="bonus_memorization" ${row.bonus_memorization ? 'checked' : ''} ${readonly() ? 'disabled' : ''}>تميز الحفظ <b>+١</b></label><label><input type="checkbox" data-bonus="bonus_revision" ${row.bonus_revision ? 'checked' : ''} ${readonly() ? 'disabled' : ''}>تميز المراجعة <b>+١</b></label></div></article>`;
  }
  function renderEvaluation() { renderEvaluationPage(); injectClassChangeNotice(); }
  function renderEvaluationPage() {
    const students = weekStudents();
    content.innerHTML = `<div class="section-heading"><div><p class="section-kicker">التقييم الأسبوعي</p><h2>تقييم طلاب الحلقة</h2><p>ضع النقاط لجميع الطلاب، وأضف نقاط التميز إن أردت، ثم احفظ التقييم مرة واحدة. تظل جميع البطاقات ظاهرة للمراجعة والتعديل؛ الصفر تقييم صحيح.</p></div><span class="status-pill ${review()?.status === 'submitted' ? 'approved' : ''}">${weeklyEditing?'✎ تعديل تقييم محفوظ':review()?.status === 'submitted' ? '✓ أسبوع معتمد' : 'بانتظار الحفظ والاعتماد'}</span></div>
    <div class="evaluation-tools"><div id="rating-progress" class="progress-copy"></div><span class="help-pill">✓ الحفظ ٤ · المراجعة ٢ · التحسن ٢ · الالتزام ٢ · التميز ٢</span></div>
    <div class="students-grid" id="students-grid">${students.map(scoreCard).join('')}</div>
    <div class="save-bar"><span id="save-state"></span><div>${readonly() ? (canEditSavedWeek()?'<button class="solid-button" id="edit-saved-week">✎ تعديل التقييم</button>':'') + (weekOpen(week) ? '<button class="gold-button" data-view="knight">اختيار فارس الأسبوع ★</button>' : '') + (admin && review()?.status === 'submitted' ? '<button class="light-button" id="reopen-week">إعادة فتح التقييم</button>' : '') : '<button class="solid-button" id="submit-week" ' + (week > today() || !students.length ? 'disabled title="الحفظ متاح بعد بداية الأسبوع"' : '') + '>'+(weeklyEditing?'✓ حفظ تعديلات التقييم':'✓ حفظ تقييم جميع الطلاب')+'</button>'+(weeklyEditing?'<button class="light-button" id="cancel-week-edit">إلغاء التعديل</button>':'')}</div></div>`;
    updateProgress();
  }
  function updateProgress() {
    const count = completeCount(), all = scores.size;
    const element = root.querySelector('#rating-progress');
    if (element) element.innerHTML = `<strong>${count} <small>من ${nStudents(all)}</small></strong><span>اكتمل إدخال نقاطهم · متبقٍ ${all-count}</span><div class="progress-track"><i style="width:${all ? count / all * 100 : 0}%"></i></div>`;
    const status = root.querySelector('#save-state');
    if (status) status.textContent = !weekOpen(week) ? 'أغلقت الإدارة هذا الأسبوع؛ الحفظ متوقف.' : readonly() ? 'تم حفظ واعتماد تقييم الحلقة.' : weeklyEditing ? (dirty?'● التعديلات لم تُحفظ بعد؛ التقييم السابق يظل معتمدًا حتى نجاح الحفظ.':'عدّل النقاط ثم احفظ التعديلات. يظل التقييم السابق معتمدًا حتى نجاح الحفظ.') : dirty ? '● النقاط لم تُحفظ بعد؛ احفظ تقييم جميع الطلاب بعد الانتهاء.' : 'زر واحد لحفظ واعتماد نقاط جميع الطلاب.';
  }
  function renderKnight() {
    const current = review();
    const ranked = context.students.filter(student => student.active || student.id === current?.knight_student_id).map(student => ({student_id: student.id, full_name: student.full_name}));
    content.innerHTML = `<div class="section-heading"><div><p class="section-kicker gold-text">فارس الأسبوع</p><h2>نحتفي بالاجتهاد والتحسن</h2><p>اختر فارس الأسبوع بنفسك من طلاب الحلقة. لا يوجد اختيار تلقائي أو ترتيب بالنقاط.</p></div><span class="status-pill gold-status">${current?.knight_student_id ? '★ تم اختيار الفارس' : 'بانتظار اختيارك'}</span></div>
    <div class="knight-select-panel"><label for="knight-student">اختر فارس الأسبوع من طلاب حلقتك</label><select id="knight-student" ${!selectedTerm()?.active || !weekOpen(week) || week > today() ? 'disabled' : ''}><option value="">اختر الطالب…</option>${ranked.map(row=>`<option value="${esc(row.student_id)}" ${chosenKnight===row.student_id?'selected':''}>${esc(row.full_name)}</option>`).join('')}</select><p>اختيار يدوي من المعلم، ثم اضغط حفظ لتأكيد الاختيار.</p></div>
    ${current?.knight_student_id ? `<article class="saved-knight-card"><span class="saved-knight-medal">★</span><div><span>فارس الأسبوع ${weekNumber(selectedTerm(),termWeeks(selectedTerm()).indexOf(week))} · اختيار محفوظ</span><h3>${esc(ranked.find(row=>row.student_id===current.knight_student_id)?.full_name || 'فارس الحلقة')}</h3><p>${esc(teacher().ring_name || teacher().class_name)} · ${dateLabel(week)} – ${dateLabel(weekEnd(week))}</p>${current.knight_note?`<p class="saved-knight-note">${esc(current.knight_note)}</p>`:''}</div></article>` : ''}
    <div class="note-panel"><label for="knight-note">سبب اختيار فارس الأسبوع <small>(اختياري)</small></label><textarea id="knight-note" maxlength="500" placeholder="مثال: تحسن واضح في إتقان التسميع" ${!weekOpen(week)?'disabled':''}>${esc(current?.knight_note || '')}</textarea></div><div class="save-bar"><span>يحتفظ الطالب بميداليته تقديرًا لإنجازه.</span><div><button class="light-button" type="button" data-view="home">⌂ العودة للرئيسية</button><button class="gold-button" id="save-knight" ${!chosenKnight || !selectedTerm()?.active || !weekOpen(week) || week > today() ? 'disabled' : ''}>حفظ فارس الأسبوع ★</button></div></div>`;
  }
  // A month recorded before the ring's class change lists only its saved students: the students who
  // joined at the change have that month with their former teacher (class-change.mjs).
  const monthlyHistoryOnly = () => monthHistoryOnly(classChanges, teacherId, month);
  const monthlyRosterOptions = () => ({ historyOnly: monthlyHistoryOnly(), month: rosterMonth(rosterExceptions, teacherId, month) });
  const monthlyOverviewData = () => ({ ...monthlyOverview, classChanges, rosterExceptions, month, periodTwo: isPeriodTwo(selectedTerm(), month) });
  const monthlyStudents = () => context.students.filter(student => (student.active && !monthlyHistoryOnly() && joinedByMonthEnd(student, rosterMonth(rosterExceptions, teacherId, month))) || monthlyData.entries.some(row => row.student_id === student.id));
  const monthlyScope = () => JSON.stringify([teacherId, termId, month]);
  const monthOpen = () => monthStates.find(r=>r.month_start===month)?.is_open!==false;
  // Each report month is one period with its own open/close switch and its own parent-report switch.
  const parentVisible = () => monthStates.find(r=>r.month_start===month)?.parent_visible===true;
  const adminProgressSummary = () => summarizeMonthlyTeachers(teachers, monthlyOverviewData());
  const monthlyReadonly = () => readOnly || loadedMonthlyScope !== monthlyScope() || admin || ['monthlyReport','monthlyProgress'].includes(view) || !monthOpen() || !selectedTerm()?.active || teacherId !== account.username;
  function loadMonthlyRows() {
    monthlyRows = mergeMonthlyRoster(context.students, monthlyData.entries, [], monthlyRosterOptions());
    monthlyDirty = false;
  }
  async function openComparedMonthlyReport(teacher, period) {
    await action(async () => {
      teacherId = teacher;
      month = period;
      view = 'monthly';
      updateSelectors();
      try { await refreshMonthlyRoster(); }
      catch (error) { render(); throw error; }
    });
  }
  async function refreshMonthlyRoster() {
    const targetTeacher=teacherId,targetTerm=termId,targetMonth=month,scope=monthlyScope();
    const preserve=monthlyDirty && loadedMonthlyScope===scope;
    const [fresh,saved,access,summary,nextStarts]=await Promise.all([repo.context(targetTeacher,targetTerm),preserve?Promise.resolve(monthlyData):repo.monthly(targetTeacher,targetTerm,targetMonth),repo.monthStates(targetTerm),monthlyReader&&monthlyOverviewMode()?repo.monthlyOverview(targetTerm,targetMonth):Promise.resolve(null),fetchContinuations()]);
    if(scope!==monthlyScope())return false;
    continuations=nextStarts;
    loadedMonthlyScope=scope;
    monthlyDirty=preserve;
    context.students=fresh.students;monthlyData=saved;monthStates=access;if(summary)monthlyOverview=summary;
    monthlyRows=mergeMonthlyRoster(context.students,monthlyData.entries,preserve?[...monthlyRows.values()]:[],monthlyRosterOptions());
    render();return true;
  }
  const monthLabel = value => monthlyLabel(selectedTerm(),value);
  // Set by the school per teacher and month (monthly_range_requirements); the database enforces it too.
  const periodTwo = () => isPeriodTwo(selectedTerm(), month);
  const rangeOpt = () => ({requireRange: monthlyData.rangeRequired === true, periodTwo: periodTwo()});
  const loadsContinuations = () => periodTwo() && !admin && !readOnly && teacherId === account.username && !!termId;
  async function fetchContinuations() {
    if (!loadsContinuations()) return new Map();
    return new Map(Object.entries(await repo.memorizationContinuations(teacherId, termId) || {}));
  }
  // New second-period rows start from the student's last point (no unsaved-change flag: nothing was typed).
  function applyPeriodTwoStarts() {
    if (!periodTwo() || monthlyReadonly()) return;
    for (const [id, row] of monthlyRows) {
      const c = continuations.get(id);
      if (!c || monthlyAbsent(row) || !needsStart(row.memorization) || c.state === 'choose') continue;
      monthlyRows.set(id, { ...row, memorization: startMemorization(c) });
    }
  }
  // The period picker: the first, second and third periods of the term.
  function periodSelect() {
    return `<label>الفترة<select id="month-select">${reportMonths(selectedTerm()).map(value => `<option value="${value}" ${month === value ? 'selected' : ''}>${monthLabel(value)}</option>`).join('')}</select></label>`;
  }
  const ringTargets = () => [...monthlyRows].filter(([,row]) => !monthlyAbsent(row) && !row.revision.none);
  // One student's surahs to every present student, after the teacher confirms.
  async function applyRevisionToAll(sourceId, revision) {
    const scope=monthlyScope(), source=monthlyStudents().find(s=>s.id===sourceId);
    const targets=ringTargets().filter(([id])=>id!==sourceId);
    if(!targets.length){notify('لا يوجد طلاب آخرون حاضرون لتطبيق السور عليهم.',true);return false;}
    const different=targets.filter(([,row])=>(row.revision.surahs||[]).length&&JSON.stringify(row.revision.surahs)!==JSON.stringify(revision.surahs)).length;
    const message=`ستُطبَّق سور مراجعة الطالب ${source?.full_name||''} (${revision.text}) على ${targets.length} من طلاب الحلقة.${different?` منهم ${different} لهم سور مختلفة مختارة من قبل وستُستبدل.`:''} الطلاب الغائبون ومن اختير لهم «لا توجد مراجعة» لن يتغيروا. يمكنك بعدها تعديل أي طالب من بطاقته.`;
    if(!await confirm('تطبيق السور على كل الطلاب؟',message,'نعم، طبّق على الجميع'))return false;
    if(scope!==monthlyScope()||monthlyReadonly())return false;
    for(const [id,row] of targets)monthlyRows.set(id,{...row,revision:structuredClone(revision)});
    markMonthlyChanged();renderMonthly();notify(`تم تطبيق السور على ${targets.length} من الطلاب. راجع الاستثناءات ثم احفظ التقرير.`);
    return true;
  }
  function markMonthlyChanged() { monthlyDirty=true; const state=root.querySelector('#monthly-save-state'); if(state)state.textContent='تغييرات لم تُحفظ بعد'; }
  // Live update while typing an ayah number: only the status line and the finish button change.
  function refreshPeriodTwoCard(id) {
    const card=root.querySelector(`[data-monthly-student="${id}"]`), row=monthlyRows.get(id);
    if(!card||!row)return;
    const status=card.querySelector('.p2-status-wrap'); if(status)status.innerHTML=memorizationStatusMarkup(row.memorization);
    const finish=card.querySelector('[data-finish-monthly]'); if(finish)finish.disabled=!!monthlyProblem(row,rangeOpt());
    updateMonthlyProgress();
  }
  function updatePeriodTwoPoint(input, rerender) {
    const id=input.closest('[data-monthly-student]').dataset.monthlyStudent, row=monthlyRows.get(id);
    const side=input.dataset.p2From?'from':'to', part=input.dataset.p2From||input.dataset.p2To;
    const memorization=structuredClone(row.memorization);
    memorization.range||={from_surah:null,from_ayah:null,to_surah:null,to_ayah:null};
    memorization.range[`${side}_${part}`]=input.value===''?null:Number(input.value);
    if(part==='surah'){const max=SURAHS[memorization.range[`${side}_surah`]-1]?.verses;const ayah=memorization.range[`${side}_ayah`];if(max&&ayah>max)memorization.range[`${side}_ayah`]=null;}
    memorization.text=monthlyRangeText(memorization.range)||'';
    monthlyRows.set(id,{...row,memorization});markMonthlyChanged();
    if(rerender){renderMonthly();root.querySelector(`[data-monthly-student="${id}"] [data-p2-${side}="ayah"]`)?.focus();}
    else refreshPeriodTwoCard(id);
  }
  // The surah picker: one student, or the whole ring (step 1).
  function openSurahPicker({ studentId=null } = {}) {
    const scope=monthlyScope(), ring=!studentId, student=studentId&&monthlyStudents().find(s=>s.id===studentId);
    const current=ring?[]:(monthlyRows.get(studentId)?.revision.surahs||[]);
    const modal=document.createElement('dialog');
    modal.className='monthly-bulk-dialog p2-picker-dialog';
    modal.setAttribute('aria-label','اختيار سور المراجعة');
    modal.innerHTML=surahPickerMarkup({title:ring?'سور مراجعة الحلقة في الفترة الثالثة':student?.full_name||'', subtitle:ring?'تُطبّق على كل الطلاب الحاضرين؛ وتعدّل الاستثناءات من بطاقة كل طالب.':'اختر السور كاملة التي راجعها الطالب في الفترة الثالثة.', selected:current, ring, targets:ringTargets().filter(([id])=>id!==studentId).length});
    const boxes=[...modal.querySelectorAll('.p2-surah input')];
    const chosen=()=>normalizeSurahs(boxes.filter(b=>b.checked).map(b=>Number(b.value)));
    const count=()=>{modal.querySelector('.p2-picker-count').textContent=pickerCountText(chosen());modal.querySelector('.bulk-error').textContent='';};
    modal.addEventListener('close',()=>modal.remove(),{once:true});
    modal.addEventListener('change',count);
    modal.addEventListener('input',event=>{
      if(!event.target.hasAttribute('data-p2-search'))return;
      const term=event.target.value.trim().replace(/[أإآ]/g,'ا').replace(/ة/g,'ه');
      modal.querySelectorAll('.p2-surah').forEach(label=>{label.hidden=!!term&&!label.dataset.name.replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').includes(term);});
      modal.querySelectorAll('.p2-juz').forEach(set=>{set.hidden=![...set.querySelectorAll('.p2-surah')].some(l=>!l.hidden);});
    });
    modal.addEventListener('click',event=>{
      if(event.target.closest('[data-p2-cancel]')){modal.close();return;}
      const juz=event.target.closest('[data-p2-juz-all]');
      if(juz){const inputs=[...modal.querySelectorAll(`[data-p2-juz="${juz.dataset.p2JuzAll}"] input`)];const all=inputs.every(i=>i.checked);inputs.forEach(i=>i.checked=!all);count();return;}
      if(event.target.closest('[data-p2-clear]')){boxes.forEach(b=>b.checked=false);count();return;}
      if(event.target.closest('[data-p2-quick-apply]')){
        const from=Number(modal.querySelector('[data-p2-quick="from"]').value),to=Number(modal.querySelector('[data-p2-quick="to"]').value);
        if(!from||!to){modal.querySelector('.bulk-error').textContent='اختر سورة البداية وسورة النهاية.';return;}
        const [a,b]=[Math.min(from,to),Math.max(from,to)];boxes.forEach(box=>{const n=Number(box.value);if(n>=a&&n<=b)box.checked=true;});count();
      }
    });
    modal.querySelector('form').addEventListener('submit',async event=>{
      event.preventDefault();
      if(scope!==monthlyScope()||monthlyReadonly()){modal.close();return;}
      const list=chosen();
      if(!list.length){modal.querySelector('.bulk-error').textContent=ring?'اختر سورة واحدة على الأقل.':'اختر سورة واحدة على الأقل، أو أغلق النافذة واختر «لا توجد مراجعة».';return;}
      const revision=revisionFromSurahs(list);
      if(ring){
        const overwrite=modal.querySelector('[data-p2-overwrite]')?.checked;let applied=0;
        for(const [id,row] of ringTargets()){if(!overwrite&&(row.revision.surahs||[]).length)continue;monthlyRows.set(id,{...row,revision:structuredClone(revision)});applied++;}
        modal.close();markMonthlyChanged();renderMonthly();
        notify(applied?`تم تطبيق سور الحلقة على ${applied} من الطلاب. عدّل الاستثناءات ثم احفظ التقرير.`:'لم يتغير شيء: كل الطلاب لهم سور مختارة. فعّل «استبدال» لتغييرها.');
      } else {
        const toAll=modal.querySelector('[data-p2-apply-all-check]')?.checked;
        monthlyRows.set(studentId,{...monthlyRows.get(studentId),revision});modal.close();markMonthlyChanged();renderMonthly();
        if(toAll)await applyRevisionToAll(studentId,revision);
      }
    });
    document.body.append(modal);count();modal.showModal();modal.querySelector('[data-p2-search]')?.focus();
  }
  const monthlyRangeNotice = () => `<section class="monthly-range-required" role="note"><strong>مطلوب في ${monthLabel(month)}: تحديد الآيات</strong><p>اكتب حفظ ومراجعة كل طالب بتحديد سورة وآية البداية وسورة وآية النهاية. المقدار المكتوب نصًا حرًا لا يُحتسب مكتملًا؛ اضغط «تحديد السور والآيات» تحته لتحويله ثم احفظ.</p></section>`;
  function monthlyRangeFields(range, fieldAttribute) {
    const fields = [['from','البداية'],['to','النهاية']].map(([side,title]) => {
      const surah = range[`${side}_surah`], ayah = range[`${side}_ayah`];
      const options = SURAHS.map(s=>`<option value="${s.number}" ${surah===s.number?'selected':''}>${s.number}. ${esc(s.name)}</option>`).join('');
      return `<div class="monthly-range-end"><b>${title}</b><label>السورة<select ${fieldAttribute}="${side}_surah" aria-label="سورة ${title}"><option value="">اختر السورة…</option>${options}</select></label><label>الآية<input type="number" inputmode="numeric" min="1" max="${SURAHS[surah-1]?.verses||286}" ${fieldAttribute}="${side}_ayah" value="${esc(ayah??'')}" placeholder="رقم الآية" aria-label="آية ${title}"></label></div>`;
    });
    return `<div class="monthly-range-grid">${fields.join('')}</div>`;
  }
  function monthlySection(student, kind, label) {
    const row=monthlyRows.get(student.id)[kind];
    if (periodTwo()) {
      const readonlyNow=monthlyReadonly();
      const body=kind==='memorization'?memorizationBlock({value:row,continuation:continuations.get(student.id),readonly:readonlyNow}):revisionBlock({value:row,readonly:readonlyNow});
      const noneLabel=kind==='memorization'?'لم يحفظ جديدًا في الفترة الثالثة':'لا توجد مراجعة في الفترة الثالثة';
      return `<section class="monthly-section ${kind} p2-section" data-monthly-section="${kind}"><h4>${kind==='memorization'?'الحفظ الجديد':'سور المراجعة'}</h4><label class="none-choice"><input type="checkbox" data-monthly-none="${kind}" ${row.none?'checked':''} ${readonlyNow?'disabled':''}>${noneLabel}</label>${body}</section>`;
    }
    let amount;
    if (row.none) amount='<p class="zero-report">لا يوجد مقدار مسجّل لهذا الشهر.</p>';
    else if (rangeOpt().requireRange && monthlyFreeText(row)) amount=`<div class="monthly-copy-summary monthly-legacy-required"><strong>مقدار مكتوب نصًا — يحتاج تحديد الآيات</strong><p>${esc(row.text)}</p></div><button type="button" class="monthly-copy-button" data-monthly-convert="${kind}">تحديد السور والآيات</button>`;
    else if (!row.range && row.text) amount=`<label>مقدار مسجّل سابقًا<textarea data-monthly-kind="${kind}" maxlength="1000" rows="3">${esc(row.text)}</textarea></label><button type="button" class="monthly-copy-button" data-monthly-convert="${kind}">تحديد السور والآيات</button>`;
    else amount=`${monthlyRangeFields(row.range||{},'data-monthly-range')}<p class="monthly-range-summary" aria-live="polite">${esc(row.text||'اختر السور وأدخل أرقام الآيات؛ من ١ إلى عدد آيات السورة.')}</p>`;
    return `<section class="monthly-section ${kind}" data-monthly-section="${kind}"><h4>مقدار ${label}</h4><label class="none-choice"><input type="checkbox" data-monthly-none="${kind}" ${row.none?'checked':''}>لا يوجد ${label} خلال الشهر</label>${amount}</section>`;
  }
  function openMonthlyRangeEditor(student, kind) {
    const scope=monthlyScope(), current=monthlyRows.get(student.id)[kind];
    const label=kind==='memorization'?'الحفظ':'المراجعة';
    const modal=document.createElement('dialog');
    modal.className='monthly-bulk-dialog';
    modal.setAttribute('aria-label',`تحديد آيات ${label}`);
    modal.innerHTML=`<form novalidate><header><h2>تحديد آيات ${label}</h2><p>${esc(student.full_name)}</p></header>
      <div class="monthly-copy-summary"><h3>المقدار المسجّل</h3><p>${esc(current.text)}</p></div>
      ${monthlyRangeFields({},'data-convert-range')}<p class="bulk-error" role="alert"></p>
      <footer><button type="button" class="light-button" data-convert-cancel>إلغاء</button><button type="submit" class="teal-button">تطبيق المقدار</button></footer>
      <p class="bulk-footnote">بعد التطبيق، اضغط «حفظ التعديلات» لحفظ المقدار الجديد.</p></form>`;
    modal.addEventListener('close',()=>modal.remove(),{once:true});
    modal.querySelector('[data-convert-cancel]').addEventListener('click',()=>modal.close());
    const fields=[...modal.querySelectorAll('[data-convert-range]')];
    modal.addEventListener('change',event=>{
      const field=event.target.dataset.convertRange;
      if (!field?.endsWith('_surah')) return;
      const ayah=fields.find(input=>input.dataset.convertRange===field.replace('_surah','_ayah'));
      ayah.max=SURAHS[Number(event.target.value)-1]?.verses||286;
    });
    modal.querySelector('form').addEventListener('submit',event=>{
      event.preventDefault();
      if (busy || scope!==monthlyScope() || monthlyReadonly()) {modal.close();return;}
      const range=Object.fromEntries(fields.map(field=>[field.dataset.convertRange,field.value?Number(field.value):null]));
      const text=monthlyRangeText(range);
      if (!text) {
        modal.querySelector('.bulk-error').textContent='اختر سورتي البداية والنهاية وأدخل رقم آية صحيحًا لكل منهما.';
        return;
      }
      const row=monthlyRows.get(student.id);
      monthlyRows.set(student.id,{...row,[kind]:{none:false,text,range}});
      monthlyDirty=true;
      if (monthlyStudentFilter==='complete') monthlyStudentFilter='pending';
      modal.close();renderMonthly();
      root.querySelector(`[data-monthly-student="${student.id}"] [data-monthly-section="${kind}"] select`)?.focus();
    });
    document.body.append(modal);
    modal.showModal();
  }
  function monthlyReaderPicker() {
    return `<label class="monthly-reader-select">المعلم / الحلقة<select id="monthly-report-teacher">${teachers.map(t=>`<option value="${esc(t.username)}" ${t.username===teacherId?'selected':''}>${esc(t.full_name)} · ${esc(t.ring_name||t.class_name)}</option>`).join('')}</select></label>`;
  }
  function renderMonthlyLoadError() {
    content.innerHTML = `<div class="empty-state"><h2>تعذر تحميل ${monthLabel(month)}</h2>
      <button type="button" class="light-button" id="refresh-monthly-roster">إعادة المحاولة</button></div>`;
  }
  function renderMonthlyProgress() {
    if (loadedMonthlyScope !== monthlyScope()) { renderMonthlyLoadError(); return; }
    content.innerHTML = `<div class="section-heading"><div><p class="section-kicker teal-text">متابعة الفترات</p><h2>إنجاز تقارير الحفظ والمراجعة</h2><p>متابعة اكتمال التقارير وفتح الفترة أو إغلاقها. لقراءة مقادير الحفظ والمراجعة افتح تقارير الحفظ الشهرية.</p></div><button class="teal-button" data-view="${admin?'monthly':'monthlyReport'}">▤ عرض تقارير الحفظ</button></div><div class="monthly-toolbar">${periodSelect()}<button class="light-button" id="refresh-monthly-roster">↻ تحديث الإنجاز</button></div>${monthWorkflow()}${monthlyAdminSummary()}`;
  }
  function openWhatsappMessage(username, months = [], message = '') {
    const row = teachers.find(t => t.username === username);
    const phone = teacherPhones.get(username);
    if (!row || !whatsappNumber(phone)) { notify('لا يوجد رقم هاتف صالح لهذا المعلم.', true); return; }
    const modal = document.createElement('dialog');
    modal.className = 'monthly-bulk-dialog whatsapp-dialog';
    modal.setAttribute('aria-label', `رسالة واتساب إلى ${row.full_name}`);
    modal.innerHTML = `<form novalidate><header><span>💬 رسالة واتساب</span><h2>${esc(row.full_name)}</h2><p><bdi dir="ltr">${esc(row.ring_name || row.class_name)}</bdi> · <bdi dir="ltr">${esc(phone)}</bdi></p></header>
      <ol class="whatsapp-steps"><li>راجع الرسالة المقترحة وعدّلها كما تريد.</li><li>اضغط «فتح واتساب للإرسال».</li><li>تُفتح محادثة المعلم في واتساب والرسالة مكتوبة؛ اضغط زر الإرسال داخل واتساب.</li></ol>
      <label class="whatsapp-text-label">نص الرسالة<textarea name="message" rows="8" maxlength="1500" required></textarea></label>
      <p class="bulk-error" role="alert"></p>
      <footer><button type="button" class="light-button" data-whatsapp-cancel>إلغاء</button><button type="submit" class="whatsapp-button">فتح واتساب للإرسال</button></footer></form>`;
    const text = modal.querySelector('textarea');
    text.value = message || teacherComparisonText({ name: row.full_name, ring: row.ring_name || row.class_name, months });
    modal.addEventListener('close', () => modal.remove(), { once: true });
    modal.querySelector('[data-whatsapp-cancel]').addEventListener('click', () => modal.close());
    modal.querySelector('form').addEventListener('submit', event => {
      event.preventDefault();
      let link;
      try { link = whatsappLink(phone, text.value); } catch (error) { modal.querySelector('.bulk-error').textContent = error.message; text.focus(); return; }
      window.open(link, '_blank', 'noopener');
      modal.close();
      notify('فُتح واتساب. اضغط زر الإرسال داخل المحادثة لإرسال الرسالة.');
    });
    document.body.append(modal);
    modal.showModal();
    text.focus();
    const at = text.value.indexOf(notePlaceholder);
    if (at >= 0) text.setSelectionRange(at, at + notePlaceholder.length);
  }
  function monthlyAdminSummary() {
    const p = adminProgressSummary();
    const statuses = { complete: '✓ مكتمل', draft: '◷ تقرير جزئي', missing: '○ لا يوجد تقرير محفوظ' };
    const categories = [
      { key: 'all', color: 'aqua', title: 'نسبة الإنجاز', value: `${p.percent}%`, detail: `${p.completed} من ${p.total} معلمًا` },
      { key: 'complete', color: 'mint', title: 'معلمون انتهوا', value: p.completed, detail: 'تقارير مكتملة' },
      { key: 'draft', color: 'amber', title: 'تقارير جزئية', value: p.partial, detail: 'تحتاج استكمالًا' },
      { key: 'missing', color: 'lilac', title: 'لم يحفظوا تقريرًا', value: p.pending, detail: 'لا يوجد تقرير محفوظ' },
      ...(periodTwo() ? [{ key: 'review', color: 'rose', title: 'تحتاج مراجعة', value: p.review, detail: 'بداية مغيّرة أو مقدار كبير' }] : []),
    ];
    const active = categories.find(category => category.key === monthlyTeacherFilter);
    const visible = active ? p.rows.filter(t => active.key === 'all' ? t.status !== 'empty' : active.key === 'review' ? t.period?.review.length : t.status === active.key) : [];
    const heading = active?.key === 'all' ? 'المعلمون الذين لديهم طلاب' : active?.title;
    return `<section class="monthly-admin-summary">
      <div class="monthly-admin-hero"><div><span>متابعة إنجاز المعلمين</span><h2>${monthLabel(month)}</h2>
      <p>يكتمل التقرير بعد حفظ بيانات جميع طلاب الحلقة. الطالب المسجّل غائبًا لا يمنع الاكتمال.</p></div>
      <button class="teal-button" id="print-monthly-overview">▤ تقرير جميع المعلمين</button></div>
      <div class="monthly-admin-stats" role="group" aria-label="تصفية المعلمين حسب حالة التقرير">
        ${categories.map(({ key, color, title, value, detail }) => `<button type="button" class="${color}" data-monthly-progress-filter="${key}"
          aria-expanded="${monthlyTeacherFilter === key}" aria-controls="monthly-teacher-cards">
          <span>${title}</span><strong>${value}</strong><small>${detail}</small>
          ${key === 'all' ? `<progress max="100" value="${p.percent}" aria-hidden="true"></progress>` : ''}
          <small class="monthly-card-cta">${monthlyTeacherFilter === key ? 'إخفاء الأسماء ↑' : 'عرض الأسماء ↓'}</small>
        </button>`).join('')}
      </div>
      ${p.empty ? `<p class="monthly-empty-rings">${p.empty} حلقة بلا طلاب خارج حساب الإنجاز.</p>` : ''}
      <section id="monthly-teacher-cards" ${active ? '' : 'hidden'} aria-labelledby="monthly-teacher-heading">
        <div class="monthly-cards-toolbar"><h3 id="monthly-teacher-heading">${heading || ''}</h3><span>${visible.length} معلمًا</span></div>
        ${visible.length ? `<div class="monthly-teacher-grid">${visible.map(t => `<button type="button" class="monthly-teacher-status ${t.status} ${t.username === teacherId ? 'selected' : ''}" data-monthly-teacher="${esc(t.username)}" title="عرض تفاصيل الحلقة">
          <span class="monthly-teacher-state">${statuses[t.status]}</span><h3>${esc(t.full_name)}</h3>
          <small>${esc(t.ring_name || t.class_name)}</small>
          <strong>${t.percent}%</strong><progress max="100" value="${t.percent}" aria-label="نسبة اكتمال تقرير ${esc(t.full_name)}"></progress>
          <span>${t.completed} من ${nStudents(t.total)}</span>
          ${t.period?.review.length ? `<span class="p2-review-badge">⚑ ${t.period.review.length} تحتاج مراجعة</span>` : ''}
        </button>`).join('')}</div>` : active ? '<p class="monthly-empty-group">لا يوجد معلمون في هذه الحالة للفترة المختارة.</p>' : ''}
        ${active?.key === 'review' ? periodTwoReviewList(visible) : ''}
      </section>
      ${periodTwo() ? periodTwoTeacherTable(p.rows.filter(t => t.status !== 'empty')) : ''}
    </section>`;
  }
  function periodTwoReviewList(rows) {
    return `<div class="p2-review-list">${rows.map(t => `<h4>${esc(t.full_name)}</h4><ul>${t.period.review.map(r => `<li><b>${esc(r.name)}</b>: ${r.flags.map(esc).join('، ')}</li>`).join('')}</ul>`).join('')}</div>`;
  }
  function periodTwoTeacherTable(rows) {
    const n = value => new Intl.NumberFormat('ar-EG').format(value);
    return `<section class="p2-teacher-table" aria-labelledby="p2-table-title"><h3 id="p2-table-title">ملخص الفترة الثالثة لكل معلم</h3>
      <div class="table-scroll"><table><thead><tr><th>المعلم</th><th>الحلقة</th><th>الإنجاز</th><th>آيات الحفظ الجديد</th><th>آيات المراجعة</th><th>تحتاج مراجعة</th></tr></thead>
      <tbody>${rows.map(t => `<tr><td><button type="button" class="p2-link" data-monthly-teacher="${esc(t.username)}">${esc(t.full_name)}</button></td><td>${esc(t.ring_name || t.class_name)}</td><td>${t.completed} / ${t.total}</td><td>${n(t.period?.memorization || 0)}</td><td>${n(t.period?.revision || 0)}</td><td>${t.period?.review.length ? `⚑ ${t.period.review.length}` : '—'}</td></tr>`).join('')}</tbody></table></div></section>`;
  }
  function monthWorkflow() {
    const open=monthOpen(),label=monthLabel(month),active=selectedTerm()?.active?'':'disabled';
    const parents=parentVisible();
    const openSwitch=admin?`<button type="button" class="week-toggle ${open?'':'closed'}" id="toggle-month-workflow" role="switch" aria-checked="${open}" aria-label="${open?'إغلاق':'فتح'} ${label} أمام جميع المعلمين" ${active}><span class="week-toggle-track"><i></i></span><b>${open?'مفتوحة':'مغلقة'}</b></button>`:'';
    const parentRow=admin?`<div class="parent-visibility ${parents?'shown':''}"><div><strong>تقرير ولي الأمر · ${parents?'ظاهر لأولياء الأمور':'مخفي عن أولياء الأمور'}</strong><p>${parents?`يرى أولياء الأمور ${label} في صفحة «تقرير ابني».`:`لا يرى أولياء الأمور ${label} حتى تختار إظهارها.`}</p></div><button type="button" class="week-toggle ${parents?'':'closed'}" id="toggle-parent-visible" role="switch" aria-checked="${parents}" aria-label="${parents?'إخفاء':'إظهار'} ${label} لأولياء الأمور" ${active}><span class="week-toggle-track"><i></i></span><b>${parents?'ظاهر':'مخفي'}</b></button></div>`:'';
    return `<section class="month-workflow ${open?'':'closed'}"><div><strong>${label} · ${open?'مفتوحة أمام المعلمين':'مغلقة من الإدارة'}</strong><p>${open?'يمكن للمعلمين إدخال التقارير وحفظها وتعديلها.':'التقارير المحفوظة متاحة للعرض؛ الإدخال والحفظ متوقفان حتى إعادة فتح الفترة.'}</p></div>${openSwitch}</section>${parentRow}`;
  }
  const monthlyFinished = id => monthlySavedComplete(monthlyRows.get(id),monthlyData.entries.find(row=>row.student_id===id),rangeOpt());
  const savedMonthlyProgress = () => monthlyProgress(mergeMonthlyRoster(context.students,monthlyData.entries,[],monthlyRosterOptions()).values(),rangeOpt());
  const monthlyFilteredStudents = () => monthlyStudents().filter(s=>monthlyStudentFilter==='all'||monthlyFinished(s.id)===(monthlyStudentFilter==='complete'));
  function monthlyStudentFilters(){
    const total=monthlyStudents().length,done=monthlyStudents().filter(s=>monthlyFinished(s.id)).length;
    return `<div class="monthly-student-filters" role="group" aria-label="عرض طلاب التقرير"><button type="button" data-monthly-filter="pending" aria-pressed="${monthlyStudentFilter==='pending'}">بانتظار الاستكمال أو الحفظ <b>${total-done}</b></button><button type="button" data-monthly-filter="complete" aria-pressed="${monthlyStudentFilter==='complete'}">مكتمل ومحفوظ <b>${done}</b></button><button type="button" data-monthly-filter="all" aria-pressed="${monthlyStudentFilter==='all'}">جميع الطلاب <b>${total}</b></button></div><p class="monthly-finish-hint">احفظ بيانات طالب واحد من بطاقته، أو اضغط زر حفظ التقرير لحفظ كل المدخلات دفعة واحدة.</p>`;
  }
  function renderMonthly() { applyPeriodTwoStarts(); renderMonthlyPage(); injectClassChangeNotice(); }
  function renderMonthlyPage() {
    savePlace(); queueMicrotask(() => pages?.track());
    if (loadedMonthlyScope !== monthlyScope()) { renderMonthlyLoadError(); return; }
    const savedComplete = monthlyData.report && savedMonthlyProgress().complete;
    content.innerHTML = `<div class="section-heading"><div><p class="section-kicker teal-text">التقرير الشهري</p><h2>${monthlyOverviewMode()?'تقارير الحفظ والمراجعة الشهرية':'رحلة الحفظ والمراجعة'}</h2><p>${monthlyOverviewMode()?'اختر الشهر والمعلم لعرض مقدار حفظ ومراجعة كل طالب مباشرة، ثم اطبع تقرير الحلقة.':'اضغط «إدخال» أو «تعديل» بجوار الطالب لتسجيل حفظه ومراجعته. يُحفظ كل طالب فور الضغط على «حفظ»، ويمكنك التعديل ما دامت الفترة مفتوحة.'}</p></div><span class="status-pill teal-status">${monthlyData.report ? savedComplete ? '✓ تقرير مكتمل ومحفوظ' : '◷ مسودة محفوظة · غير مكتملة' : monthlyOverviewMode()?'لم يُرسل تقرير':'تقرير جديد'}</span></div><div class="monthly-toolbar">${periodSelect()}${monthlyOverviewMode()&&!admin?monthlyReaderPicker():''}${!monthlyReadonly() && !periodTwo() ? '<button class="teal-button" type="button" id="bulk-monthly" '+(!monthlyRows.size?'disabled':'')+'>⇄ تطبيق مقدار على عدة طلاب</button>' : ''}<button type="button" class="light-button" id="refresh-monthly-roster">↻ تحديث قائمة الطلاب</button><button class="light-button" id="print-monthly">▤ طباعة التقرير</button><span>${esc(teacher().full_name)} · ${esc(teacher().ring_name || teacher().class_name)}</span></div><div class="print-heading"><h2>التقرير الشهري — ${monthLabel(month)}</h2><p>${esc(teacher().full_name)} · ${esc(teacher().ring_name || teacher().class_name)}</p></div>${!monthlyOverviewMode()?monthWorkflow():''}${!monthlyOverviewMode()&&rangeOpt().requireRange?monthlyRangeNotice():''}${monthlyOverviewMode()?monthlyReadingHeading({teacher:teacher(),label:monthLabel(month)}):''}${!monthlyOverviewMode()?monthlyProgressCard():''}${adminEditsClosed() ? monthlyAdminEditing() : monthlyReadonly() ? monthlyData.report ? monthlyReadingSection() : empty('لم يُرسل تقرير هذا الشهر بعد', monthlyOverviewMode()?'لا يوجد تقرير محفوظ لهذه الحلقة في الشهر المختار.':monthOpen()?'سيظهر تقرير الحلقة هنا بعد حفظه بواسطة المعلم.':'هذا الشهر مغلق. يمكنك إعداد التقرير بعد أن تفتحه الإدارة.') : ` ${monthlyRoster()}<div class="print-only">${monthlyTable()}</div>`}<div class="save-bar"><span id="monthly-save-state">${adminEditsClosed() ? 'الفترة مغلقة على المعلمين · تُحفظ تعديلات الإدارة فورًا لكل طالب' : monthlyReadonly() ? 'اطلاع فقط · آخر نسخة محفوظة لدى المعلم' : monthlyDirty ? 'تغييرات لم تُحفظ بعد' : 'حفظ واحد لجميع طلاب الحلقة'}</span>${!monthlyReadonly() ? `<button class="teal-button" id="save-monthly" ${!monthlyRows.size ? 'disabled' : ''}>${monthlyData.report ? '✓ حفظ التعديلات' : '✓ حفظ التقرير الشهري'}</button>` : '<span>عرض تقرير الحلقة المحفوظ</span>'}</div>`;
  }
  function monthlyProgressCard(){
    const p=savedMonthlyProgress();
    const entered=monthlyProgress(monthlyRows.values(),rangeOpt());
    const ready=monthlyStudents().filter(student=>!monthlyProblem(monthlyRows.get(student.id),rangeOpt())&&!monthlyFinished(student.id)).length;
    return `<section class="monthly-progress" id="monthly-progress" aria-live="polite"><div><strong>البيانات المكتملة والمحفوظة · ${monthLabel(month)}</strong><b>${p.percent}%</b></div><progress max="100" value="${p.percent}" aria-label="نسبة اكتمال البيانات المحفوظة"></progress><p>${p.completed} من ${nStudents(p.total)} مكتملًا ومحفوظًا</p>${monthlyReadonly()?'':`<p>${nStudents(entered.remaining)} يحتاج استكمال البيانات · ${nStudents(ready)} جاهزًا للحفظ</p>${ready?'<p>اضغط زر حفظ التقرير لحفظ البيانات التي أدخلتها.</p>':''}`}</section>`;
  }
  function updateMonthlyProgress(){
    const old=root.querySelector('#monthly-progress');if(old)old.outerHTML=monthlyProgressCard();
    const filters=root.querySelector('.monthly-student-filters');if(filters)filters.outerHTML=monthlyStudentFilters().split('<p class="monthly-finish-hint">')[0];
    root.querySelectorAll('[data-finish-monthly]').forEach(button=>{button.disabled=!!monthlyProblem(monthlyRows.get(button.dataset.finishMonthly),rangeOpt());});
  }
  // Administration: the per-student table folds behind one summary line (fold-section.mjs).
  function monthlyReadingSection() {
    if (!admin) return monthlyTable();
    const rows = monthlyStudents().map(student => monthlyRows.get(student.id)).filter(Boolean);
    const absent = rows.filter(monthlyAbsent).length;
    const missing = rows.filter(row => !monthlyAbsent(row) && monthlyProblem(row, rangeOpt())).length;
    const complete = rows.length - absent - missing;
    const summary = `${nStudents(rows.length)} · مكتمل <b>${complete}</b>${absent ? ` · غائب ${absent}` : ''}${missing ? ` · <span class="mc-down">بيانات ناقصة ${missing}</span>` : ''}`;
    return foldSection('monthly-table', 'مقادير الحفظ والمراجعة لكل طالب', summary, monthlyTable());
  }
  function monthlyTable() {
    return buildMonthlyReadingTable({students:monthlyStudents(),rows:monthlyRows,className:teacher().class_name,requireRange:rangeOpt().requireRange});
  }
  // The roster and the one-student editor (monthly-editor.mjs). The teacher edits while the period is open;
  // after it closes, only the administration edits, one student at a time (monthly-admin-edit.sql).
  var monthlyQuery = '';
  function adminEditsClosed() { return admin && !readOnly && view === 'monthly' && loadedMonthlyScope === monthlyScope() && !monthOpen() && !!selectedTerm()?.active && monthlyRows.size > 0; }
  function monthlyRoster(asAdmin = false) {
    return monthlyRosterMarkup({ students: monthlyStudents(), rows: monthlyRows, finished: monthlyFinished, options: rangeOpt(),
      editable: asAdmin || !monthlyReadonly(), filter: monthlyStudentFilter, query: monthlyQuery, admin: asAdmin });
  }
  function monthlyAdminEditing() {
    return `<p class="me-banner"><strong>${esc(monthLabel(month))} مغلقة على المعلمين.</strong> يمكن للإدارة تعديل حفظ ومراجعة أي طالب في هذه الحلقة؛ يُحفظ كل تعديل فورًا ويُسجَّل باسمك.</p>${monthlyRoster(true)}<div class="print-only">${monthlyTable()}</div>`;
  }
  async function saveMonthlyStudent(id, row, extra = {}) {
    monthlyRows.set(id, row); monthlyDirty = true;
    if (!await refreshMonthlyRoster()) throw new Error('تغيّرت الفترة المعروضة. أغلق النافذة وأعد المحاولة.');
    if (monthlyReadonly()) throw new Error('هذه الفترة أغلقتها الإدارة؛ لا يمكن حفظ التقرير حتى إعادة فتحها.');
    const payload = monthlyStudentPayload(monthlyRows.values(), monthlyData.entries, id, rangeOpt());
    const version = monthlyData.report?.version || 0;
    const saved = await repo.saveMonthly({ p_teacher: teacherId, p_term: termId, p_month: month, p_rows: payload, p_version: version });
    if (!saved?.id || saved.version !== version + 1) throw new Error('لم يصل تأكيد الحفظ. بياناتك ما زالت في النافذة؛ حاول مرة أخرى.');
    monthlyData = { ...monthlyData, report: saved, entries: payload };
    monthlyDirty = monthlyHasChanges(monthlyRows.values(), payload);
    renderMonthly();
    notify(`تم حفظ تقرير ${monthlyStudents().find(s => s.id === id)?.full_name || 'الطالب'}.`);
    if (extra.applyRevisionToAll) await applyRevisionToAll(id, row.revision);
  }
  async function saveMonthlyAsAdmin(id, row) {
    const version = monthlyData.report?.version || 0;
    await repo.adminSaveMonthlyEntry({ p_teacher: teacherId, p_term: termId, p_month: month, p_student: id, p_entry: row, p_version: version });
    monthlyDirty = false;
    await refreshMonthlyRoster();
    notify(`تم حفظ تعديل الإدارة لتقرير ${monthlyStudents().find(s => s.id === id)?.full_name || 'الطالب'}.`);
  }
  function openMonthlyStudent(id) {
    const asAdmin = adminEditsClosed(), scope = monthlyScope();
    const list = monthlyStudents().filter(s => monthlyRows.has(s.id));
    const index = list.findIndex(s => s.id === id);
    if (index < 0) return;
    openMonthlyEditor({
      students: list, index, getRow: sid => monthlyRows.get(sid), saved: sid => monthlyFinished(sid), options: rangeOpt(),
      continuation: sid => continuations.get(sid) || null, admin: asAdmin, canEdit: asAdmin || !monthlyReadonly(), periodLabel: monthLabel(month),
      onSave: async (sid, row, extra) => {
        if (scope !== monthlyScope()) throw new Error('تغيّرت الفترة أو الحلقة المعروضة. أغلق النافذة وأعد المحاولة.');
        if (asAdmin) await saveMonthlyAsAdmin(sid, row); else await saveMonthlyStudent(sid, row, extra);
      },
    });
  }
  async function switchNominationPeriod(next) {
    if(busy||!nominationRounds().includes(next))return false;
    if(next===nominationPeriod)return true;
    if((nominationDirty||roundFour.hasUnsaved())&&!await mayLeave())return false;
    roundFour.discard();
    nominationPeriod=next;nominationDirty=false;nominationSaveReceipt=null;
    nominationFilters={parts:[],mode:'all',teacher:'',className:''};kxTab='memorization';
    await action(loadContext,'');return true;
  }
  function renderKhairkom() {
    if (admin || view === 'khairkomReport' && nominationViewer) {
      const data = reportData();
      content.innerHTML = khairkomAdminMarkup({
        admin, data, rows: filteredNominations(), period: nominationPeriod, rounds: nominationRounds(), open: khairkomOpen(),
        termActive: !!selectedTerm()?.active, nominationAdder, canManage: canManageNominees(), identityEditor,
        levelsOpen: roundAccess.levels === true, canSetLevels: admin && !readOnly && !!selectedTerm()?.active,
        ringStudents: overview?.students || [], filters: nominationFilters, filterLabel: nominationFilterLabel(nominationFilters, data.teachers, nominationPeriod),
        teacherFilter: kxTeacherFilter, teacherSearch: kxTeacherSearch, tab: kxTab,
        canMessage: username => !!whatsappNumber(teacherPhones.get(username)),
      });
      return;
    }
    if (nominationPeriod === 4) {
      roundFour.show(content, { termId, teacherId, className: teacher().class_name, header: nominationPeriodControl() + nominationAccessControl(),
        students: context.students.filter(student => student.active), saved: khairkomData, open: !!selectedTerm()?.active && khairkomOpen(), readOnly,
        levelsOpen: !!selectedTerm()?.active && roundAccess.levels === true,
        onSaved: (saved, chosen) => {
          khairkomData = applySavedNominations(khairkomData, saved, teacherId, termId, chosen);
          if (nominationReport) { nominationReport = applySavedNominations(nominationReport, saved, teacherId, termId, chosen); nominationReport.students = [...new Map([...nominationReport.students, ...context.students].map(s => [s.id, s])).values()]; }
          return khairkomData;
        } });
      return;
    }
    const ownSet = khairkomData.sets.find(row => row.teacher_username === teacherId);
    const students = context.students.filter(student => student.active || nominatedStudents.has(student.id));
    content.innerHTML = `<div class="section-heading"><div><p class="section-kicker khairkom-text">جمعية خيركم</p><h2>ترشيح طلاب الحلقة</h2><p>${nominationPeriod===3?'اختر نوع الترشيح لكل طالب. للحفظ، أدخل رقم الهوية وحدد الأجزاء. لتحسين التلاوة، أدخل رقم الهوية فقط.':'رشّح الطالب، واكتب رقم هويته، ثم أضف أجزاء الاختبار من ١ إلى ٣٠.'}</p></div><span class="status-pill khairkom-status">${nominatedStudents.size} مرشح</span></div>
    ${nominationPeriodControl()}${nominationAccessControl()}${students.length ? `<div class="khairkom-list">${students.map(student=>{const chosen=nominatedStudents.has(student.id), parts=nominatedStudents.get(student.id) || [], type=nominationTypes.get(student.id) || 'memorization';return `<article class="khairkom-student ${chosen?'chosen':''}" data-khairkom-student="${esc(student.id)}"><label class="khairkom-choice"><input type="checkbox" data-khairkom-choice ${chosen?'checked':''} ${!selectedTerm()?.active||!khairkomOpen()?'disabled':''}><span><strong>${esc(student.full_name)}</strong><small>${esc(student.source_class || teacher().class_name)} · ${chosen?'✓ مرشح لجمعية خيركم':'اختر للترشيح'}</small></span></label><div class="khairkom-part-panel">${nominationTypeSelect("data-khairkom-type",type,!chosen||!selectedTerm()?.active||!khairkomOpen())}<label class="khairkom-identity-label">رقم هوية الطالب<input type="text" data-khairkom-identity inputmode="numeric" dir="ltr" autocomplete="off" maxlength="25" placeholder="اكتب رقم الهوية" aria-label="رقم هوية الطالب ${esc(student.full_name)}" value="${esc(identityNumbers.get(student.id) || '')}" ${chosen&&selectedTerm()?.active&&khairkomOpen()?'':'disabled'}><small>٦ إلى ٢٠ رقمًا · يمكن الكتابة بالأرقام العربية أو الإنجليزية</small></label><div class="khairkom-student-parts" data-khairkom-parts ${type==="recitation"?"hidden":""}><label>أجزاء الاختبار<div class="khairkom-part-picker"><select data-khairkom-part-select aria-label="اختر جزءًا للطالب ${esc(student.full_name)}" ${chosen&&selectedTerm()?.active&&khairkomOpen()?'':'disabled'}><option value="">اختر الجزء</option>${testPartOptions(nominationPeriod).map(part=>`<option value="${part}">${testPartLabel(part)}</option>`).join('')}</select><button type="button" class="khairkom-add-part" data-khairkom-add-part ${chosen&&selectedTerm()?.active&&khairkomOpen()?'':'disabled'}>+ إضافة الجزء</button></div></label><div class="khairkom-parts" aria-label="الأجزاء المختارة">${parts.map(part=>`<span class="khairkom-part-chip">${testPartLabel(part)}<button type="button" data-khairkom-remove-part="${part}" aria-label="حذف ${testPartLabel(part)}" ${!selectedTerm()?.active||!khairkomOpen()?'disabled':''}>×</button></span>`).join('') || '<span class="khairkom-part-empty">لم تختر أجزاء بعد</span>'}</div></div></div></article>`;}).join('')}</div>` : empty('لا توجد أسماء طلاب في حلقتك', 'ستظهر أسماء الطلاب هنا بعد إضافة قائمة الحلقة.', '◆')}
    <div class="save-bar"><span id="khairkom-save-state" aria-live="polite">${ownSet?(nominatedStudents.size?'✓ لديك '+nominatedStudents.size+' ترشيحات محفوظة · يمكنك تعديلها':'✓ تمت مراجعة الترشيحات بلا مرشحين'):'لم تُراجع الترشيحات بعد'}</span><button class="solid-button" id="save-khairkom" ${!students.length||!selectedTerm()?.active||!khairkomOpen()?'disabled':''}>${nominatedStudents.size?'✓ حفظ ترشيحات جمعية خيركم':'✓ تمت المراجعة بلا ترشيحات'}</button></div>
    ${nominationSaveReceipt?.teacher === teacherId && nominationSaveReceipt?.term === termId && !nominationDirty ? `<div class="khairkom-save-confirmation" role="status"><strong>✓ تم الحفظ بنجاح</strong><span>${nominationSaveReceipt.count ? 'تم حفظ '+nominationSaveReceipt.count+' طلاب مرشحين.':'تم تسجيل مراجعة الترشيحات بلا مرشحين.'} الترشيحات متاحة في تقرير الإدارة.</span></div>` : ''}`;
  }
  function updateKhairkomParts(card) {
    nominationSaveReceipt = null; content.querySelector('.khairkom-save-confirmation')?.remove();
    const parts = [...(nominatedStudents.get(card.dataset.khairkomStudent) || [])].sort((a,b)=>a-b);
    card.querySelector('.khairkom-parts').innerHTML = parts.map(part => `<span class="khairkom-part-chip">${testPartLabel(part)}<button type="button" data-khairkom-remove-part="${part}" aria-label="حذف ${testPartLabel(part)}">×</button></span>`).join('') || '<span class="khairkom-part-empty">لم تختر أجزاء بعد</span>';
    card.classList.remove('needs-attention');
    nominationDirty = true;
    root.querySelector('#khairkom-save-state').textContent = 'تغييرات لم تُحفظ';
  }
  // Compact board: one small card per chosen knight (class order), then the rings still waiting as chips.
  function championBoard(selected) {
    const waiting = champions.filter(row => !row.student_name);
    const ring = row => `<bdi dir="auto">${esc(row.ring_name || row.class_name)}</bdi>`;
    const tiles = selected.map(row => `<article class="champ-tile"><span class="champ-star" aria-hidden="true">★</span><div class="champ-body"><div class="champ-meta"><span class="champ-class">${ring(row)}</span><span class="champ-teacher">${esc(row.teacher_name)}</span></div><h3>${esc(row.student_name)}</h3>${row.note ? `<p class="champ-note" title="${esc(row.note)}">${esc(row.note)}</p>` : ''}</div></article>`).join('');
    if (!champions.length) return empty('لا توجد حلقات', 'تظهر الحلقات النشطة هنا.', '★');
    return `<div class="champ-week"><span>★ ${dateLabel(week)} – ${dateLabel(weekEnd(week))}</span></div>`
      + (tiles ? `<div class="champ-board">${tiles}</div>` : empty('لم يُختر أي فارس بعد', 'تظهر اختيارات المعلمين هنا فور حفظها.', '☆'))
      + (waiting.length ? `<section class="champ-waiting" aria-label="حلقات لم تختر فارسها"><h3>☆ بانتظار اختيار الفارس <b>${waiting.length}</b></h3><div>${waiting.map(row => `<span class="champ-waiting-chip">${ring(row)} · ${esc(row.teacher_name)}</span>`).join('')}</div></section>` : '');
  }
  function renderChampions() {
    const selected = champions.filter(row => row.student_name);
    content.innerHTML = `<div class="section-heading"><div><p class="section-kicker gold-text">فرسان الأسبوع</p><h2>نجوم حلقاتنا.. مجتمعون</h2><p>اختيارات المعلمين اليدوية للأسبوع المحدد أعلى الصفحة.</p></div><span class="status-pill gold-status">★ ${selected.length} / ${champions.length} حلقة اختارت فارسًا</span></div><div class="report-intro"><div><strong>تقرير فرسان الأسبوع المجمّع</strong><span>الأسماء وأسباب الاختيار في ملف واحد أنيق.</span></div><button class="gold-button" id="preview-champions">معاينة وحفظ PDF ★</button></div>${championBoard(selected)}`;
  }
  function renderHonors() {
    if (admin) { const names = context.honors.map(h=>context.students.find(s=>s.id===h.student_id)?.full_name).filter(Boolean); content.innerHTML = `<div class="section-heading"><div><p class="section-kicker">التكريم الفصلي</p><h2>مكرّمو ${esc(teacher().full_name)}</h2><p>اختيارات المعلم المحفوظة للفصل الدراسي.</p></div></div><div class="champions-grid">${names.map(name=>`<article class="champion-card"><span class="champion-symbol">✦</span><h3>${esc(name)}</h3></article>`).join('') || empty('لم تُحفظ قائمة التكريم بعد', 'تظهر هنا اختيارات المعلم عند حفظها.', '✦')}</div>`; return; }

    const summary = semesterSummary(context.students, context.reviews, context.evaluations).filter(student => student.weeks > 0);
    if (!summary.length) { content.innerHTML = empty('التكريم يبدأ برحلة التقييم', 'ستظهر النقاط التراكمية بعد اعتماد أول أسبوع. تُجمع نقاط التميز ضمن المجموع الفصلي.'); return; }
    content.innerHTML = `<div class="section-heading"><div><p class="section-kicker purple-text">التكريم الفصلي</p><h2>ثمرة رحلة من الاجتهاد</h2><p>اختر المكرَّمين بالنظر إلى النقاط والتحسن والاستمرارية والإتقان. عدد المكرَّمين يحدده قرار الإدارة.</p></div><span class="status-pill purple-status" id="honor-count">${selectedHonors.size} مختار للتكريم</span></div><div class="honors-list">${summary.map((student, i) => `<label class="honor-card ${selectedHonors.has(student.id) ? 'chosen' : ''}"><input type="checkbox" data-honor="${esc(student.id)}" ${selectedHonors.has(student.id) ? 'checked' : ''} ${!selectedTerm()?.active ? 'disabled' : ''}><span class="honor-order">${i + 1}</span><div class="honor-name"><h3>${esc(student.full_name)}</h3><small>${student.weeks} أسبوعًا معتمدًا</small></div><div class="honor-stats"><span>نقاط الفصل<strong>${student.total}</strong></span><span>نقاط التحسن<strong>${student.improvement}</strong></span><span>الحفظ والمراجعة<strong>${student.memorization_revision}</strong></span><span>الالتزام<strong>${student.commitment}</strong></span></div><span class="honor-icon">✦</span></label>`).join('')}</div><div class="note-panel"><label for="honor-note">ملاحظة التكريم <small>(اختياري)</small></label><textarea id="honor-note" maxlength="500" placeholder="ملاحظات عن التحسن والاستمرارية أو سبب الاختيار">${esc(context.honors[0]?.note || '')}</textarea></div><div class="save-bar"><span>النقاط من الأسابيع المعتمدة فقط، وتشمل نقاط التميز.</span><button class="purple-button" id="save-honors" ${!selectedTerm()?.active ? 'disabled' : ''}>حفظ قائمة التكريم ✦</button></div>`;
  }
  // ---- Weekly evaluation insights (administration only) ----
  const insightColors = { average: '#0f9f7f', selected: '#6250d6' };
  const decimal = new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 1 });
  const percentFormat = new Intl.NumberFormat('ar-EG', { style: 'percent', maximumFractionDigits: 0 });
  const timeFormat = new Intl.DateTimeFormat('ar-EG', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' });
  const arabic = new Intl.NumberFormat('ar-EG');
  // Arabic counting: 1 طالب واحد, 2 طالبان, 3–10 طلاب, 11+ طالبًا.
  const studentsWord = count => count === 1 ? 'طالب واحد' : count === 2 ? 'طالبان' : `${arabic.format(count)} ${count >= 3 && count <= 10 ? 'طلاب' : 'طالبًا'}`;
  let insightsData = null, insightsRefreshedAt = null, insightsTimer;
  const stateArrow = { up: '↑', down: '↓', drop: '↓', same: '=' };
  function insightCardLine(studentId) {
    const item = insightsData?.perStudent.find(row => row.id === studentId);
    if (!item || (item.pastAverage === null && item.thisWeek === null)) return '';
    const note = item.pastAverage === null ? 'أول أسبوع معتمد له'
      : item.thisWeek === null ? `متوسطه ${decimal.format(item.pastAverage)} · لم يُقيَّم هذا الأسبوع`
      : `متوسطه <b>${decimal.format(item.pastAverage)}</b> · هذا الأسبوع <b class="wi-${item.state}">${stateArrow[item.state] || ''} ${decimal.format(item.thisWeek)}</b>`;
    return `<div class="wi-card-trend">${sparkline(item.history, { max: WEEKLY_MAX, color: insightColors.average, lastColor: insightColors.selected, label: 'تطور درجاته أسبوعًا بأسبوع' })}<span>${note}</span></div>`;
  }
  function adminInsights(students) {
    const weeks = termWeeks(selectedTerm());
    const data = insightsData = weeklyInsights({ students, reviews: context.reviews, evaluations: context.evaluations, weeks, week, historyOnly: weekHistoryOnly(classChanges, teacherId, week) });
    const number = arabic.format(weekNumber(selectedTerm(), weeks.indexOf(week)));
    const of12 = value => value === null ? '—' : `${decimal.format(value)}<small> من ${decimal.format(WEEKLY_MAX)}</small>`;
    const tone = data.weekChange === null ? 'na' : data.weekChange > 0.05 ? 'up' : data.weekChange < -0.05 ? 'down' : 'same';
    const chip = data.weekChange === null ? '<span class="mc-chip mc-chip-na">لا يوجد أسبوع معتمد سابق</span>'
      : `<span class="mc-chip mc-chip-${tone}">${{ up: '↑', down: '↓', same: '=' }[tone]} ${decimal.format(Math.abs(data.weekChange))}</span><span class="mc-kpi-sentence">عن الأسبوع ${arabic.format(weekNumber(selectedTerm(), weeks.indexOf(data.previousWeek)))} (${decimal.format(data.previousAverage)})</span>`;
    const tile = (theme, icon, label, value, body, foot) => `<section class="mc-kpi mc-kpi-${theme}"><header class="mc-kpi-head"><span class="mc-kpi-icon" aria-hidden="true">${icon}</span><span class="mc-kpi-label">${label}</span></header><strong class="mc-kpi-value">${value}</strong>${body ? `<div class="mc-kpi-body">${body}</div>` : ''}${foot ? `<footer class="mc-kpi-foot">${foot}</footer>` : ''}</section>`;
    const meter = fraction => `<span class="mc-kpi-meter" aria-hidden="true"><i style="inline-size:${Math.max(0, Math.min(1, fraction)) * 100}%"></i></span>`;
    const tiles = [
      tile('completion', '★', `متوسط الحلقة<small>الأسبوع ${number}${data.status === 'submitted' ? '' : data.status ? ' · مسودة غير معتمدة' : ''}</small>`, of12(data.weekAverage), data.weekAverage === null ? '' : chip,
        `<span>قُيّم <b>${arabic.format(data.evaluated)}</b> من ${arabic.format(data.rosterSize)}</span>`),
      tile('memorization', '∑', `متوسط الحلقة في الفصل<small>${data.approvedWeeks === 1 ? 'أسبوع معتمد واحد' : data.approvedWeeks === 2 ? 'أسبوعان معتمدان' : `${arabic.format(data.approvedWeeks)} ${data.approvedWeeks <= 10 ? 'أسابيع معتمدة' : 'أسبوعًا معتمدًا'}`}</small>`, of12(data.termAverage),
        data.termAverage === null ? '' : meter(data.termAverage / WEEKLY_MAX), data.termAverage === null ? '' : `<span>نسبة الأداء: <b>${percentFormat.format(data.termAverage / WEEKLY_MAX)}</b></span>`),
      tile('revision', '↑', 'طلاب تحسّنوا<small>مقارنة بمتوسطهم السابق</small>', `${arabic.format(data.improved)}<small> من ${studentsWord(data.evaluated)}</small>`,
        data.evaluated ? meter(data.improved / data.evaluated) : '', '<span>درجتهم أعلى من متوسطهم</span>'),
      tile('students', '!', 'يحتاجون متابعة<small>هذا الأسبوع</small>', `${arabic.format(data.followUp)}<small> ${data.followUp === 1 ? 'طالب' : data.followUp === 2 ? 'طالبان' : data.followUp <= 10 ? 'طلاب' : 'طالبًا'}</small>`, '',
        `<span class="mc-down">↓ ${arabic.format(data.dropped)} تراجع ${arabic.format(3)} نقاط فأكثر</span><span class="mc-same">○ ${arabic.format(data.missing)} لم يُقيَّم</span>`),
    ].join('');
    const index = weeks.indexOf(week);
    const trendWeeks = data.trend;
    const trend = columnChart({
      title: 'متوسط الحلقة أسبوعًا بأسبوع', caption: 'الأسابيع المعتمدة حتى الأسبوع المختار؛ «—» أسبوع لم يُعتمد.',
      categories: trendWeeks.map(item => `الأسبوع ${arabic.format(weekNumber(selectedTerm(), weeks.indexOf(item.week)))}`),
      series: [{ name: 'متوسط الحلقة', color: insightColors.average, values: trendWeeks.map(item => item.approved || item.week === week ? item.average : null),
        colors: trendWeeks.map(item => item.week === week ? insightColors.selected : insightColors.average) }],
      legendItems: [{ name: 'متوسط أسبوع معتمد', color: insightColors.average }, { name: `الأسبوع المختار (${number})`, color: insightColors.selected }],
      unit: 'من ١٢', max: WEEKLY_MAX, format: value => decimal.format(value),
      labelValues: i => trendWeeks.length <= 6 || trendWeeks[i].week === week || i === trendWeeks.length - 1,
    });
    const criteria = columnChart({
      title: 'نقاط القوة والضعف في الحلقة', caption: 'متوسط كل معيار كنسبة من درجته الكاملة.',
      categories: data.criteria.map(item => item.label.split(' ')[0]),
      series: [{ name: `الأسبوع ${number}`, color: insightColors.selected, values: data.criteria.map(item => item.week === null ? null : Math.round(item.week * 100)) },
        { name: 'متوسط الفصل', color: insightColors.average, values: data.criteria.map(item => item.term === null ? null : Math.round(item.term * 100)) }],
      unit: '٪', max: 100, format: value => `${decimal.format(value)}٪`,
    });
    const rows = data.perStudent.slice().sort((a, b) => (b.pastAverage ?? -1) - (a.pastAverage ?? -1) || (b.thisWeek ?? -1) - (a.thisWeek ?? -1))
      .map(item => ({ label: item.name, bar: item.pastAverage, dot: item.thisWeek, arrow: stateArrow[item.state] || '' }));
    const studentsChart = barDotChart({ title: 'متوسط كل طالب ودرجته هذا الأسبوع', caption: 'العمود متوسط أسابيعه المعتمدة السابقة، والنقطة درجته في الأسبوع المختار (من ١٢).',
      rows, max: WEEKLY_MAX, format: value => decimal.format(value), barName: 'متوسط الأسابيع السابقة', dotName: 'هذا الأسبوع', barHead: 'المتوسط', dotHead: 'الأسبوع', barColor: insightColors.average, dotColor: insightColors.selected });
    return `<section class="wi-section" aria-labelledby="wi-title"><header class="wi-heading"><div><span>◆ لوحة الإدارة فقط</span><h3 id="wi-title">مؤشرات الحلقة</h3><p>متوسطات من الأسابيع المعتمدة، وتتحدث تلقائيًا كل دقيقة عند حفظ المعلم.</p></div><span class="wi-refreshed" id="wi-refreshed">${insightsRefreshedAt ? `آخر تحديث ${timeFormat.format(insightsRefreshedAt)}` : ''}</span></header>
      <div class="mc-kpis">${tiles}</div>${foldSection('wi-charts', 'الرسوم البيانية', `متوسط الحلقة هذا الأسبوع <b>${data.weekAverage === null ? '—' : decimal.format(data.weekAverage)}</b> من ١٢ · ٣ رسوم: الأسابيع، والمعايير، والطلاب`,
        `<div class="wi-charts">${trend}${criteria}</div>${studentsChart}`)}</section>`;
  }
  async function refreshAdminInsights() {
    if (!admin || view !== 'evaluation' || busy || document.hidden || dashboardClosed || !teacherId || !termId) return;
    const scope = [teacherId, termId, week].join('|');
    try {
      const data = await repo.context(teacherId, termId);
      if (scope !== [teacherId, termId, week].join('|') || view !== 'evaluation' || busy) return;
      insightsRefreshedAt = Date.now();
      if (evaluationSignature(data) !== evaluationSignature(context)) { context = data; renderAdminStudents(); return; }
      const label = root.querySelector('#wi-refreshed'); if (label) label.textContent = `آخر تحديث ${timeFormat.format(insightsRefreshedAt)}`;
    } catch { /* the next tick retries; the page keeps the last good data */ }
  }
  function renderAdminStudents() { renderAdminStudentsPage(); injectClassChangeNotice(); }
  function renderAdminStudentsPage() {
    // A week before the ring's class change lists only the students rated in it (class-change.mjs).
    const historyOnly = weekHistoryOnly(classChanges, teacherId, week);
    const students = context.students.filter(student => (student.active && !historyOnly) || context.evaluations.some(row => row.student_id === student.id && row.review_id === review()?.id));
    const evaluated = students.filter(student => context.evaluations.some(row => row.student_id === student.id && row.review_id === review()?.id && row.total !== null));
    const grades = new Map(context.evaluations.filter(row => row.review_id === review()?.id && row.total != null).map(row => [row.student_id, row]));
    const leaders = students.filter(student => grades.has(student.id)).sort((a,b) => grades.get(b.id).total - grades.get(a.id).total || a.full_name.localeCompare(b.full_name, 'ar')).slice(0, 3);
    const knight = context.students.find(student => student.id === review()?.knight_student_id);
    content.innerHTML = `<div class="section-heading"><div><p class="section-kicker">تقرير الحلقة · الأسبوع ${weekNumber(selectedTerm(), termWeeks(selectedTerm()).indexOf(week))}</p><h2>${esc(teacher().full_name)} · <bdi dir="auto">${esc(teacher().ring_name || teacher().class_name)}</bdi></h2><p>تقييمات محفوظة من لوحة المعلم مباشرة. الصفر درجة مسجلة، والشرطة تعني أن التقييم لم يُسجل.</p></div><button class="light-button" data-view="reports">← جميع المعلمين</button></div>
    <div class="admin-summary"><div><strong>${students.length}</strong><span>طلاب الحلقة</span></div><div><strong>${evaluated.length}</strong><span>تم تقييمهم</span></div><div><strong>${students.length-evaluated.length}</strong><span>لم يُقيّموا بعد</span></div><div class="gold-summary"><strong>${esc(knight?.full_name || 'لم يُختر بعد')}</strong><span>★ فارس الأسبوع · اختيار المعلم</span></div></div>
    ${adminInsights(students)}
    ${foldOpen('leaders', 'الطلاب الأعلى نقاطًا', leaders.length ? `الأعلى: ${esc(leaders[0].full_name)} <b>${grades.get(leaders[0].id).total}</b> من ١٢` : 'بانتظار تقييم الطلاب')}<section class="admin-leaders"><div class="admin-block-heading"><div><span>✦ تميّز هذا الأسبوع</span><h3>الطلاب الأعلى نقاطًا</h3><p>ترتيب تلقائي لنقاط التقييم المسجلة في الحلقة، مستقل عن فارس الأسبوع.</p></div><span>${leaders.length ? `${leaders.length} طلاب` : 'بانتظار التقييم'}</span></div>${leaders.length ? `<div class="admin-leader-grid">${leaders.map((student,index)=>`<article class="admin-leader-card leader-${index+1}"><span class="admin-leader-rank">${['١','٢','٣'][index]}</span><span class="admin-leader-icon">${['★','✦','✧'][index]}</span><small>${esc(student.source_class || teacher().class_name)}</small><h4>${esc(student.full_name)}</h4><strong>${grades.get(student.id).total}<small> / ١٢ نقطة</small></strong></article>`).join('')}</div>` : '<div class="admin-leader-empty">ستظهر البطاقات بعد أن يسجل المعلم تقييمات الطلاب لهذا الأسبوع.</div>'}</section>${foldClose()}
    ${foldOpen('students', 'جميع الطلاب وتقييماتهم', `${nStudents(students.length)} · قُيّم <b>${evaluated.length}</b> · بانتظار ${students.length - evaluated.length}`)}<div class="admin-block-heading admin-students-heading"><div><span>▦ سجل الحلقة</span><h3>جميع الطلاب وتقييماتهم</h3><p>بطاقات واضحة لكل طالب، مع تفاصيل النقاط وحالة التقييم.</p></div><span>${nStudents(students.length)}</span></div>
    ${students.length ? `<div class="admin-student-grid">${students.map(student=>{const row=grades.get(student.id), done=!!row;return `<article class="admin-student-card ${done?'rated':'pending'}"><div class="admin-student-top"><span class="admin-student-avatar">${esc(student.full_name.slice(0,1))}</span><div><h4>${esc(student.full_name)}</h4><small>${esc(student.source_class || teacher().class_name)}</small></div><strong>${done?`${row.total}<small>/ ١٢</small>`:'—'}</strong></div><div class="admin-student-scores">${[['الحفظ','memorization'],['المراجعة','revision'],['التحسن','improvement'],['الالتزام','commitment']].map(([label,field])=>`<span>${label}<strong>${done ? esc(row[field]) : '—'}</strong></span>`).join('')}<span>التميز<strong>${done ? (row.bonus_memorization || 0)+(row.bonus_revision || 0) : '—'}</strong></span></div>${insightCardLine(student.id)}<div class="admin-student-foot"><span class="status-pill ${done?'approved':''}">${done?'✓ تم التقييم':'بانتظار التقييم'}</span></div></article>`;}).join('')}</div>` : empty('لا توجد أسماء طلاب مرتبطة بهذه الحلقة', 'لم تُضف قائمة هذه الحلقة بعد. يمكن للإدارة إضافتها من إدارة قوائم الطلاب.', '✦')}
    ${foldClose()}<details class="admin-detail-table"><summary>عرض التقييمات في جدول</summary>
    ${students.length ? `<div class="monthly-table-wrap"><table class="monthly-report-table admin-score-table"><thead><tr><th>الطالب</th><th>الحفظ</th><th>المراجعة</th><th>التحسن</th><th>الالتزام</th><th>التميز</th><th>المجموع</th><th>الحالة</th></tr></thead><tbody>${students.map(student=>{const row=context.evaluations.find(e=>e.student_id===student.id&&e.review_id===review()?.id);const complete=row?.total!==null&&row?.total!==undefined;return `<tr><td><strong>${esc(student.full_name)}</strong><small>${esc(student.source_class || '')}</small></td>${['memorization','revision','improvement','commitment'].map(field=>`<td>${esc(row?.[field] ?? '—')}</td>`).join('')}<td>${row ? (row.bonus_memorization ?? 0)+(row.bonus_revision ?? 0) : '—'}</td><td><strong><bdi dir="ltr">${complete?row.total+' / 12':'—'}</bdi></strong></td><td><span class="status-pill ${complete?'approved':''}">${complete?'تم التقييم':'لم يُقيّم بعد'}</span></td></tr>`;}).join('')}</tbody></table></div>` : empty('لا توجد أسماء طلاب مرتبطة بهذه الحلقة', 'لم تُضف قائمة هذه الحلقة بعد. يمكن للإدارة إضافتها من إدارة قوائم الطلاب؛ لا تعني هذه الرسالة وجود تقييمات ناقصة.', '✦')}
    </details>
    <div class="save-bar"><span>${review()?.status==='submitted'?'✓ التقييم معتمد':'التقييم لم يُعتمد بعد'} · عرض للمتابعة فقط</span><div><button class="solid-button" id="print-admin-report">تقرير هذه الحلقة PDF</button>${review()?.status==='submitted'?'<button class="light-button" id="reopen-week">إعادة فتح التقييم</button>':''}<button class="teal-button" data-view="monthly">التقرير الشهري</button><button class="light-button" data-view="setup">إدارة الطلاب</button></div></div>`;
    const insightsHost = content.querySelector('.wi-section'); if (insightsHost) bindChartTooltips(insightsHost);
  }
  // Overview rows of a week before a class change: the class whose students that week shows.
  function classBeforeTag(username) {
    const change = classChangeFor(classChanges, username);
    return weekBeforeChange(change, week) ? ` <span class="cc-tag" title="تغيّر فصل الحلقة بعد هذا الأسبوع">⇆ هذا الأسبوع لطلاب <bdi>${esc(change.class_before)}</bdi></span>` : '';
  }
  function renderReports() {
    const progress = adminProgress();
    if (!progress.khairkomRequired && progressFocus === 'khairkom') progressFocus = 'weekly';
    const focus = progressFocus;
    const labels = { weekly: 'إنجاز الأسبوع كاملًا', evaluation: 'التقييم الأسبوعي', champion: 'فارس الأسبوع', khairkom: 'ترشيحات خيركم' };
    const descriptions = { weekly: progress.khairkomRequired ? 'التقييم والفارس وترشيح طالب للجمعية' : 'اعتماد التقييم واختيار الفارس معًا', evaluation: 'اعتماد نقاط جميع طلاب الحلقة', champion: 'اختيار يدوي محفوظ من المعلم', khairkom: 'ترشيح طالب واحد على الأقل في الأسبوع الرابع' };
    const cardTypes = [['weekly','✦'],['evaluation','✓'],['champion','★'],...(progress.khairkomRequired ? [['khairkom','◆']] : [])];
    const cards = cardTypes.map(([key,icon]) => {
      const done = progress.completed[key], percent = progress.percent[key];
      return '<button type="button" class="progress-summary-card progress-' + key + (focus === key ? ' selected' : '') + '" data-progress-focus="' + key + '" aria-pressed="' + (focus === key) + '">' +
        '<span class="progress-summary-icon">' + icon + '</span><span class="progress-summary-title">' + labels[key] + '</span><strong>' + percent + '%</strong>' +
        '<small>' + done + ' من ' + progress.total + ' معلمًا · ' + descriptions[key] + '</small>' +
        '<span class="progress-track"><i style="width:' + percent + '%"></i></span><span class="progress-summary-link">عرض حالة المعلمين ←</span></button>';
    }).join('');
    const rows = progress.rows.map(row => {
      const done = focus === 'weekly' ? row.weeklyComplete : row[focus];
      return '<article class="progress-teacher-row ' + (done ? 'complete' : 'pending') + '">' +
        '<span class="progress-teacher-avatar">' + esc(row.full_name.slice(0, 1)) + '</span>' +
        '<div class="progress-teacher-name"><strong>' + esc(row.full_name) + '</strong><small>' + esc(row.ring_name || row.class_name) + classBeforeTag(row.username) + '</small></div>' +
        '<div class="progress-teacher-checks"><span class="' + (row.evaluation ? 'done' : '') + '">✓ التقييم: ' + (row.evaluation ? 'معتمد' : 'لم يُعتمد') + '</span>' +
        '<span class="' + (row.champion ? 'done' : '') + '">★ الفارس: ' + (row.champion ? 'اختير' : 'لم يُختر') + '</span>' +
        '<span class="' + (row.khairkom && progress.khairkomRequired ? 'done' : '') + '">◆ خيركم: ' + (progress.khairkomRequired ? (row.khairkom ? row.nominations + ' مرشح' : 'لم يُرشَّح') : 'غير مطلوب') + '</span></div>' +
        '<span class="progress-teacher-state ' + (done ? 'done' : '') + '">' + (done ? '✓ أنجز المطلوب' : 'بانتظار الإنجاز') + '</span>' +
        '<button type="button" class="progress-teacher-link" data-teacher-report="' + esc(row.username) + '">تقييم الطلاب ←</button></article>';
    }).join('');
    content.innerHTML = '<section class="progress-hero"><div><span>متابعة مباشرة · الأسبوع ' + weekNumber(selectedTerm(), termWeeks(selectedTerm()).indexOf(week)) + '</span><h2>كل ما تحتاج متابعته، في مكان واحد</h2><p>اختر بطاقة لمعرفة من أنجز المطلوب ومن لا يزال ينتظره. تُحدّث الأرقام من الحفظ الفعلي في لوحات المعلمين.</p></div><span class="progress-hero-week">' + dateLabel(week) + ' – ' + dateLabel(weekEnd(week)) + '</span></section>' +
      `<button class="roster-request-alert" data-view="rosterRequests">◷ طلبات إضافة وحذف الطلاب <b>${rosterRequests.filter(r=>r.status==='pending').length}</b> بانتظار مراجعتك ←</button>` +
      '<div class="progress-report-action"><button type="button" id="preview-teacher-progress"><span aria-hidden="true">▤</span> تحميل تقرير إنجاز المعلمين PDF</button><button type="button" class="champions-download" id="download-champions"><span aria-hidden="true">★</span> تحميل فرسان الأسبوع PDF</button></div>' +
      '<div class="progress-summary-grid' + (progress.khairkomRequired ? '' : ' three-cards') + '">' + cards + '</div>' +
      '<details class="progress-details" id="progress-details"' + (progressDetailsOpen ? ' open' : '') + '><summary class="progress-details-heading"><div><span>تقرير إنجاز المعلمين</span><h3>' + labels[focus] + '</h3><p>' + descriptions[focus] + ' · أنجز ' + progress.completed[focus] + ' من أصل ' + progress.total + ' معلمًا.</p></div><span class="progress-details-percent">' + progress.percent[focus] + '%</span><span class="progress-details-toggle" aria-hidden="true"><span class="when-closed">عرض المعلمين ▾</span><span class="when-open">إخفاء ▴</span></span></summary>' +
      '<div class="progress-teacher-list">' + (rows || '<p class="progress-empty">لا توجد حسابات معلمين نشطة.</p>') + '</div></details>' +
      '<div class="report-intro"><div><strong>التقرير الأسبوعي المجمّع</strong><span>جميع المعلمين في ملف واحد، مع قسم لكل حلقة وتفاصيل تقييم طلابها.</span></div><button class="solid-button" id="preview-weekly-all">معاينة وحفظ PDF</button></div>';
  }
  const requestKind={add:'إضافة طالب',archive:'حذف من الحلقة',restore:'استعادة طالب'};
  const requestStatus={pending:'◷ بانتظار موافقة الإدارة',approved:'✓ تمت الموافقة',rejected:'× تم الرفض'};
  function requestCard(req,decide=false){
    const owner=teachers.find(t=>t.username===req.teacher_username);
    const date=new Date(req.created_at),when=Number.isFinite(date.getTime())?new Intl.DateTimeFormat('ar-EG',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit',timeZone:'Asia/Riyadh'}).format(date):'';
    return `<article class="roster-request-card request-${esc(req.status)}" data-roster-request="${esc(req.id)}"><header>${decide&&req.status==='pending'?`<label class="roster-request-select"><input type="checkbox" data-select-request="${esc(req.id)}" ${selectedRequestIds.has(req.id)?'checked':''} aria-label="تحديد طلب ${esc(req.student_name)}"> تحديد الطلب</label>`:''}<span class="roster-kind kind-${esc(req.kind)}">${requestKind[req.kind]||'طلب طالب'}</span><strong>${requestStatus[req.status]||''}</strong></header><h3>${esc(req.student_name)}</h3><p>${esc(owner?.full_name||req.teacher_username)} · <bdi dir="auto">${esc(req.source_class||owner?.class_name||'')}</bdi></p><small>أُرسل ${esc(when)}</small>${reasonBlock(req,{teachers,decide,choice:requestTransfers.get(req.id)||''})}${req.admin_note?`<p class="roster-admin-note">ملاحظة الإدارة: ${esc(req.admin_note)}</p>`:''}${decide&&req.status==='pending'?`<label>ملاحظة الإدارة (اختياري)<textarea data-roster-note maxlength="500" rows="2" placeholder="تظهر الملاحظة للمعلم">${esc(requestNotes.get(req.id)||'')}</textarea></label><div class="roster-decision-actions"><button type="button" class="teal-button" data-roster-decision="approve" data-request-id="${esc(req.id)}">✓ موافقة وتنفيذ</button><button type="button" class="roster-archive-button" data-roster-decision="reject" data-request-id="${esc(req.id)}">× رفض الطلب</button></div>`:''}</article>`;
  }
  function teacherRequestHistory(){
    const pending=rosterRequests.filter(r=>r.status==='pending'),history=rosterRequests.filter(r=>r.status!=='pending');
    return `<section class="roster-request-section"><h3>طلباتك لدى الإدارة <b>${pending.length} معلّق</b></h3><p>الإضافة والحذف والاستعادة لا تُنفّذ قبل الموافقة.</p><div class="roster-request-grid">${pending.map(r=>requestCard(r)).join('')||'<p>لا توجد طلبات معلّقة.</p>'}</div>${history.length?`<details class="roster-request-history"><summary>سجل الطلبات التي تمت مراجعتها (${history.length})</summary><div class="roster-request-grid">${history.map(r=>requestCard(r)).join('')}</div></details>`:''}</section>`;
  }
  function captureRequestNotes(){
    if(!admin)return;
    root.querySelectorAll('[data-roster-note]').forEach(node=>requestNotes.set(node.closest('[data-roster-request]').dataset.rosterRequest,node.value));
    root.querySelectorAll('[data-roster-transfer]').forEach(node=>requestTransfers.set(node.closest('[data-roster-request]').dataset.rosterRequest,node.value));
  }
  function updateRosterBulkControls(){
    const pending=rosterRequests.filter(r=>r.status==='pending'),visible=pending.filter(r=>requestFilter==='all'||requestFilter==='pending');
    const selected=pending.filter(r=>selectedRequestIds.has(r.id)).length;
    const count=root.querySelector('[data-selected-request-count]');if(count)count.textContent=`${selected} طلب محدد`;
    root.querySelectorAll('[data-roster-bulk]').forEach(button=>button.disabled=busy||(button.dataset.rosterBulk==='approve-all'?!pending.length:!selected));
    const all=root.querySelector('[data-select-visible-requests]');
    if(all){const checked=visible.filter(r=>selectedRequestIds.has(r.id)).length;all.checked=visible.length>0&&checked===visible.length;all.indeterminate=checked>0&&checked<visible.length;all.disabled=busy||!visible.length;}
    root.querySelectorAll('[data-select-request]').forEach(box=>{box.disabled=busy;box.checked=selectedRequestIds.has(box.dataset.selectRequest);box.closest('article').classList.toggle('request-selected',box.checked);});
    root.querySelectorAll('[data-roster-note],[data-roster-transfer]').forEach(node=>node.disabled=busy);
  }
  function renderRosterRequests(){
    captureRequestNotes();
    const pendingIds=new Set(rosterRequests.filter(r=>r.status==='pending').map(r=>r.id));
    for(const id of selectedRequestIds)if(!pendingIds.has(id))selectedRequestIds.delete(id);
    for(const id of requestNotes.keys())if(!pendingIds.has(id))requestNotes.delete(id);
    for(const id of requestTransfers.keys())if(!pendingIds.has(id))requestTransfers.delete(id);
    const counts={pending:0,approved:0,rejected:0};for(const req of rosterRequests)counts[req.status]++;
    const labels={pending:'بانتظار المراجعة',approved:'تمت الموافقة',rejected:'مرفوضة',all:'جميع الطلبات'};
    const rows=rosterRequests.filter(r=>requestFilter==='all'||r.status===requestFilter);
    content.innerHTML=`<div class="section-heading"><div><p class="section-kicker">مراجعة الإدارة</p><h2>طلبات إضافة وحذف الطلاب</h2><p>راجع طلبات جميع المعلمين. الموافقة تنفّذ التغيير مباشرة، والرفض يحتفظ بالقائمة كما هي. تبقى التقييمات والتقارير محفوظة عند الحذف.</p></div><span class="status-pill">${counts.pending} طلبًا معلّقًا</span></div><div class="roster-request-filters" role="group" aria-label="حالة طلبات الطلاب">${Object.entries(labels).map(([key,label])=>`<button type="button" data-request-filter="${key}" aria-pressed="${requestFilter===key}">${label} <b>${key==='all'?rosterRequests.length:counts[key]}</b></button>`).join('')}</div>${counts.pending?`<section class="roster-bulk-toolbar" aria-label="مراجعة الطلبات دفعة واحدة"><div class="roster-bulk-selection"><label><input type="checkbox" data-select-visible-requests> تحديد كل الطلبات المعروضة</label><strong data-selected-request-count>0 طلب محدد</strong></div><div class="roster-bulk-buttons"><button type="button" class="teal-button" data-roster-bulk="approve-selected" disabled>✓ الموافقة على المحدد</button><button type="button" class="roster-archive-button" data-roster-bulk="reject-selected" disabled>× رفض المحدد</button><button type="button" class="solid-button" data-roster-bulk="approve-all">✓ الموافقة على جميع الطلبات المعلّقة (${counts.pending})</button></div><p>القرار الجماعي يطبّق ملاحظة كل طلب كما كتبتها. زر الموافقة على الجميع يشمل كل الطلبات المعلّقة، ويظهر تأكيد بالعدد قبل التنفيذ.</p></section>`:''}<div class="roster-bulk-result" role="status" aria-live="polite" ${rosterBatchReport?'':'hidden'}>${esc(rosterBatchReport)}</div><div class="roster-request-grid">${rows.map(r=>requestCard(r,true)).join('')||empty('لا توجد طلبات في هذه القائمة','تظهر طلبات المعلمين هنا عند إرسالها.')}</div>`;
    updateRosterBulkControls();
  }
  function updateRosterRequestBadges(){
    root.querySelectorAll('[data-roster-request-count],.roster-request-alert b').forEach(node=>node.textContent=rosterRequests.filter(r=>r.status==='pending').length);
  }
  async function pollRosterRequests(){
    if(dashboardClosed||rosterPolling||busy||document.visibilityState==='hidden'||dialog.open)return;
    rosterPolling=true;const ticket=generation;
    try{
      const fresh=await repo.rosterRequests();
      if(dashboardClosed||ticket!==generation||busy||dialog.open||JSON.stringify(fresh)===JSON.stringify(rosterRequests))return;
      rosterRequests=fresh;updateRosterRequestBadges();
      if(view==='setup'&&!rosterDirty)await loadContext();
      else if(view==='rosterRequests'&&admin&&![...root.querySelectorAll('[data-roster-note]')].some(n=>n.value.trim()))renderRosterRequests();
    }catch{/* Keep the displayed data and retry without interrupting entered work. */}
    finally{rosterPolling=false;}
  }
  function renderSetup() {
    if (acting) { content.innerHTML = empty('إدارة طلاب هذه الحلقة من لوحة الإدارة', 'طلبات إضافة الطلاب وتعديلهم مرتبطة بحساب المعلم نفسه. لإدارة طلاب هذه الحلقة: «العودة للوحة الإدارة» ثم «قوائم الطلاب».'); return; }
    if (!canManageRoster()) { content.innerHTML=empty('غير متاح','يمكنك إدارة طلاب حلقتك فقط.'); return; }
    const active=context.students.filter(s=>s.active), archived=context.students.filter(s=>!s.active);
    const studentRow=student=>{
      const pending=rosterRequests.find(r=>r.student_id===student.id&&r.status==='pending');
      return `<div class="roster-row"><span><strong>${esc(student.full_name)}</strong><small>${esc(student.source_class || teacher().class_name || '')}${student.active?'':' · مؤرشف'}</small>${pending?'<small class="roster-pending-label">◷ طلب '+(pending.kind==='archive'?'حذف':'استعادة')+' بانتظار الإدارة</small>':''}</span><div><button type="button" class="light-button" data-edit-student="${esc(student.id)}">${admin?'تعديل / نقل':'تعديل الاسم'}</button><button type="button" class="${student.active?'roster-archive-button':'teal-button'}" data-archive-student="${esc(student.id)}" ${pending&&!admin?'disabled':''}>${admin?(student.active?'أرشفة الطالب':'استعادة الطالب'):(student.active?'طلب حذف الطالب':'طلب استعادة الطالب')}</button></div></div>`;
    };
    content.innerHTML = `<div class="section-heading"><div><p class="section-kicker">إدارة الطلاب</p><h2>${manager?'الطلاب والفصول الدراسية':'طلاب حلقتي'}</h2><p>${admin?'اختر الحلقة لإدارة الطلاب مع الاحتفاظ بالتقارير السابقة.':'أرسل طلب إضافة أو حذف أو استعادة للإدارة. قائمة الطلاب لا تتغير قبل الموافقة. يمكنك تعديل الاسم مباشرة.'}</p></div><span class="status-pill">${nStudents(active.length)} نشطًا</span></div>${admin ? foldOpen('setup-forms', 'إضافة فصل دراسي أو طلاب', 'نماذج نادرة الاستخدام') : ''}<div class="setup-grid">${admin ? `<form id="term-form" class="setup-card"><h3>إضافة فصل دراسي</h3><label>اسم الفصل الدراسي<input name="name" maxlength="100" required placeholder="مثال: الفصل الدراسي الأول"></label><div class="date-fields"><label>تاريخ البداية<input name="starts_on" type="date" required></label><label>تاريخ النهاية<input name="ends_on" type="date" required></label></div><button class="solid-button" type="submit">حفظ الفصل الدراسي</button></form>` : ''}<form id="students-form" class="setup-card"><h3>＋ إضافة طلاب للحلقة ${esc(teacher().class_name || '')}</h3><p>اكتب اسم الطالب، أو عدة أسماء كل اسم في سطر. يمكنك إضافة رقم الطالب بعد علامة | لتمييز الأسماء المتشابهة.</p><label>أسماء الطلاب<textarea name="names" required rows="4" placeholder="اسم الطالب الأول&#10;اسم الطالب الثاني"></textarea></label><button class="solid-button" type="submit" ${!teacherId ? 'disabled' : ''}>${admin?'＋ حفظ الطلاب في الحلقة':'＋ إرسال طلبات الإضافة'}</button></form>${studentEditor()}</div>${admin ? foldClose() : ''}${!admin?teacherRequestHistory():''}<section class="roster-summary"><h3>طلاب الحلقة (${active.length})</h3><div>${active.map(studentRow).join('') || '<p>لا يوجد طلاب نشطون في الحلقة حاليًا.</p>'}</div></section>${archived.length?`<details class="roster-archive"><summary>الطلاب المؤرشفون (${archived.length}) · عرض واستعادة</summary><div>${archived.map(studentRow).join('')}</div></details>`:''}`;
  }
  function studentEditor() {
    const student=context.students.find(row=>row.id===editingStudent);
    if (!student) return '';
    return `<form id="student-edit-form" class="setup-card roster-editor"><h3>تعديل ${esc(student.full_name)}</h3><label>اسم الطالب<input name="full_name" maxlength="150" required value="${esc(student.full_name)}"></label>${admin?`<label>المعلم / الحلقة<select name="teacher">${teachers.map(row=>`<option value="${esc(row.username)}" ${row.username===student.teacher_username?'selected':''}>${esc(row.ring_name ? row.ring_name + " (" + row.class_name + ")" : row.class_name)} · ${esc(row.full_name)}</option>`).join('')}</select></label><p>عند النقل تظل التقييمات السابقة محفوظة لدى الحلقة السابقة، وتبدأ المتابعة في الحلقة الجديدة.</p>`:`<p>حلقتي: <bdi dir="auto">${esc(teacher().class_name)}</bdi></p>`}<div class="roster-editor-actions"><button class="solid-button" type="submit">حفظ التعديل</button><button class="light-button" type="button" id="cancel-student-edit">إلغاء</button></div></form>`;
  }
  async function writeStudent(student,name,active,targetTeacher=student.teacher_username) {
    const saved=manager?await repo.manageStudent({p_id:student.id,p_name:name,p_teacher:targetTeacher,p_active:active}):await repo.manageOwnStudent({p_id:student.id,p_name:name,p_active:active});
    if (!saved?.id || saved.full_name!==name.trim() || saved.active!==active || saved.teacher_username!==targetTeacher) throw new Error('تعذر تأكيد حفظ بيانات الطالب. حدّث القائمة قبل إعادة المحاولة.');
    return saved;
  }
  async function action(work, success) {
    if (busy) return;
    busy = true; updateTeacherSaveState(); root.classList.add('is-busy'); root.setAttribute('aria-busy', 'true');
    try { await work(); if (success) notify(success); } catch (error) { notify(errorText(error), true); }
    finally { busy = false; updateTeacherSaveState(); root.classList.remove('is-busy'); root.removeAttribute('aria-busy'); }
  }
  function openMonthlyBulk(sourceId=null) {
    const source=sourceId?monthlyRows.get(sourceId):null;
    if(sourceId&&(!source||monthlyAbsent(source)||monthlyProblem(source,rangeOpt()))){notify('أكمل مقدار الحفظ والمراجعة للطالب أولًا، أو اختر «لا يوجد».',true);return;}
    const targets=monthlyStudents().filter(s=>s.id!==sourceId&&!monthlyAbsent(monthlyRows.get(s.id))),sourceName=monthlyStudents().find(s=>s.id===sourceId)?.full_name;
    if(!targets.length){notify('لا يوجد طلاب آخرون في الحلقة لنسخ المقدار إليهم.',true);return;}
    const modal=document.createElement('dialog');modal.className='monthly-bulk-dialog';modal.setAttribute('aria-label','تطبيق مقدار على عدة طلاب');
    const rangeFields=(kind,title)=>`<section data-bulk-section="${kind}" ${kind==='revision'?'hidden':''}><h3>مقدار ${title}</h3><div class="monthly-range-grid">${['from','to'].map(side=>`<div class="monthly-range-end"><b>${side==='from'?'البداية':'النهاية'}</b><label>السورة<select data-bulk-range="${side}_surah" aria-label="سورة ${side==='from'?'البداية':'النهاية'}"><option value="">اختر السورة…</option>${SURAHS.map(s=>`<option value="${s.number}">${s.number}. ${esc(s.name)}</option>`).join('')}</select></label><label>الآية<input type="number" min="1" max="286" inputmode="numeric" data-bulk-range="${side}_ayah" aria-label="آية ${side==='from'?'البداية':'النهاية'}" placeholder="رقم الآية"></label></div>`).join('')}</div></section>`;
    modal.innerHTML=`<form><header><span>⇄ إدخال جماعي</span><h2>مقدار واحد.. لعدة طلاب</h2><p>حدّد الطلاب وأدخل المقدار. يمكنك مراجعة بطاقاتهم وتعديلها قبل حفظ التقرير.</p></header><label class="bulk-kind-label">المقدار المطلوب<select id="bulk-monthly-kind"><option value="memorization">الحفظ فقط</option><option value="revision">المراجعة فقط</option><option value="both">الحفظ والمراجعة</option></select></label><div class="bulk-selection-heading"><label><input type="checkbox" id="bulk-monthly-all"> تحديد الكل</label><strong id="bulk-selected-count">٠ طلاب محددين</strong></div><div class="bulk-students">${targets.map(s=>`<label><input type="checkbox" name="bulk-student" value="${esc(s.id)}">${esc(s.full_name)}</label>`).join('')}</div>${rangeFields('memorization','الحفظ')}${rangeFields('revision','المراجعة')}<p class="bulk-error" role="alert"></p><footer><button type="button" class="light-button" data-bulk-cancel>العودة</button><button type="submit" class="teal-button">تطبيق على الطلاب المحددين</button></footer><p class="bulk-footnote">التطبيق يملأ البطاقات فقط. احفظ التقرير بعد مراجعتها.</p></form>`;
    modal.querySelectorAll('[name="bulk-student"]').forEach(c=>{if(c.value===sourceId)c.closest('label').remove();});
    if(source){
      modal.setAttribute('aria-label','نسخ المقدار لطلاب آخرين');modal.querySelector('h2').textContent='نسخ المقدار لطلاب آخرين';modal.querySelector('header p').textContent=`مقدار الطالب: ${sourceName}. حدّد الطلاب الذين تريد تطبيق الحفظ والمراجعة عليهم.`;
      modal.querySelector('.bulk-kind-label').hidden=true;modal.querySelector('#bulk-monthly-kind').value='both';modal.querySelectorAll('[data-bulk-section]').forEach(s=>s.remove());
      const summary=document.createElement('div');summary.className='monthly-copy-summary';summary.innerHTML=`<h3>المقدار الذي سيتم نسخه</h3>${[['memorization','الحفظ'],['revision','المراجعة']].map(([kind,label])=>`<p><strong>${label}:</strong> ${source[kind].none?'لا يوجد':esc(source[kind].text)}</p>`).join('')}`;modal.querySelector('.bulk-error').before(summary);
    }
    modal.querySelectorAll('[data-bulk-section=revision] input,[data-bulk-section=revision] select').forEach(f=>f.disabled=true);document.body.append(modal);modal.showModal();
    const close=()=>{modal.close();modal.remove();};modal.addEventListener('cancel',e=>{e.preventDefault();close();});modal.querySelector('[data-bulk-cancel]').onclick=close;
    let applying=false;
    modal.addEventListener('change',e=>{
      if(e.target.id==='bulk-monthly-kind'){const mode=e.target.value;modal.querySelectorAll('[data-bulk-section]').forEach(s=>{s.hidden=mode!=='both'&&mode!==s.dataset.bulkSection;s.querySelectorAll('input,select').forEach(f=>f.disabled=s.hidden);});}
      if(e.target.id==='bulk-monthly-all')modal.querySelectorAll('[name="bulk-student"]').forEach(c=>c.checked=e.target.checked);
      const count=modal.querySelectorAll('[name="bulk-student"]:checked').length,total=targets.length,all=modal.querySelector('#bulk-monthly-all');all.checked=count===total;all.indeterminate=count>0&&count<total;modal.querySelector('#bulk-selected-count').textContent=`${nStudents(count)} محددًا`;
      if(e.target.dataset.bulkRange?.endsWith('surah')){const side=e.target.dataset.bulkRange.split('_')[0];e.target.closest('[data-bulk-section]').querySelector(`[data-bulk-range="${side}_ayah"]`).max=SURAHS.find(s=>s.number===Number(e.target.value))?.verses||286;}
    });
    modal.querySelector('form').addEventListener('submit',async e=>{
      e.preventDefault();if(applying)return;
      const error=modal.querySelector('.bulk-error'),button=modal.querySelector('[type="submit"]'),mode=modal.querySelector('#bulk-monthly-kind').value,ids=[...modal.querySelectorAll('[name="bulk-student"]:checked')].map(c=>c.value),kinds=mode==='both'?['memorization','revision']:[mode],amounts={};error.textContent='';
      if(!source)for(const kind of kinds){const section=modal.querySelector(`[data-bulk-section="${kind}"]`),range=Object.fromEntries([...section.querySelectorAll('[data-bulk-range]')].map(f=>[f.dataset.bulkRange,f.value?Number(f.value):null]));amounts[kind]={none:false,text:monthlyRangeText(range),range};}
      let next;try{next=source?copyMonthlyAmounts([...monthlyRows.values()],sourceId,ids,rangeOpt()):applyMonthlyAmounts([...monthlyRows.values()],ids,amounts,rangeOpt());}catch(err){error.textContent=err.message;return;}
      applying=true;button.disabled=true;
      try{
        const existing=ids.some(id=>kinds.some(kind=>{const value=monthlyRows.get(id)[kind];return value.none||value.text?.trim()||Object.values(value.range||{}).some(v=>v!==null&&v!==undefined&&v!=='');}));
        if(existing&&!await confirm('استبدال المقدار المكتوب؟','بعض الطلاب المحددين لديهم بيانات في المقدار المختار. هل تريد استبدالها بالمقدار الجديد؟','نعم، تطبيق المقدار'))return;
        monthlyRows=new Map(next.map(r=>[r.student_id,r]));monthlyDirty=true;close();renderMonthly();notify(`تم تطبيق المقدار على ${nStudents(ids.length)}. راجع البطاقات ثم احفظ التقرير.`);root.querySelector('#monthly-progress')?.scrollIntoView({block:'nearest',behavior:'smooth'});
      }finally{applying=false;button.disabled=false;}
    });
  }
  root.addEventListener('click', async event => {
    const requestFilterButton=event.target.closest('[data-request-filter]');
    if(requestFilterButton&&admin&&!busy){captureRequestNotes();requestFilter=requestFilterButton.dataset.requestFilter;renderRosterRequests();return;}
    const bulkDecision=event.target.closest('[data-roster-bulk]');
    if(bulkDecision&&admin&&!busy&&!dialog.open){
      captureRequestNotes();
      const all=bulkDecision.dataset.rosterBulk==='approve-all',approve=bulkDecision.dataset.rosterBulk!=='reject-selected';
      const requests=rosterRequests.filter(r=>r.status==='pending'&&(all||selectedRequestIds.has(r.id))).map(r=>({...r,note:(requestNotes.get(r.id)||'').trim(),...transferDecision(r,requestTransfers.get(r.id)||'')}));
      if(!requests.length)return;
      const kinds=requests.reduce((counts,r)=>(counts[r.kind]=(counts[r.kind]||0)+1,counts),{});
      const summary=Object.entries(kinds).map(([kind,count])=>`${requestKind[kind]}: ${count}`).join('، ');
      if(!await confirm(approve?'الموافقة على الطلبات دفعة واحدة':'رفض الطلبات دفعة واحدة',`${approve?'ستتم الموافقة وتنفيذ':'سيتم رفض'} ${requests.length} طلبًا (${summary}). ${approve?'تُنفّذ الإضافة والحذف والاستعادة مع حفظ السجلات السابقة.':'لن تتغير قوائم الطلاب.'}`,approve?`الموافقة على ${requests.length} طلبًا`:`رفض ${requests.length} طلبًا`))return;
      await action(async()=>{
        updateRosterBulkControls();
        const outcome=await reviewRosterRequests(requests,approve,(id,decision,note,choice)=>repo.decideRosterRequest(id,decision,note,choice),(done,total)=>{
          const status=root.querySelector('.roster-bulk-result');if(status){status.hidden=false;status.textContent=`جارٍ مراجعة الطلبات: ${done} من ${total}…`;}
        });
        for(const id of outcome.succeeded){selectedRequestIds.delete(id);requestNotes.delete(id);requestTransfers.delete(id);}
        rosterBatchReport=`${approve?'تمت الموافقة على':'تم رفض'} ${outcome.succeeded.length} طلبًا.`;
        if(outcome.failed.length)rosterBatchReport+=` تعذّر تأكيد ${outcome.failed.length} طلب: `+outcome.failed.map(f=>`${f.name}: ${/[\u0600-\u06ff]/.test(f.error?.message||'')?f.error.message:errorText(f.error)}`).join('؛ ');
        if(outcome.uncertain)rosterBatchReport+=' توقفت الدفعة؛ راجع أحدث حالة للطلبات قبل إعادة المحاولة.';
        if(outcome.remaining.length)rosterBatchReport+=` لم تتم محاولة ${outcome.remaining.length} طلبًا متبقيًا.`;
        await loadContext();
        rosterDirty=[...requestNotes.values()].some(note=>note.trim());
        notify(rosterBatchReport,outcome.failed.length>0);
      });
      updateRosterBulkControls();return;
    }
    const requestDecision=event.target.closest('[data-roster-decision]');
    if(requestDecision&&admin&&!busy){
      const id=requestDecision.dataset.requestId,req=rosterRequests.find(r=>r.id===id),approve=requestDecision.dataset.rosterDecision==='approve';
      if(!req||req.status!=='pending')return;
      const card=requestDecision.closest('[data-roster-request]'),note=card.querySelector('[data-roster-note]').value.trim();
      const choice=approve?transferDecision(req,card.querySelector('[data-roster-transfer]')?.value||''):{};
      if(choice.missing){notify('اختر الحلقة الجديدة للطالب '+req.student_name+'، أو اختر «حذف فقط بدون نقل».',true);card.querySelector('[data-roster-transfer]')?.focus();return;}
      const target=choice.transferTo?teachers.find(t=>t.username===choice.transferTo):null;
      const approveText=target?`سيُنقل الطالب ${req.student_name} إلى حلقة ${target.full_name} (${target.class_name||''}). يبقى إنجازه السابق محفوظًا عند معلمه الحالي، ويعرض تقريره رحلته كاملة.`:`سيُنفّذ طلب ${requestKind[req.kind]} للطالب ${req.student_name} الآن، مع الحفاظ على التقارير السابقة.`;
      if(!await confirm(approve?(target?'الموافقة ونقل الطالب':'الموافقة وتنفيذ الطلب'):'رفض الطلب',approve?approveText:`سيُرفض طلب الطالب ${req.student_name} دون تغيير قائمة الحلقة.`))return;
      await action(async()=>{const saved=await repo.decideRosterRequest(id,approve,note,choice);if(saved?.id!==id||saved.status!==(approve?'approved':'rejected'))throw new Error('تعذر تأكيد القرار. حدّث قائمة الطلبات للمراجعة.');await loadContext();},approve?(choice.transferTo?'تمت الموافقة ونقل الطالب إلى الحلقة الجديدة.':'تمت الموافقة وتنفيذ الطلب في قائمة الحلقة.'):'تم رفض الطلب وإظهار القرار للمعلم.');return;
    }
    const meEdit=event.target.closest('[data-me-edit]');
    if(meEdit&&!busy&&view!=='monthlyProgress'){openMonthlyStudent(meEdit.dataset.meEdit);return;}
    const meFilter=event.target.closest('[data-me-filter]');
    if(meFilter&&!busy){monthlyStudentFilter=meFilter.dataset.meFilter;renderMonthly();return;}
    const monthlyFilter=event.target.closest('[data-monthly-filter]');
    if(monthlyFilter&&!busy){monthlyStudentFilter=monthlyFilter.dataset.monthlyFilter;renderMonthly();return;}
    const p2Card=event.target.closest('[data-monthly-student]');
    if(p2Card&&periodTwo()&&!busy&&!monthlyReadonly()){
      const id=p2Card.dataset.monthlyStudent,row=monthlyRows.get(id),c=continuations.get(id);
      if(event.target.closest('[data-p2-pick-revision]')){openSurahPicker({studentId:id});return;}
      if(event.target.closest('[data-p2-apply-all]')){if((row.revision.surahs||[]).length)await applyRevisionToAll(id,row.revision);return;}
      const choose=event.target.closest('[data-p2-choose]');
      if(choose){monthlyRows.set(id,{...row,memorization:startMemorization(c,choose.dataset.p2Choose)});markMonthlyChanged();renderMonthly();root.querySelector(`[data-monthly-student="${id}"] [data-p2-to="surah"]`)?.focus();return;}
      if(event.target.closest('[data-p2-change-start]')){
        const memorization=structuredClone(row.memorization);memorization.continuation={...memorization.continuation,source:'manual',reason:''};
        monthlyRows.set(id,{...row,memorization});markMonthlyChanged();renderMonthly();root.querySelector(`[data-monthly-student="${id}"] [data-p2-reason]`)?.focus();return;
      }
      if(event.target.closest('[data-p2-auto-start],[data-p2-restart]')){
        if(event.target.closest('[data-p2-restart]')&&!await confirm('إعادة إدخال الحفظ؟','سيُستبدل الحفظ المكتوب سابقًا ببداية تلقائية من آخر نقطة مسجّلة، ثم تكتب ما وصل إليه.','نعم، أعد الإدخال'))return;
        monthlyRows.set(id,{...row,memorization:c&&c.state!=='choose'?startMemorization(c):emptyMonthly(id).memorization});markMonthlyChanged();renderMonthly();return;
      }
    }
    const finishMonthly=event.target.closest('[data-finish-monthly]');
    if(finishMonthly&&!busy&&!monthlyReadonly()){
      const id=finishMonthly.dataset.finishMonthly;
      if(monthlyProblem(monthlyRows.get(id),rangeOpt())){notify('أكمل مقدار الحفظ والمراجعة للطالب أولًا، أو حدده غائبًا.',true);return;}
      await action(async()=>{
        if(!await refreshMonthlyRoster())return;
        if(monthlyReadonly())throw new Error('هذا الشهر مغلق من الإدارة؛ لا يمكن حفظ التقرير حتى إعادة فتحه.');
        const payload=monthlyStudentPayload(monthlyRows.values(),monthlyData.entries,id,rangeOpt());
        const version=monthlyData.report?.version||0;
        const saved=await repo.saveMonthly({p_teacher:teacherId,p_term:termId,p_month:month,p_rows:payload,p_version:version});
        if(!saved?.id || saved.version!==version+1)throw new Error('لم يصل تأكيد الحفظ. البيانات المدخلة ما زالت موجودة؛ حاول مرة أخرى.');
        monthlyData={...monthlyData,report:saved,entries:payload};
        monthlyDirty=monthlyHasChanges(monthlyRows.values(),payload);
        renderMonthly();notify('تم حفظ بيانات الطالب بنجاح ونقله إلى المكتملين.');
      },'');return;
    }
    const progressFilter = event.target.closest('[data-monthly-progress-filter]');
    if (progressFilter && monthlyReader) {
      const key = progressFilter.dataset.monthlyProgressFilter;
      monthlyTeacherFilter = monthlyTeacherFilter === key ? null : key;
      progressFilter.closest('.monthly-admin-summary').outerHTML = monthlyAdminSummary();
      root.querySelector(`[data-monthly-progress-filter="${key}"]`)?.focus({ preventScroll: true });
      if (monthlyTeacherFilter) root.querySelector('#monthly-teacher-heading')?.scrollIntoView({ block: 'nearest' });
      return;
    }
    if(event.target.closest('#toggle-parent-visible')&&admin&&!busy){
      const showing=!parentVisible(),label=monthLabel(month);
      let warning='';
      if(showing){const p=adminProgressSummary();if(p.remaining)warning=` ⚠️ تنبيه: ${p.remaining} من ${p.total} معلمًا لم يكملوا تقرير ${label} بعد (${p.partial} تقرير جزئي، ${p.pending} بلا تقرير). سيرى أولياء أمور طلابهم بيانات ناقصة أو لا يرون ${label}.`;}
      if(!await confirm(showing?`إظهار ${label} لأولياء الأمور؟`:`إخفاء ${label} عن أولياء الأمور؟`,(showing?`ستظهر ${label} في صفحة «تقرير ابني» لكل أولياء الأمور.`:`لن تظهر ${label} في صفحة «تقرير ابني» حتى تعيد إظهارها. البيانات المحفوظة لا تتغير.`)+warning))return;
      await action(async()=>{await repo.setMonthParentVisible(termId,month,showing);await refreshMonthlyRoster();},showing?`ظهر ${label} لأولياء الأمور.`:`أُخفي ${label} عن أولياء الأمور.`);return;
    }
    if(event.target.closest('#toggle-month-workflow')&&admin&&!busy){
      const opening=!monthOpen(),label=monthLabel(month),months=[month];
      let warning='';
      if(!opening&&monthlyOverviewMode()){const p=adminProgressSummary();if(p.remaining)warning=` تنبيه: ${p.remaining} من ${p.total} معلمًا لم يكملوا تقرير ${monthLabel(month)} بعد (${p.partial} تقرير جزئي، ${p.pending} بلا تقرير).`;}
      if(!await confirm(opening?`فتح ${label} لجميع المعلمين؟`:`إغلاق ${label} لجميع المعلمين؟`,(opening?'سيتمكن جميع المعلمين من إدخال التقارير وحفظها وتعديلها.':'سيتوقف حفظ وتعديل التقارير لجميع المعلمين، وتبقى البيانات المحفوظة متاحة للعرض.')+warning,opening?'نعم، فتح الفترة':warning?'نعم، أغلق رغم ذلك':'نعم، إغلاق الفترة'))return;
      await action(async()=>{for(const value of months)await repo.setMonthOpen(termId,value,opening);await refreshMonthlyRoster();},opening?`تم فتح ${label} لجميع المعلمين.`:`تم إغلاق ${label} لجميع المعلمين.`);return;
    }
    const monthlyTeacher=event.target.closest('[data-monthly-teacher]');
    if(monthlyTeacher&&monthlyReader&&!busy){teacherId=monthlyTeacher.dataset.monthlyTeacher;view=admin?'monthly':'monthlyReport';updateSelectors();await action(refreshMonthlyRoster,'');root.querySelector('.monthly-detail-title')?.scrollIntoView({block:'start',behavior:'smooth'});return;}
    if(event.target.closest('#print-monthly-overview')&&monthlyReader&&!busy){await action(async()=>{await refreshMonthlyRoster();openReport('monthly');},'');return;}
    if(event.target.closest('#refresh-monthly-roster')&&!busy){await action(refreshMonthlyRoster,'تم تحديث قائمة الطلاب مع الاحتفاظ بالبيانات المدخلة.');return;}
    const convertMonthly=event.target.closest('[data-monthly-convert]');
    if (convertMonthly && !busy && !monthlyReadonly()) {
      const id=convertMonthly.closest('[data-monthly-student]').dataset.monthlyStudent;
      const student=monthlyStudents().find(item=>item.id===id);
      if (student) openMonthlyRangeEditor(student,convertMonthly.dataset.monthlyConvert);
      return;
    }
    const copyRevision=event.target.closest('[data-copy-revision]');
    if(copyRevision&&!busy&&!monthlyReadonly()){
      const id=copyRevision.dataset.copyRevision,row=monthlyRows.get(id);let next;
      try{next=copyMemorizationToRevision(row,rangeOpt());}catch{notify('أكمل مقدار الحفظ أولًا، أو اختر «لا يوجد».');return;}
      const existing=row.revision.none||row.revision.text?.trim()||Object.values(row.revision.range||{}).some(v=>v!==null&&v!==undefined&&v!=='');
      if(existing&&!await confirm('استبدال مقدار المراجعة؟','المراجعة لهذا الطالب فيها بيانات. هل تريد استبدالها بنفس مقدار الحفظ؟','نعم، نسخ الحفظ'))return;
      monthlyRows.set(id,next);monthlyDirty=true;renderMonthly();
      root.querySelector(`[data-monthly-student="${id}"] [data-monthly-section="revision"]`)?.scrollIntoView({block:'nearest',behavior:'smooth'});
      notify('تم نسخ الحفظ إلى المراجعة. يمكنك تعديله ثم حفظ التقرير.');return;
    }
    const copyMonthly=event.target.closest('[data-copy-monthly]');if(copyMonthly&&!busy&&!monthlyReadonly()){openMonthlyBulk(copyMonthly.dataset.copyMonthly);return;}
    if(event.target.closest('#bulk-monthly')&&!busy&&!monthlyReadonly()){openMonthlyBulk();return;}
    if (event.target.closest('#toggle-khairkom-levels') && admin && !busy && selectedTerm()?.active) {
      const open = roundAccess.levels !== true;
      if (!await confirm(`${open?'فتح':'إغلاق'} استكمال مستوى التلاوة`,open?'السماح للمعلمين بتحديد مستوى تحسين التلاوة لمرشحيهم المحفوظين فقط، مع بقاء الترشيح الرابع مغلقًا؟':'إيقاف تحديد المستوى للمعلمين؟ تستطيع الإدارة تحديده في أي وقت.')) return;
      await action(async () => { roundAccess.levels = await repo.setKhairkomLevelsOpen(termId,open); renderKhairkom(); }, `تم ${open?'فتح':'إغلاق'} استكمال مستوى التلاوة.`);
      return;
    }
    const levelButton = event.target.closest('[data-kx-level]');
    if (levelButton && admin && !readOnly && !busy && selectedTerm()?.active) {
      const set = levelButton.dataset.kxLevel, sid = levelButton.dataset.nominationStudent;
      const row = reportData().rows.find(r => r.set_id === set && r.student_id === sid); if (!row) return;
      const student = reportData().students.find(s => s.id === sid), owner = reportData().teachers.find(t => t.username === row.teacher_username);
      const level = await openLevelDialog({ host: root, studentName: student?.full_name || 'طالب', subtitle: `${owner?.full_name || row.teacher_username} · ${student?.source_class || owner?.class_name || ''}`, current: row.recitation_level,
        save: async chosen => { const res = await repo.saveKhairkomLevels(termId, row.teacher_username, [{student_id: sid, level: chosen}]); if (res?.saved !== true) throw new Error('لم يصل تأكيد واضح للحفظ. حدّث البيانات للتحقق.'); } });
      if (level) {
        for (const data of [nominationReport, khairkomData]) for (const r of data?.rows || []) if (r.set_id === set && r.student_id === sid) r.recitation_level = level;
        renderKhairkom(); notify(`✓ حُفظ ${levelName(level)} للطالب ${student?.full_name || ''}.`);
      }
      return;
    }
    if (event.target.closest('#toggle-khairkom-round') && admin && !busy && selectedTerm()?.active) {
      const period = nominationPeriod, label = nominationRoundLabel(), open = !khairkomOpen();
      if (!await confirm(`${open?'فتح':'إغلاق'} ${label}`,open?'السماح للمعلمين بحفظ الترشيحات؟':'إيقاف الحفظ والتعديل مع استمرار استعراض الترشيحات؟')) return;
      await action(async () => {
        roundAccess[period] = await (period === 4 ? repo.setKhairkomFourthRoundOpen(termId,open) : period === 3 ? repo.setKhairkomThirdRoundOpen(termId,open) : repo.setKhairkomSecondMonthOpen(termId,open));
        renderKhairkom();
      }, `تم ${open?'فتح':'إغلاق'} ${label}.`);
      return;
    }
    if (event.target.closest('#refresh-khairkom') && nominationViewer && !busy) { await action(async()=>{roundAccess = await readRoundAccess(); nominationReport = await repo.khairkomReport(termId,nominationPeriod); renderKhairkom();},'تم تحديث الترشيحات من قاعدة البيانات.'); return; }
    const kx = event.target.closest('[data-khairkom-period-pick],[data-kx-teacher-filter],[data-kx-show-teacher],[data-kx-remind],[data-kx-tab],[data-kx-part]');
    if (kx && nominationViewer) {
      const d = kx.dataset;
      if (d.khairkomPeriodPick) { await switchNominationPeriod(Number(d.khairkomPeriodPick)); return; }
      if (d.kxTeacherFilter) { kxTeacherFilter = d.kxTeacherFilter; renderKhairkom(); return; }
      if (d.kxTab) { kxTab = d.kxTab; renderKhairkom(); return; }
      if (d.kxPart) { const part = Number(d.kxPart); nominationFilters = {...nominationFilters, parts: nominationFilters.parts.includes(part) ? nominationFilters.parts.filter(p => p !== part) : [...nominationFilters.parts, part]}; renderKhairkom(); return; }
      if (d.kxShowTeacher) {
        const showing = nominationFilters.teacher !== d.kxShowTeacher;
        nominationFilters = {...nominationFilters, teacher: showing ? d.kxShowTeacher : ''};
        renderKhairkom();
        const list = content.querySelector('[data-fold="khairkom-list"]');
        if (showing && list) { list.open = true; list.scrollIntoView({behavior:'smooth', block:'start'}); }
        return;
      }
      if (d.kxRemind && admin) {
        const row = teachers.find(t => t.username === d.kxRemind);
        if (row) openWhatsappMessage(row.username, [], reminderText({ name: row.full_name, ring: row.ring_name || row.class_name, round: nominationRoundLabel() }));
        return;
      }
    }
    if (event.target.closest('#reset-nomination-filters') && nominationViewer) { nominationFilters = {parts:[],mode:'all',teacher:'',className:''}; renderKhairkom(); return; }
    if (event.target.closest('#add-supervised-nominee') && nominationAdder && !busy) {
      const targetTerm = termId;
      await action(async()=>{
        const candidates = await repo.khairkomCandidates(targetTerm,nominationPeriod);
        if (targetTerm !== termId) return;
        const modal = document.createElement('dialog'); modal.className = 'nomination-add-dialog';
        modal.innerHTML = `<form id="supervised-nominee-form"><p class="section-kicker khairkom-text">ترشيحات جمعية خيركم</p><h2>إضافة طالب جديد للترشيحات</h2><label>طريقة إضافة الطالب<select name="method"><option value="existing">اختيار من طلاب الحلقات</option><option value="manual">كتابة اسم الطالب يدويًا</option></select></label><label data-existing>اختر الطالب<select name="student"><option value="">اختر الطالب…</option>${candidates.map(s=>`<option value="${esc(s.id)}">${esc(s.full_name)} · ${esc(s.source_class || reportData().teachers.find(t=>t.username===s.teacher_username)?.class_name || '')}</option>`).join('')}</select></label><div data-manual hidden><label>اسم الطالب<input name="full_name" maxlength="150" placeholder="اكتب الاسم كاملًا"></label><label>الفصل (اختياري)<input name="class_name" maxlength="100" placeholder="مثال: 4/A"></label></div><label>رقم هوية الطالب<input name="identity" inputmode="numeric" dir="ltr" maxlength="24" placeholder="رقم هوية الطالب"></label>${nominationTypeSelect('name="nomination_type"','memorization')}<fieldset><legend>أجزاء الاختبار · اختر جزءًا أو أكثر</legend><div class="nomination-part-grid">${testPartOptions(nominationPeriod).map(part=>`<label><input type="checkbox" name="parts" value="${part}"><span>${part===31?testPartLabel(part):part}</span></label>`).join('')}</div></fieldset><p class="nomination-form-error" role="alert"></p><div class="nomination-modal-actions"><button class="light-button" type="button" data-cancel-nomination>إلغاء</button><button class="solid-button" type="submit">حفظ الطالب في الترشيحات</button></div></form>`;
        root.append(modal);
        bindNominationType(modal.querySelector('form'));
        modal.addEventListener('change',e=>{if(e.target.name==='method'){const manual=e.target.value==='manual';modal.querySelector('[data-existing]').hidden=manual;modal.querySelector('[data-manual]').hidden=!manual;}});
        modal.showModal();
        try {
          await new Promise(resolve=>{
            modal.addEventListener('cancel',e=>{if(modal.querySelector('[type="submit"]').disabled)e.preventDefault();else resolve();});
            modal.querySelector('[data-cancel-nomination]').addEventListener('click',()=>resolve(),{once:true});
            modal.querySelector('form').addEventListener('submit',async e=>{
              e.preventDefault(); e.stopPropagation();
              const form=new FormData(e.target), manual=form.get('method')==='manual', identity=normalizeIdentityNumber(form.get('identity')), parts=form.getAll('parts').map(Number), name=String(form.get('full_name')||'').trim();
              const error=modal.querySelector('.nomination-form-error');
              if(manual ? name.length<3 : !form.get('student')) {error.textContent=manual?'اكتب اسم الطالب كاملًا (٣ أحرف على الأقل).':'اختر الطالب من القائمة.';return;}
              if(!validIdentityNumber(identity)) {error.textContent='أدخل رقم هوية صحيحًا من ٦ إلى ٢٠ رقمًا.';return;}
              if(form.get('nomination_type')!=='recitation'&&!validTestParts(parts,nominationPeriod)) {error.textContent='اختر جزءًا واحدًا على الأقل للاختبار.';return;}
              const save=modal.querySelector('[type="submit"]'), cancel=modal.querySelector('[data-cancel-nomination]');
              save.disabled=true;cancel.disabled=true;save.textContent='جارٍ الحفظ…';
              const preventCancel=e=>e.preventDefault(); modal.addEventListener('cancel',preventCancel);
              try {
                await repo.addKhairkomNomination({p_period:nominationPeriod,p_term:targetTerm,p_student:manual?null:form.get('student'),p_name:manual?name:null,p_class:manual?String(form.get('class_name')||'').trim():null,p_identity:identity,p_parts:parts});
                nominationFilters={parts:[],mode:'all',teacher:'',className:''};
                await loadContext(); notify('تمت إضافة الطالب إلى الترشيحات والتقرير.');resolve();
              } catch(err) {error.textContent=errorText(err);} finally {modal.removeEventListener('cancel',preventCancel);save.disabled=false;cancel.disabled=false;save.textContent='حفظ الطالب في الترشيحات';}
            });
          });
        } finally {modal.close();modal.remove();}
      },''); return;
    }
    const identityButton = event.target.closest('[data-edit-nomination]');
    if (identityButton && identityEditor && !busy) {
      const row = reportData().rows.find(r=>r.set_id===identityButton.dataset.editNomination && r.student_id===identityButton.dataset.nominationStudent);
      const student = reportData().students.find(s=>s.id===row?.student_id);
      if (!row) return;
      const version = reportData().sets.find(s=>s.id===row.set_id)?.version;
      await action(async()=>{
        const modal = document.createElement('dialog'); modal.className = 'nomination-add-dialog';
        modal.innerHTML = `<form><p class="section-kicker khairkom-text">ترشيحات جمعية خيركم</p><h2>تعديل بيانات المرشح</h2><label>اسم الطالب<input name="full_name" maxlength="150" required value="${esc(student?.full_name || '')}"></label><p>تعديل الاسم يخص تقرير الترشيحات فقط؛ تظل قائمة الحلقة والتقييمات كما هي.</p><label>رقم هوية الطالب<input name="identity" dir="ltr" inputmode="numeric" maxlength="24" value="${esc(row.identity_number || '')}"></label>${nominationTypeSelect('name="nomination_type"',nominationType(nominationPeriod,row.test_parts))}<fieldset><legend>أجزاء الاختبار · اختر جزءًا أو أكثر</legend><div class="nomination-part-grid">${testPartOptions(nominationPeriod).map(part=>`<label><input type="checkbox" name="parts" value="${part}" ${(row.test_parts||[]).includes(part)?'checked':''}><span>${part===31?testPartLabel(part):part}</span></label>`).join('')}</div></fieldset><p class="nomination-form-error" role="alert"></p><div class="nomination-modal-actions"><button class="light-button" type="button" data-cancel-nomination>إلغاء</button><button class="solid-button" type="submit">حفظ تعديلات المرشح</button></div></form>`;
        root.append(modal);bindNominationType(modal.querySelector('form'));modal.showModal();
        try {
          await new Promise(resolve=>{
            modal.addEventListener('cancel',e=>{if(modal.querySelector('[type="submit"]').disabled)e.preventDefault();else resolve();});
            modal.querySelector('[data-cancel-nomination]').addEventListener('click',()=>resolve(),{once:true});
            modal.querySelector('form').addEventListener('submit',async e=>{
              e.preventDefault();e.stopPropagation();
              const form=new FormData(e.target), name=String(form.get('full_name')||'').trim(), identity=normalizeIdentityNumber(form.get('identity')), parts=form.getAll('parts').map(Number), error=modal.querySelector('.nomination-form-error');
              if(name.length<3){error.textContent='اكتب اسم الطالب كاملًا (٣ أحرف على الأقل).';return;}
              if(!validIdentityNumber(identity)){error.textContent='أدخل رقم هوية صحيحًا من ٦ إلى ٢٠ رقمًا.';return;}
              if(form.get('nomination_type')!=='recitation'&&!validTestParts(parts,nominationPeriod)){error.textContent='اختر جزءًا واحدًا على الأقل للاختبار.';return;}
              const save=modal.querySelector('[type="submit"]'),cancel=modal.querySelector('[data-cancel-nomination]');
              save.disabled=true;cancel.disabled=true;save.textContent='جارٍ الحفظ…';error.textContent='';
              try {
                const args={p_set:row.set_id,p_student:row.student_id,p_name:name,p_identity:identity,p_parts:parts,p_version:version};
                const saved=await repo.updateKhairkomNominee(args);
                nominationReport=applyEditedNominee(reportData(),saved,args);renderKhairkom();notify('تم حفظ بيانات الترشيح.');resolve();
              } catch(err){error.textContent=errorText(err);} finally{save.disabled=false;cancel.disabled=false;save.textContent='حفظ تعديلات المرشح';}
            });
          });
        } finally {modal.close();modal.remove();}
      },'');return;
    }
    const progressCard = event.target.closest('[data-progress-focus]');
    if (progressCard && admin && !busy) { progressFocus = progressCard.dataset.progressFocus; progressDetailsOpen = true; renderReports(); root.querySelector('#progress-details')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
    if (event.target.closest('#toggle-week-workflow') && admin && !busy && termId && week) {
      const nextOpen = !weekOpen(week);
      await action(async () => { await repo.setWeekOpen(termId, week, nextOpen); await loadContext(); }, nextOpen ? 'تم فتح الأسبوع لجميع المعلمين.' : 'تم إغلاق الأسبوع أمام جميع المعلمين.');
      return;
    }
    if (event.target.closest('#report-close')) { closeReport(); return; }
    if (event.target.closest('#report-paper') && sheets) { window.print(); return; }
    if (event.target.closest('#report-print') && !reportPreview.hidden) {
      if (!sheets) { await document.fonts.ready; window.print(); return; }
      const button = event.target.closest('#report-print');
      if (button.disabled) return;
      button.disabled = true; button.textContent = 'جارٍ تجهيز PDF…';
      try { await downloadSheets(sheets, (page, all) => { if (all > 1) button.textContent = `جارٍ تجهيز صفحة ${page} من ${all}…`; }); }
      catch (error) { notify(errorText(error), true); }
      finally { button.disabled = false; button.textContent = 'تحميل PDF'; }
      return;
    }
    if (event.target.closest('#preview-teacher-progress') && admin && !busy && termId && week) {
      const reportTerm = selectedTerm(), reportWeek = week;
      const button = event.target.closest('#preview-teacher-progress');
      busy = true; button.disabled = true; button.textContent = 'جارٍ جلب أحدث حالة للمعلمين…';
      try {
        const snapshot = await repo.teacherProgress(reportTerm.id, reportWeek);
        if (termId !== reportTerm.id || week !== reportWeek) return;
        const progress = summarizeTeacherProgress(snapshot.teachers, snapshot.reviews, snapshot.champions, snapshot.nominations.rows, reportWeek, weekNumber(reportTerm, termWeeks(reportTerm).indexOf(reportWeek)));
        teachers = snapshot.teachers;
        overview = { ...overview, reviews: [...(overview?.reviews || []).filter(row => row.week_start !== reportWeek), ...snapshot.reviews] };
        champions = snapshot.champions;
        khairkomData = snapshot.nominations;
        renderReports();
        openReport('progress', false, progress);
      } catch (error) { notify(errorText(error), true); }
      finally { busy = false; button.disabled = false; }
      return;
    }
    if (event.target.closest('#preview-weekly-all') && admin) { openReport('weekly'); return; }
    if (event.target.closest('#preview-khairkom-teachers') && admin && nominationPeriod !== 1 && !busy) {
      const reportTerm = selectedTerm();
      await action(async () => {
        const snapshot = await repo.khairkomReport(reportTerm.id,nominationPeriod);
        const { khairkomTeachersMarkup } = await import('./khairkom-teachers-report.mjs?v=sheets1');
        await showReportMarkup(khairkomTeachersMarkup({term:reportTerm,snapshot,roundLabel:nominationRoundLabel()}));
      },'');
      return;
    }
    if (event.target.closest('#print-khairkom') && nominationViewer && !busy) { await action(async()=>{nominationReport = await repo.khairkomReport(termId,nominationPeriod); renderKhairkom(); openReport('khairkom');},''); return; }
    if (event.target.closest('#preview-champions, #download-champions') && manager && !busy && termId && week) {
      const reportTerm = termId, reportWeek = week;
      const button = event.target.closest('#preview-champions, #download-champions'), label = button.innerHTML;
      busy = true; button.disabled = true; button.textContent = 'جارٍ جلب أحدث فرسان الأسبوع…';
      try {
        const latest = await repo.champions(reportTerm, reportWeek);
        if (termId !== reportTerm || week !== reportWeek) return;
        champions = latest;
        if (view === 'reports') renderReports();
        if (view === 'champions') renderChampions();
        openReport('champions');
      } catch (error) { notify(errorText(error), true); }
      finally { busy = false; button.disabled = false; button.innerHTML = label; }
      return;
    }
    const addPart = event.target.closest('[data-khairkom-add-part]');
    if (addPart && !admin && !busy && selectedTerm()?.active && khairkomOpen()) {
      const card = addPart.closest('[data-khairkom-student]'), id = card.dataset.khairkomStudent;
      const selected = Number(card.querySelector('[data-khairkom-part-select]').value);
      if (!selected) { notify('اختر رقم الجزء أولًا.', true); return; }
      const parts = nominatedStudents.get(id);
      if (!parts) return;
      if (parts.includes(selected)) { notify('هذا الجزء مضاف بالفعل للطالب.', true); return; }
      parts.push(selected); updateKhairkomParts(card);
      card.querySelector('[data-khairkom-part-select]').value = '';
      return;
    }
    const removePart = event.target.closest('[data-khairkom-remove-part]');
    if (removePart && !admin && !busy && selectedTerm()?.active && khairkomOpen()) {
      const card = removePart.closest('[data-khairkom-student]'), id = card.dataset.khairkomStudent;
      nominatedStudents.set(id, (nominatedStudents.get(id) || []).filter(part => part !== Number(removePart.dataset.khairkomRemovePart)));
      updateKhairkomParts(card); return;
    }
    if (event.target.closest('#save-khairkom') && !admin && !busy && khairkomOpen()) {
      // Read the displayed input too: mobile keyboards/autofill may delay input events.
      const chosen = [...nominatedStudents].map(([student_id, test_parts]) => ({ student_id, test_parts: nominationTypes.get(student_id)==='recitation' ? [] : [...test_parts].sort((a,b)=>a-b), ...(openRound(nominationPeriod) ? {nomination_type:nominationTypes.get(student_id) || 'memorization'} : {}), identity_number: normalizeIdentityNumber(root.querySelector(`[data-khairkom-student="${student_id}"] [data-khairkom-identity]`)?.value ?? identityNumbers.get(student_id)) }));
      const missing = chosen.filter(row => row.nomination_type!=='recitation' && !validTestParts(row.test_parts,nominationPeriod));
      const invalidIds = chosen.filter(row => !validIdentityNumber(row.identity_number));
      root.querySelectorAll('.khairkom-student').forEach(card => card.classList.remove('needs-attention'));
      if (missing.length) {
        missing.forEach(row => root.querySelector(`[data-khairkom-student="${row.student_id}"]`)?.classList.add('needs-attention'));
        root.querySelector(`[data-khairkom-student="${missing[0].student_id}"] [data-khairkom-part-select]`)?.focus();
        notify('حدد جزء الاختبار للطالب: ' + missing.map(row => context.students.find(student => student.id === row.student_id)?.full_name).join('، '), true); return;
      }
      if (invalidIds.length) {
        invalidIds.forEach(row => root.querySelector(`[data-khairkom-student="${row.student_id}"]`)?.classList.add('needs-attention'));
        root.querySelector(`[data-khairkom-student="${invalidIds[0].student_id}"] [data-khairkom-identity]`)?.focus();
        notify('اكتب رقم هوية صحيحًا للطالب: ' + invalidIds.map(row => context.students.find(student => student.id === row.student_id)?.full_name).join('، '), true); return;
      }
      const saveButton=root.querySelector('#save-khairkom'), saveStatus=root.querySelector('#khairkom-save-state'), originalLabel=saveButton.textContent;
      saveButton.disabled=true;saveButton.textContent='جارٍ حفظ الترشيحات…';saveStatus.classList.remove('save-error');saveStatus.textContent='جارٍ إرسال الترشيحات؛ انتظر تأكيد الحفظ.';
      await action(async()=>{
        try {
          const saved=await repo.saveKhairkom({p_period:nominationPeriod,p_teacher:teacherId,p_term:termId,p_rows:chosen,p_version:khairkomData.sets.find(row=>row.teacher_username===teacherId)?.version||0});
          khairkomData=applySavedNominations(khairkomData,saved,teacherId,termId,chosen);
          if(nominationReport){nominationReport=applySavedNominations(nominationReport,saved,teacherId,termId,chosen);nominationReport.students=[...new Map([...nominationReport.students,...context.students].map(s=>[s.id,s])).values()];}
          loadNomineeDraft(khairkomData,nominationPeriod);
          nominationDirty=false;nominationSaveReceipt={teacher:teacherId,term:termId,count:chosen.length};renderKhairkom();
          content.querySelector('.khairkom-save-confirmation')?.scrollIntoView({block:'nearest',behavior:'smooth'});
        } catch(error) {saveStatus.textContent=errorText(error)+' البيانات المدخلة ما زالت موجودة.';saveStatus.classList.add('save-error');throw error;}
        finally {if(saveButton.isConnected){saveButton.disabled=false;saveButton.textContent=originalLabel;}}
      },'تم حفظ الترشيحات وظهرت في تقرير الإدارة.'); return;
    }
    if (event.target.closest('#print-monthly')) {
      if(monthlyReader&&monthlyOverviewMode()){await action(async()=>{await refreshMonthlyRoster();openReport('monthly',true);},'');return;}
      const printable = root.querySelector('.print-only');
      if (printable) printable.innerHTML = monthlyTable();
      window.print(); return;
    }
    if (event.target.closest('#save-monthly') && !busy && !monthlyReadonly()) {
      let refreshed=false;await action(async()=>{refreshed=await refreshMonthlyRoster();});if(!refreshed)return;if(monthlyReadonly()){notify('هذا الشهر مغلق من الإدارة؛ لا يمكن حفظ التقرير حتى إعادة فتحه.',true);return;}
      const students = monthlyStudents();
      const focusMonthlyStudent = student => {
        monthlyStudentFilter = 'pending';
        renderMonthly();
        const card = root.querySelector(`[data-monthly-student="${student.id}"]`);
        card?.classList.add('needs-attention');
        card?.scrollIntoView({block:'center'});
      };
      const invalid = students.find(student => monthlyDraftProblem(monthlyRows.get(student.id)));
      if (invalid) {
        focusMonthlyStudent(invalid);
        const field = monthlyDraftProblem(monthlyRows.get(invalid.id));
        notify(`راجع خانة ${field} للطالب ${invalid.full_name} قبل الحفظ.`, true);
        return;
      }
      const missing = students.filter(student => monthlyProblem(monthlyRows.get(student.id),rangeOpt()));
      root.querySelectorAll('.needs-attention').forEach(card => card.classList.remove('needs-attention'));
      if (dialog.open) return;
      if (missing.length) {
        const first = missing[0];
        const field = monthlyProblem(monthlyRows.get(first.id),rangeOpt());
        const message = `باقي ${missing.length} من الطلاب. أول طالب يحتاج استكمال خانة ${field} هو ${first.full_name}. يمكنك حفظ المدخلات الآن كمسودة.`;
        if (!await confirm('بعض الطلاب يحتاجون استكمال البيانات', message, 'حفظ مسودة')) {
          focusMonthlyStudent(first);
          return;
        }
      }
      const saveButton=root.querySelector('#save-monthly'),saveStatus=root.querySelector('#monthly-save-state'),originalLabel=saveButton.textContent;
      saveButton.disabled=true;saveButton.textContent='جارٍ حفظ التقرير…';saveStatus.classList.remove('save-error');saveStatus.textContent='جارٍ الحفظ؛ انتظر رسالة التأكيد.';
      await action(async () => {
        try {
          const saved=await repo.saveMonthly({p_teacher:teacherId,p_term:termId,p_month:month,p_rows:[...monthlyRows.values()],p_version:monthlyData.report?.version || 0});
          monthlyData={...monthlyData,report:saved,entries:structuredClone([...monthlyRows.values()])};monthlyDirty=false;renderMonthly();
          const message = saved.status==='complete' ? 'تم حفظ التقرير الشهري مكتملًا وتحديثه عند الإدارة.' : 'تم حفظ التقرير كمسودة. يمكنك العودة لاحقًا لاستكماله.';
          root.querySelector('#monthly-save-state').textContent=message;
          notify(message);
        } catch(error) {saveStatus.textContent=errorText(error)+' البيانات المدخلة ما زالت موجودة.';saveStatus.classList.add('save-error');throw error;}
        finally {if(saveButton.isConnected){saveButton.disabled=false;saveButton.textContent=originalLabel;}}
      }); return;
    }
    const edit = event.target.closest('[data-edit-student]');
    if (edit && canManageRoster() && !busy) { if(rosterDirty&&!await mayLeave())return; rosterDirty=false; editingStudent=edit.dataset.editStudent; renderSetup(); root.querySelector('#student-edit-form input').focus(); return; }
    const archive = event.target.closest('[data-archive-student]');
    if (archive && canManageRoster() && !busy) {
      if(rosterDirty&&!await mayLeave())return;
      const student=context.students.find(row=>row.id===archive.dataset.archiveStudent);
      if (!student) return;
      let why=null;
      if (!admin && student.active) { why=await askRemovalReason(root,student.full_name); if(!why) return; }
      else if (!await confirm(admin?(student.active?'أرشفة الطالب':'استعادة الطالب'):'إرسال طلب استعادة',admin?'ستُحدّث قائمة الطلاب مع الحفاظ على التقارير السابقة.':'لن تتغير حالة الطالب الآن. يُنفّذ الطلب بعد موافقة الإدارة فقط.')) return;
      await action(async()=>{
        if(admin) await writeStudent(student,student.full_name,!student.active);
        else {const req=await repo.requestRosterStatus(student.id,!student.active,why?.reason||null,why?.note||'');if(!req?.id||req.status!=='pending'||req.student_id!==student.id)throw new Error('تعذر تأكيد إرسال الطلب. حدّث القائمة للمراجعة.');}
        editingStudent='';await loadContext();
      },admin?'تم تحديث قائمة الطلاب.':'تم إرسال الطلب للإدارة. الطالب باقٍ في حالته الحالية حتى الموافقة.');return;
    }
    const historyWeek = event.target.closest('[data-teacher-week]');
    if (historyWeek && !admin && !busy) {
      if (!await mayLeave()) return;
      week = historyWeek.dataset.teacherWeek; view = 'home'; updateSelectors(); await loadContext();
      root.querySelector('#teacher-home')?.scrollIntoView({block:'start',behavior:'smooth'}); return;
    }
    const nav = event.target.closest('[data-view]');
    if (nav && !busy) { await openView(nav.dataset.view); return; }
    const chip = event.target.closest('[data-score]');
    if (chip && !readonly() && !busy) {
      const card = chip.closest('[data-student]'), row = scores.get(card.dataset.student);
      row[chip.dataset.score] = Number(chip.dataset.point); dirty = true;
      if (validateScores(row, true)) card.classList.remove('needs-attention');
      chip.parentElement.querySelectorAll('button').forEach(button => button.setAttribute('aria-pressed', button === chip ? 'true' : 'false'));
      const total = scoreTotal(row); card.querySelector('.total-badge').innerHTML = `${total === null ? '—' : total}<small>/ ١٢</small>`; updateProgress(); return;
    }
    const switchTeacher = event.target.closest('[data-switch-teacher]');
    if (switchTeacher && admin && !busy && teachers.some(row => row.username === switchTeacher.dataset.switchTeacher)) { if (!await mayLeave()) return; teacherId = switchTeacher.dataset.switchTeacher; updateSelectors(); await loadContext(); content.querySelector('[data-cc-notice]')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); notify(`تم فتح سجل ${teacher().full_name}.`); return; }
    const report = event.target.closest('[data-teacher-report]');
    if (report && !busy) { if (!await mayLeave()) return; teacherId = report.dataset.teacherReport; view = 'evaluation'; updateSelectors(); await loadContext(); return; }
    const id = event.target.closest('button')?.id;
    if (admin && ['submit-week','save-knight','save-honors'].includes(id)) return;
    if (id === 'cancel-student-edit' && canManageRoster()) { if(rosterDirty&&!await mayLeave())return; rosterDirty=false; editingStudent=''; renderSetup(); return; }
    if (id === 'edit-saved-week' && canEditSavedWeek() && !busy) { weeklyEditing=true; renderEvaluation(); updateTeacherSaveState(); return; }
    if (id === 'cancel-week-edit' && weeklyEditing && !busy) { if(!await mayLeave())return; loadScores(); renderEvaluation(); updateTeacherSaveState(); return; }
    if (id === 'submit-week' && !readonly() && !busy && weekOpen(week)) {
      const rows = [...scores.values()], missing = weekStudents().filter(student => !validateScores(scores.get(student.id), true));
      root.querySelectorAll('.needs-attention').forEach(card => card.classList.remove('needs-attention'));
      if (!rows.length) { notify('لا يوجد طلاب لتقييمهم.', true); return; }
      if (missing.length) {
        const details = missing.map(student => `${student.full_name} (${SCORE_FIELDS.filter(field => scores.get(student.id)[field.key] === null).map(field => field.label).join('، ')})`);
        missing.forEach(student => root.querySelector(`[data-student="${student.id}"]`)?.classList.add('needs-attention'));
        root.querySelector(`[data-student="${missing[0].id}"] button`)?.focus();
        notify('لم يكتمل التقييم: ' + details.join('؛ '), true); return;
      }
      if (!await confirm(weeklyEditing?'حفظ تعديلات التقييم':'حفظ تقييم الحلقة', weeklyEditing?'ستُحدّث نقاط الطلاب مع الاحتفاظ بفارس الأسبوع وبقاء التقييم معتمدًا.':'سيُحفظ تقييم جميع الطلاب ويُعتمد الأسبوع. يمكنك تعديل النقاط لاحقًا ما دام الأسبوع مفتوحًا من الإدارة.')) return;
      await action(async () => { await repo.saveWeek({ p_teacher: teacherId, p_term: termId, p_week: week, p_rows: rows, p_submit: true, p_version: review()?.version || 0 }); dirty = false; await loadContext(); }, weeklyEditing?'تم حفظ تعديلات التقييم مع الاحتفاظ بفارس الأسبوع.':'تم حفظ تقييم جميع الطلاب. يمكنك تعديل النقاط ما دام الأسبوع مفتوحًا.');
    }
    if (id === 'print-admin-report' && admin) { openReport('weekly', true); return; }
    if (id === 'save-knight' && weekOpen(week)) await action(async () => { await repo.knight({ p_teacher: teacherId, p_term: termId, p_week: week, p_student: chosenKnight, p_note: root.querySelector('#knight-note').value.trim(), p_version: review()?.version || 0 }); await loadContext(); }, 'تم حفظ فارس الأسبوع وإظهاره للإدارة.');
    if (id === 'save-honors') await action(async () => { await repo.honors({ p_teacher: teacherId, p_term: termId, p_students: [...selectedHonors], p_note: root.querySelector('#honor-note').value.trim() }); honorDirty = false; await loadContext(); }, 'تم حفظ قائمة التكريم الفصلي.');
    if (id === 'reopen-week' && await confirm('إعادة فتح التقييم', 'سيصبح الأسبوع مسودة لتعديل النقاط، مع الاحتفاظ باختيار فارس الأسبوع.')) await action(async () => { await repo.reopen({ p_review: review().id, p_version: review().version }); await loadContext(); }, 'تمت إعادة فتح التقييم للتعديل.');
    if (id === 'refresh-dashboard' && !busy && await mayLeave()) await action(async () => {
      terms = await repo.terms();
      if (manager) { teachers = await repo.teachers(); teacherId ||= teachers[0]?.username || ''; }
      if (!terms.some(term => term.id === termId)) { termId = terms.find(term => term.active)?.id || terms[0]?.id || ''; const weeks = selectedTerm() ? termWeeks(selectedTerm()) : []; week = weeks.filter(day => day <= today()).at(-1) || weeks[0] || ''; }
      updateSelectors(); await loadContext();
    }, 'تم تحديث البيانات.');
    if (id === 'dashboard-logout' && !busy && await mayLeave()) {
      if ((weeklyNarrative?.hasUnsaved() || nimrBoard?.hasUnsaved()) && !await confirm('مسودة تقرير لم تُحفظ','هل تريد تسجيل الخروج قبل حفظ التقرير الأسبوعي؟')) return;
      try { await onLogout(); teardown(); }
      catch (error) { notify(errorText(error), true); }
    }
    if ((id === 'open-own-ring' || id === 'return-admin') && (ownRing || adminReturn) && !busy) {
      if (!await mayLeave()) return;
      if ((studentLevels.hasUnsaved() || weeklyNarrative?.hasUnsaved() || nimrBoard?.hasUnsaved()) && !await confirm('تغييرات لم تُحفظ', 'هل تريد الانتقال وترك التغييرات غير المحفوظة؟')) return;
      const button = event.target.closest('button'), label = button.textContent;
      busy = true; button.disabled = true; button.textContent = id === 'open-own-ring' ? 'جارٍ فتح حلقتك…' : 'جارٍ فتح لوحة الإدارة…';
      try { await (id === 'open-own-ring' ? onSwitchToOwnRing() : onReturnToAdmin()); }
      catch (error) { busy = false; button.disabled = false; button.textContent = label; notify(error?.message || errorText(error), true); }
      return;
    }
    if (id === 'exit-acting' && acting && !busy) {
      if (!await mayLeave()) return;
      if ((studentLevels.hasUnsaved() || (weeklyNarrative?.hasUnsaved() || nimrBoard?.hasUnsaved())) && !await confirm('تغييرات لم تُحفظ', 'هل تريد العودة للوحة الإدارة وترك التغييرات غير المحفوظة؟')) return;
      teardown(); await onExitActing?.(); return;
    }
  });
  root.addEventListener('change', async event => {
    if(event.target.hasAttribute('data-khairkom-period')){
      const control=event.target;
      if(!await switchNominationPeriod(Number(control.value)))control.value=String(nominationPeriod);
      return;
    }

    if(admin&&event.target.matches('[data-select-request],[data-select-visible-requests]')){
      if(!busy){
        if(event.target.hasAttribute('data-select-visible-requests')){
          for(const req of rosterRequests.filter(r=>r.status==='pending'&&(requestFilter==='all'||requestFilter==='pending'))){if(event.target.checked)selectedRequestIds.add(req.id);else selectedRequestIds.delete(req.id);}
        }else{const id=event.target.dataset.selectRequest;if(event.target.checked)selectedRequestIds.add(id);else selectedRequestIds.delete(id);}
      }
      updateRosterBulkControls();return;
    }
    if(event.target.id==='monthly-report-teacher'&&monthlyReader&&!busy){teacherId=event.target.value;await action(refreshMonthlyRoster,'');return;}
    if (event.target.id === 'knight-student' && !admin && !busy && weekOpen(week)) { chosenKnight = event.target.value; knightDirty = true; root.querySelector('#save-knight').disabled = !chosenKnight || week > today() || !selectedTerm()?.active || !weekOpen(week); return; }
    if (event.target.hasAttribute('data-nomination-filter') && nominationViewer && !busy) {
      const field = event.target.dataset.nominationFilter;
      nominationFilters[field] = field === 'parts' ? Array.from(event.target.selectedOptions).map(o=>Number(o.value)) : event.target.value;
      renderKhairkom(); return;
    }
    if (busy) return;
    if (event.target.hasAttribute('data-khairkom-type') && !admin && khairkomOpen()) {
      const card = event.target.closest('[data-khairkom-student]');
      nominationTypes.set(card.dataset.khairkomStudent,event.target.value);
      card.querySelector('[data-khairkom-parts]').hidden = event.target.value === 'recitation';
      updateKhairkomParts(card);
      return;
    }
    if (event.target.hasAttribute('data-khairkom-choice') && !admin && khairkomOpen()) {
      const card=event.target.closest('[data-khairkom-student]'), studentId=card.dataset.khairkomStudent;
      if (event.target.checked) { nominatedStudents.set(studentId,[]); identityNumbers.set(studentId,''); }
      else { nominatedStudents.delete(studentId); identityNumbers.delete(studentId); }
      nominationTypes.delete(studentId);
      const type = card.querySelector('[data-khairkom-type]');
      if (type) { type.value='memorization'; type.disabled=!event.target.checked; }
      card.querySelector('[data-khairkom-parts]').hidden=false;
      card.classList.toggle('chosen',event.target.checked);
      card.querySelector('[data-khairkom-part-select]').disabled=!event.target.checked;
      card.querySelector('[data-khairkom-add-part]').disabled=!event.target.checked;
      card.querySelector('[data-khairkom-identity]').disabled=!event.target.checked;
      card.querySelector('[data-khairkom-identity]').value='';
      card.querySelector('small').textContent=`${context.students.find(student=>student.id===studentId)?.source_class || teacher().class_name} · ${event.target.checked?'✓ مرشح لجمعية خيركم':'اختر للترشيح'}`;
      updateKhairkomParts(card);
      root.querySelector('#save-khairkom').textContent = nominatedStudents.size ? '✓ حفظ ترشيحات جمعية خيركم' : '✓ تمت المراجعة بلا ترشيحات';
      nominationDirty=true;root.querySelector('.khairkom-status').textContent=`${nominatedStudents.size} مرشح`;root.querySelector('#khairkom-save-state').textContent='تغييرات لم تُحفظ';return;
    }
    if (event.target.id === 'month-select') {
      if (busy) { event.target.value = month; return; }
      const next = event.target.value;
      if (next === month || !reportMonths(selectedTerm()).includes(next)) return;
      if (!await mayLeave()) { event.target.value = month; return; }
      if (busy || !event.target.isConnected) return;
      await action(async () => {
        generation++;
        month = next;
        loadedMonthlyScope = '';
        monthlyDirty = false;
        monthlyStudentFilter = 'pending';
        content.innerHTML = `<div class="empty-state"><h2>جارٍ تحميل ${monthLabel(month)}</h2></div>`;
        try { await refreshMonthlyRoster(); }
        catch (error) { renderMonthlyLoadError(); throw error; }
      });
      return;
    }
    if(event.target.hasAttribute('data-monthly-absent')&&!monthlyReadonly()&&!busy){
      const id=event.target.closest('[data-monthly-student]').dataset.monthlyStudent;
      monthlyRows.set(id,setMonthlyAbsent(monthlyRows.get(id),event.target.checked));monthlyDirty=true;renderMonthly();return;
    }
    if(event.target.dataset.monthlyRange && !monthlyReadonly() && !busy){updateMonthlyRange(event.target);return;}
    if((event.target.dataset.p2From||event.target.dataset.p2To)&&!monthlyReadonly()&&!busy){updatePeriodTwoPoint(event.target,event.target.tagName==='SELECT');return;}
    if(event.target.hasAttribute('data-p2-reason')&&!monthlyReadonly()&&!busy){
      const id=event.target.closest('[data-monthly-student]').dataset.monthlyStudent,row=monthlyRows.get(id),memorization=structuredClone(row.memorization);
      memorization.continuation={...memorization.continuation,reason:event.target.value};monthlyRows.set(id,{...row,memorization});markMonthlyChanged();refreshPeriodTwoCard(id);return;
    }
    if (event.target.dataset.monthlyNone && !monthlyReadonly() && !busy) {
      const row = monthlyRows.get(event.target.closest('[data-monthly-student]').dataset.monthlyStudent), kind = event.target.dataset.monthlyNone;
      row[kind] = {none:event.target.checked,text:''};
      monthlyDirty=true; renderMonthly(); return;
    }
    const bonus = event.target.dataset.bonus;
    if (bonus && !readonly() && !busy) { const card = event.target.closest('[data-student]'), row = scores.get(card.dataset.student); row[bonus] = event.target.checked ? 1 : 0; dirty = true; const total = scoreTotal(row); card.querySelector('.total-badge').innerHTML = `${total === null ? '—' : total}<small>/ ١٢</small>`; updateProgress(); }
    if (event.target.dataset.honor) { const id = event.target.dataset.honor; if (event.target.checked) selectedHonors.add(id); else selectedHonors.delete(id); honorDirty = true; event.target.closest('.honor-card').classList.toggle('chosen', event.target.checked); root.querySelector('#honor-count').textContent = `${selectedHonors.size} مختار للتكريم`; }
    if (event.target === termSelect || event.target === weekSelect || event.target === teacherSelect) {
      if (busy || !await mayLeave()) { updateSelectors(); return; }
      if (event.target === termSelect) { termId = termSelect.value; const weeks = termWeeks(selectedTerm()); week = weeks.filter(value => value <= today()).at(-1) || weeks[0] || ''; }
      if (event.target === weekSelect) week = weekSelect.value;
      if (event.target === teacherSelect) teacherId = teacherSelect.value;
      updateSelectors(); await loadContext();
    }
  });
  function updateMonthlyRange(input){
    const card=input.closest('[data-monthly-student]'),section=input.closest('[data-monthly-section]'),row=monthlyRows.get(card.dataset.monthlyStudent)[section.dataset.monthlySection];
    row.range||={};row.range[input.dataset.monthlyRange]=input.value?Number(input.value):null;
    for(const side of ['from','to']){const field=section.querySelector(`[data-monthly-range="${side}_ayah"]`);field.max=SURAHS.find(s=>s.number===row.range[side+'_surah'])?.verses||286;}
    row.text=monthlyRangeText(row.range);section.querySelector('.monthly-range-summary').textContent=row.text||'أكمل السور والآيات الصحيحة؛ آية النهاية لا تسبق البداية داخل السورة نفسها.';
    monthlyDirty=true;root.querySelector('#monthly-save-state').textContent='تغييرات لم تُحفظ بعد';updateMonthlyProgress();
  }
  // <details> toggle does not bubble: listen in the capture phase to remember the teachers' list state.
  root.addEventListener('toggle', event => { if (event.target.id === 'progress-details') progressDetailsOpen = event.target.open; }, true);
  root.addEventListener('input', event => {
    if (event.target.hasAttribute('data-me-search')) {
      monthlyQuery = event.target.value; const q = normalizeName(monthlyQuery.trim());
      content.querySelectorAll('[data-me-row]').forEach(li => { li.hidden = !!q && !li.dataset.name.includes(q); });
      return;
    }
    if (event.target.hasAttribute('data-kx-teacher-search') && admin) {
      kxTeacherSearch = event.target.value; const caret = event.target.selectionStart;
      renderKhairkom();
      const box = content.querySelector('[data-kx-teacher-search]'); box?.focus(); box?.setSelectionRange(caret, caret);
      return;
    }
    if(event.target.hasAttribute('data-roster-note'))captureRequestNotes();
    if(event.target.closest('#students-form,#student-edit-form')||event.target.hasAttribute('data-roster-note'))rosterDirty=true;
    if (event.target.hasAttribute('data-khairkom-identity') && !admin) {
      nominationSaveReceipt=null;content.querySelector('.khairkom-save-confirmation')?.remove();
      const card=event.target.closest('[data-khairkom-student]'), id=card.dataset.khairkomStudent;
      if (nominatedStudents.has(id)) { identityNumbers.set(id,event.target.value); nominationDirty=true; card.classList.remove('needs-attention'); root.querySelector('#khairkom-save-state').textContent='تغييرات لم تُحفظ'; }
      return;
    }
    if(event.target.dataset.monthlyRange && !monthlyReadonly() && !busy){updateMonthlyRange(event.target);return;}
    if(event.target.tagName==='INPUT'&&(event.target.dataset.p2From||event.target.dataset.p2To)&&!monthlyReadonly()&&!busy){updatePeriodTwoPoint(event.target,false);return;}
    const card = event.target.closest('[data-monthly-student]');
    if (card && !monthlyReadonly() && !busy) {
      const row = monthlyRows.get(card.dataset.monthlyStudent);
      if (event.target.hasAttribute('data-monthly-note')) row.note = event.target.value;
      if (event.target.dataset.monthlyKind) row[event.target.dataset.monthlyKind].text = event.target.value;
      monthlyDirty=true; root.querySelector('#monthly-save-state').textContent='تغييرات لم تُحفظ بعد';updateMonthlyProgress();
    }
    if (event.target.id === 'honor-note') honorDirty = true;
    if (event.target.id === 'knight-note') knightDirty = true;
  });
  root.addEventListener('submit', async event => {
    event.preventDefault();
    if (event.target.id === 'student-edit-form' && canManageRoster()) {
      const student=context.students.find(row=>row.id===editingStudent), form=new FormData(event.target);
      if (!student) return;
      if (!await confirm('حفظ بيانات الطالب',admin?'سيُحفظ الاسم والمعلم المختار. عند النقل تبقى التقييمات السابقة محفوظة.':'سيُحدّث اسم الطالب وتقاريره المحفوظة.')) return;
      await action(async()=>{await writeStudent(student,form.get('full_name').trim(),student.active,admin?form.get('teacher'):student.teacher_username); editingStudent=''; await loadContext();},'تم حفظ بيانات الطالب.'); return;
    }
    if (event.target.id === 'term-form') {
      const form = new FormData(event.target), starts_on = form.get('starts_on'), ends_on = form.get('ends_on'), name = form.get('name').trim();
      if (!name || ends_on < starts_on || termWeeks({ starts_on, ends_on }).length >= 105) { notify('راجع اسم الفصل وتواريخ بدايته ونهايته.', true); return; }
      if (!await mayLeave()) return;
      await action(async () => { const added = await repo.addTerm({ name, starts_on, ends_on }); terms = await repo.terms(); termId = added.id; week = termWeeks(added).filter(value => value <= today()).at(-1) || termWeeks(added)[0]; updateSelectors(); await loadContext(); }, 'تم حفظ الفصل الدراسي.');
    }
    if (event.target.id === 'students-form' && canManageRoster()) {
      const rows = new FormData(event.target).get('names').split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => {
        const [full_name, student_code] = line.split('|').map(value => value.trim());
        return { full_name, student_code: student_code || null, teacher_username: teacherId };
      });
      if (!rows.length || rows.length > 300 || rows.some(row => !row.full_name || row.full_name.length > 150)) { notify('أدخل قائمة صحيحة، بحد أقصى ٣٠٠ طالب في الدفعة.', true); return; }
      if (rows.some((row, i) => rows.some((other, j) => j !== i && ((row.student_code && row.student_code === other.student_code) || (!row.student_code && row.full_name === other.full_name))))) { notify('يوجد تكرار في القائمة. للأسماء المتشابهة أضف رقم الطالب بعد علامة | لكل اسم.', true); return; }
      if (rows.some(row => context.students.some(student => row.student_code ? student.student_code === row.student_code : student.full_name === row.full_name))) { notify('القائمة تتضمن طالبًا موجودًا بالفعل. راجع الأسماء والأرقام قبل الحفظ.', true); return; }
      if (!await confirm('حفظ قائمة الطلاب', admin?`سيُضاف ${nStudents(rows.length)} إلى حلقة ${teacher().class_name}.`:`سيُرسل ${rows.length} طلب إضافة للإدارة. لن تُضاف الأسماء للحلقة قبل الموافقة.`)) return;
      await action(async () => { const added=admin?await repo.addStudents(rows.map(row=>({...row,source_class:teacher().class_name||''}))):await repo.requestRosterAdditions(rows,teacherId); if(!Array.isArray(added)||added.length!==rows.length||added.some(row=>!row.id||!admin&&row.status!=='pending'))throw new Error('تعذر تأكيد إضافة الطلاب. حدّث القائمة قبل إعادة المحاولة.'); await loadContext(); }, admin?'تم حفظ الطلاب وربطهم بالمعلم.':'تم إرسال طلبات الإضافة للإدارة. ستظهر الأسماء في الحلقة بعد الموافقة.');
    }
  });
  const unsaved = () => { const event = new Event('beforeunload', { cancelable: true }); beforeUnload(event); return event.defaultPrevented; };
  function beforeUnload(event) { if (dirty || honorDirty || knightDirty || monthlyDirty || nominationDirty || rosterDirty || roundFour.hasUnsaved() || (weeklyNarrative?.hasUnsaved() || nimrBoard?.hasUnsaved()) || studentLevels.hasUnsaved()) { event.preventDefault(); event.returnValue = ''; } }
  // Stops timers and window listeners when the dashboard closes (logout, or switching to or from a teacher's dashboard).
  function teardown() {
    if (dashboardClosed) return;
    dashboardClosed = true; pages?.destroy(); clearInterval(rosterPollTimer); clearInterval(insightsTimer); stopArabicDigits(); stopFoldMemory(); teacherAppearance?.destroy(); dashboardIdentity.destroy();
    for (const type of ['input', 'change', 'click']) root.removeEventListener(type, queueTeacherSaveState);
    clearTimeout(messageTimer); window.removeEventListener('beforeunload', beforeUnload);
  }
  // Refresh the indicator after each existing input handler without re-rendering fields.
  function queueTeacherSaveState() { queueMicrotask(updateTeacherSaveState); }
  if (!admin) for (const eventName of ['input','change','click']) root.addEventListener(eventName,queueTeacherSaveState);
  window.addEventListener('beforeunload', beforeUnload);
  try {
    [terms, teachers] = await Promise.all([repo.terms(), manager ? repo.teachers() : Promise.resolve([account])]);
    teacherId ||= teachers[0]?.username || '';
    termId = terms.find(term => term.active && term.starts_on <= today() && term.ends_on >= today())?.id || terms.find(term => term.active)?.id || terms[0]?.id || '';
    const weeks = selectedTerm() ? termWeeks(selectedTerm()) : [];
    week = weeks.filter(value => value <= today()).at(-1) || weeks[0] || '';
    // A reload returns to the same place when every remembered value is still valid.
    const place = readPlace();
    if (place.termId && place.termId !== termId && terms.some(term => term.id === place.termId)) termId = place.termId;
    const placeWeeks = selectedTerm() ? termWeeks(selectedTerm()) : [];
    week = placeWeeks.includes(place.week) ? place.week : placeWeeks.filter(value => value <= today()).at(-1) || placeWeeks[0] || '';
    if (manager && teachers.some(row => row.username === place.teacherId)) teacherId = place.teacherId;
    if (typeof place.month === 'string') month = place.month;
    if (place.view && root.querySelector(`[data-view="${CSS.escape(place.view)}"]`)) view = place.view;
    updateSelectors(); await loadContext();rosterPollTimer=setInterval(pollRosterRequests,30000);if(admin)insightsTimer=setInterval(refreshAdminInsights,60000);
  } catch (error) { content.innerHTML = empty('تعذر تحميل لوحة التحكم', 'اضغط تحديث البيانات بعد التأكد من اتصال الإنترنت.'); notify(errorText(error), true); }
  // The new look keeps one frame open and moves it between sections: nothing is loaded twice.
  return { destroy: teardown, async open(nextView, { fresh = false } = {}) {
    closeReport();
    for (let k = 0; busy && k < 100; k++) await new Promise(done => setTimeout(done, 50));
    root.querySelectorAll('.dashboard-message').forEach(note => { note.hidden = true; }); // it belongs to the section left behind
    const before = generation; if (dashboardClosed || await openView(nextView) === false) return;
    if (fresh && before === generation && view === nextView) await loadContext({ quiet: true });
  } };
}
