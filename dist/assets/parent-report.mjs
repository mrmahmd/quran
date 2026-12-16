import { monthlyRangeText, SURAHS } from './monthly-model.mjs?v=periods3c';
import { PERIOD_NAMES, buildPeriods, visiblePeriods, totalOf, shares, latestTrend, movedBy, isUp, adviceFor } from './parent-report-model.mjs?v=periods-ui1';
import { teacherWhatsappLink } from './parent-contact.mjs?v=1';

// The report shows the periods the administration made visible (parent_report_lookup returns null for
// the others). Periods after the last visible one appear as «not shown yet»; an earlier visible period
// with no record shows «لم يُسجَّل».
const perWeek = new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 1 });
const PERIOD_ORDINAL = ['١', '٢', '٣'];
const KIND = { memorization: 'الحفظ', revision: 'المراجعة' };

const $ = selector => document.querySelector(selector);
const form = $('#lookup');
const input = $('#iqama');
const box = input.closest('.iqama-box');
const counter = $('#digit-count');
const status = $('#status');
const submit = form.querySelector('button[type="submit"]');
const report = $('#report');
const studentName = $('#student-name');
const number = new Intl.NumberFormat('ar-SA');
const config = window.QURAN_PLATFORM_CONFIG || {};
const isPreview = document.body.dataset.reportMode === 'preview' || location.protocol === 'file:'
  || ['localhost', '127.0.0.1'].includes(location.hostname);
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const CLASSES = ['1A', '1B', '2A', '2B', '3A', '3B', '4A', '4B', '5A', '5B', '6A', '6B', '7A', '7B', '8A', '8B', '9A', '9B', '9C', '10A', '10B'];

$('#hint').hidden = !isPreview;
if (isPreview) $('#report-label').append(' · بيانات تجريبية');

// Arabic-Indic digits become Latin digits; anything else is dropped.
export function normalizeDigits(value) {
  return String(value ?? '').replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15)).replace(/\D/g, '');
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function setStatus(message, { info = false, action = null } = {}) {
  status.replaceChildren();
  status.classList.toggle('info', info);
  if (!message) return;
  status.append(element('span', null, message));
  if (action) {
    const button = element('button', 'status-action', action.label);
    button.type = 'button';
    button.addEventListener('click', action.run);
    status.append(button);
  }
}

function updateCounter() {
  const digits = normalizeDigits(input.value).slice(0, 10);
  if (input.value !== digits) input.value = digits;
  counter.textContent = `${number.format(digits.length)} / ${number.format(10)}`;
  box.classList.toggle('is-full', digits.length === 10);
  box.classList.remove('is-error');
}
input.addEventListener('input', updateCounter);
updateCounter();

/* ——— Report ——— */
const preview = (() => {
  const amount = (surah, from, to, endSurah = surah) => {
    const range = { from_surah: surah, from_ayah: from, to_surah: endSurah, to_ayah: to };
    return { none: false, range, text: monthlyRangeText(range) };
  };
  return {
    name: 'أحمد محمد عبد الله · نموذج تجريبي',
    teacher: { name: 'محمد سعيد (نموذج)', class: '6B', whatsapp: '966500000000' },
    months: [
      { memorization: amount(78, 1, 30), revision: amount(80, 1, 26, 79) },
      { memorization: amount(78, 31, 46, 79), revision: amount(83, 1, 42, 80) },
      { memorization: amount(79, 1, 46), revision: amount(84, 1, 25) },
    ],
  };
})();

function countUp(node, value) {
  if (reduceMotion || value < 8) { node.textContent = number.format(value); return; }
  const start = performance.now(), duration = 900;
  const step = now => {
    const t = Math.min(1, (now - start) / duration);
    node.textContent = number.format(Math.round(value * (1 - Math.pow(1 - t, 3))));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

const SVG_NS = 'http://www.w3.org/2000/svg';
function svg(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value));
  return node;
}
function icon(paths) {
  const node = svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
  paths.forEach(d => node.append(svg('path', { d })));
  return node;
}
const ICONS = {
  memorization: ['M12 3l2.6 5.5 6 .8-4.4 4.2 1.1 6L12 16.6 6.7 19.5l1.1-6-4.4-4.2 6-.8Z'],
  revision: ['M20 11a8 8 0 0 0-14.6-4.5L4 8', 'M4 4v4h4', 'M4 13a8 8 0 0 0 14.6 4.5L20 16', 'M20 20v-4h-4'],
  book: ['M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5v-15Z', 'M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5'],
  trend: ['M3 17l6-6 4 4 8-8', 'M15 7h6v6'],
  lock: ['M7 10V8a5 5 0 0 1 10 0v2', 'M6 10h12v10H6Z', 'M12 14v2.5'],
};

const unitOf = result => result.weeklyChange !== null ? 'آية في الأسبوع' : 'آية';
// A small chip: how the period moved against the one before it.
function changeChip(result) {
  if (!result || result.state === 'unavailable') return element('span', 'chip muted', 'لا تتوفر مقارنة');
  if (result.state === 'same') return element('span', 'chip same', '= ثابت');
  const up = isUp(result);
  const chip = element('span', `chip ${up ? 'up' : 'down'}`);
  chip.append(element('b', null, up ? '▲' : '▼'), `${up ? 'أكثر' : 'أقل'} ${perWeek.format(Math.abs(movedBy(result)))} ${unitOf(result)}`);
  return chip;
}

function kpi({ tone, iconPaths, label, value, unit, note, text }) {
  const card = element('div', `kpi ${tone}`);
  const head = element('div', 'kpi-head');
  const badge = element('span', 'kpi-icon');
  badge.append(icon(iconPaths));
  head.append(badge, element('span', 'kpi-label', label));
  const line = element('div', 'kpi-value');
  const big = element('b', null, value === null ? '—' : '');
  line.append(big);
  if (unit && value !== null) line.append(element('span', null, unit));
  card.append(head, line);
  if (note) card.append(element('small', null, note));
  if (typeof value === 'number') countUp(big, value);
  else if (text) big.textContent = text;
  return card;
}

function trendKpi(periods) {
  const trend = latestTrend(periods);
  const base = { tone: 'trend', iconPaths: ICONS.trend, label: 'اتجاه الحفظ' };
  if (trend.state === 'single') return kpi({ ...base, value: '', text: '—', note: 'يظهر عند إضافة فترة ثانية للتقرير' });
  const pair = `${trend.period.name} مقارنة ب${trend.previous.name}`;
  if (trend.state === 'unavailable') return kpi({ ...base, value: '', text: '—', note: `يظهر عند تسجيل مقدار ${trend.previous.name} و${trend.period.name} بالأرقام` });
  if (trend.state === 'same') return kpi({ ...base, value: '', text: '= ثابت', note: pair });
  const up = isUp(trend.result);
  const card = kpi({ ...base, value: '', text: `${up ? '▲' : '▼'} ${perWeek.format(Math.abs(movedBy(trend.result)))}`, unit: unitOf(trend.result), note: pair });
  card.classList.add(up ? 'is-up' : 'is-down');
  return card;
}

function rangeLine(amount) {
  const muted = amount.count === null && !String(amount.label).startsWith('من');
  return element('p', `range${muted ? ' muted' : ''}`, amount.label || 'لم يُسجَّل');
}

function periodCard(period, max) {
  const card = element('article', `period p${period.index + 1} is-${period.state}`);
  card.setAttribute('aria-label', period.name);
  const head = element('header', 'period-head');
  head.append(element('span', 'period-num', PERIOD_ORDINAL[period.index]));
  const title = element('div', 'period-title');
  title.append(element('h4', null, period.name));
  const statusText = { shown: 'معروضة', empty: 'لم يُسجَّل', locked: 'تُعرض لاحقًا' }[period.state];
  title.append(element('span', 'period-status', statusText));
  head.append(title);
  card.append(head);

  if (period.state === 'locked') {
    const body = element('div', 'period-locked');
    const lock = element('span', 'lock-icon');
    lock.append(icon(ICONS.lock));
    body.append(lock, element('p', null, 'ستظهر نتيجة هذه الفترة هنا بعد اعتمادها من إدارة المدرسة.'));
    card.append(body);
    return card;
  }

  ['memorization', 'revision'].forEach(kind => {
    const amount = period[kind];
    const row = element('div', `metric ${kind}`);
    const top = element('div', 'metric-top');
    const label = element('span', 'metric-label');
    const badge = element('i');
    badge.append(icon(ICONS[kind]));
    label.append(badge, KIND[kind]);
    const value = element('span', 'metric-value');
    if (amount.count === null) value.append(element('b', 'none', '—'));
    else value.append(element('b', null, number.format(amount.count)), element('small', null, 'آية'));
    top.append(label, value);
    const meter = element('div', 'meter');
    meter.setAttribute('aria-hidden', 'true');
    const fill = element('i');
    fill.style.setProperty('--w', `${amount.count ? Math.max(5, amount.count * 100 / max) : 0}%`);
    meter.append(fill);
    row.append(top, meter, rangeLine(amount));
    if (period.index > 0) {
      const foot = element('div', 'metric-foot');
      foot.append(element('span', null, `مقارنة ب${PERIOD_NAMES[period.index - 1]}`), changeChip(period.change[kind]));
      row.append(foot);
    }
    card.append(row);
  });
  return card;
}

// A "nice" top for the column chart axis: 1, 2, 2.5 or 5 times a power of ten.
function niceTop(value) {
  if (value <= 10) return 10;
  const power = 10 ** Math.floor(Math.log10(value));
  return [1, 2, 2.5, 5, 10].map(step => step * power).find(top => top >= value);
}

function renderColumns(periods) {
  const counts = visiblePeriods(periods).flatMap(period => [period.memorization.count ?? 0, period.revision.count ?? 0]);
  const top = niceTop(Math.max(1, ...counts));
  const holder = $('#columns');
  holder.replaceChildren();
  holder.setAttribute('aria-hidden', 'true');
  const axis = element('div', 'axis');
  const plot = element('div', 'plot');
  [4, 3, 2, 1, 0].forEach(step => {
    axis.append(element('span', null, number.format(Math.round(top * step / 4))));
    const line = element('i', `grid-line${step ? '' : ' base'}`);
    line.style.setProperty('--y', String(step * 25));
    plot.append(line);
  });
  periods.forEach(period => {
    const group = element('div', `col-group p${period.index + 1} is-${period.state}`);
    const bars = element('div', 'col-bars');
    if (period.state === 'locked') {
      bars.append(element('span', 'col-locked', 'لاحقًا'));
    } else {
      ['memorization', 'revision'].forEach((kind, k) => {
        const count = period[kind].count;
        const bar = element('div', `col ${kind}`);
        bar.style.setProperty('--h', `${count ? Math.max(2, count * 100 / top) : 0}%`);
        bar.style.setProperty('--d', `${period.index * 0.12 + k * 0.06}s`);
        bar.append(element('b', null, count === null ? '—' : number.format(count)));
        bars.append(bar);
      });
    }
    group.append(bars, element('span', 'col-label', period.name));
    plot.append(group);
  });
  holder.append(axis, plot);

  const table = $('#columns-table');
  table.replaceChildren();
  table.append(Object.assign(element('caption', null, 'عدد آيات الحفظ والمراجعة في كل فترة')));
  const headRow = element('tr');
  ['الفترة', 'الحفظ', 'المراجعة'].forEach(text => headRow.append(element('th', null, text)));
  table.append(headRow);
  visiblePeriods(periods).forEach(period => {
    const row = element('tr');
    row.append(element('th', null, period.name), element('td', null, period.memorization.label), element('td', null, period.revision.label));
    table.append(row);
  });
}

let ringKind = 'memorization';
let lastPeriods = [];
function renderRing(periods, kind) {
  const { total, rows } = shares(periods, kind);
  const holder = $('#ring');
  const r = 46, c = 2 * Math.PI * r;
  const chart = svg('svg', { viewBox: '0 0 120 120', role: 'img', 'aria-label': total
    ? `توزيع آيات ${KIND[kind]}: ${rows.map(row => `${row.name} ${row.percent}٪`).join('، ')}`
    : `لم تُسجَّل آيات ${KIND[kind]} بعد` });
  chart.append(svg('circle', { class: 'ring-track', cx: 60, cy: 60, r }));
  const segments = [];
  if (total) {
    let offset = 0;
    const live = rows.filter(row => row.count > 0);
    const gap = live.length > 1 ? 1.6 : 0;
    live.forEach(row => {
      const length = row.count / total * c;
      const seg = svg('circle', { class: `ring-seg p${row.index + 1}`, cx: 60, cy: 60, r,
        'stroke-dasharray': `0 ${c}`, 'stroke-dashoffset': `${-offset}` });
      segments.push([seg, `${Math.max(0.01, length - gap)} ${c}`]);
      chart.append(seg);
      offset += length;
    });
  }
  const center = element('div', 'ring-center');
  center.append(element('b', null, total ? number.format(total) : '—'), element('span', null, total ? `آية ${KIND[kind]}` : 'لا توجد آيات مسجّلة'));
  holder.replaceChildren(chart, center);
  const apply = () => segments.forEach(([seg, dash]) => seg.setAttribute('stroke-dasharray', dash));
  if (reduceMotion) apply(); else requestAnimationFrame(() => requestAnimationFrame(apply));

  const legend = $('#ring-legend');
  legend.replaceChildren(...periods.map(period => {
    const row = rows.find(item => item.index === period.index);
    const li = element('li', `p${period.index + 1}${row ? '' : ' is-locked'}`);
    li.append(element('i'), element('span', 'lg-name', period.name));
    if (!row) li.append(element('span', 'lg-value', 'تُعرض لاحقًا'));
    else {
      const value = element('span', 'lg-value');
      value.append(element('b', null, `${number.format(row.percent)}٪`), element('small', null, `${number.format(row.count)} آية`));
      li.append(value);
    }
    return li;
  }));
}

document.querySelectorAll('[data-ring]').forEach(tab => tab.addEventListener('click', () => {
  ringKind = tab.dataset.ring;
  document.querySelectorAll('[data-ring]').forEach(other => other.setAttribute('aria-selected', String(other === tab)));
  renderRing(lastPeriods, ringKind);
}));

// The memorization journey: each period's ayat, with how it moved between consecutive periods.
function renderJourney(periods) {
  const holder = $('#journey');
  holder.replaceChildren(element('p', 'journey-title', 'رحلة الحفظ عبر الفترات'));
  const track = element('div', 'journey-track');
  periods.forEach((period, index) => {
    if (index > 0) {
      const link = element('div', 'journey-link');
      link.append(element('i'));
      if (period.state !== 'locked') link.append(changeChip(period.change.memorization));
      track.append(link);
    }
    const node = element('div', `journey-node p${period.index + 1} is-${period.state}`);
    const dot = element('span', 'journey-dot', PERIOD_ORDINAL[period.index]);
    const count = period.memorization.count;
    node.append(dot, element('strong', null, period.name),
      element('span', 'journey-value', period.state === 'locked' ? 'تُعرض لاحقًا' : count === null ? period.memorization.label : `${number.format(count)} آية`));
    track.append(node);
  });
  holder.append(track);
}

function bestPeriodLine(periods, firstName) {
  const shown = visiblePeriods(periods).filter(period => period.memorization.count);
  if (shown.length < 2) return '';
  const best = shown.reduce((a, b) => (b.memorization.count > a.memorization.count ? b : a));
  return `أكثر فترة حفظ فيها ${firstName}: ${best.name} بـ ${number.format(best.memorization.count)} آية.`;
}

function surahsCovered(months) {
  const numbers = new Set();
  months.forEach(month => {
    const value = month?.memorization;
    if (!value?.range) return;
    const from = Number(value.range.from_surah), to = Number(value.range.to_surah);
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < 1) return;
    for (let s = Math.min(from, to); s <= Math.max(from, to); s += 1) numbers.add(s);
  });
  return [...numbers].sort((a, b) => a - b);
}

function renderAdvice(periods, firstName) {
  const advice = adviceFor(periods, firstName);
  const section = $('#sec-advice');
  section.dataset.tone = advice.tone;
  $('#advice-title').textContent = advice.title;
  $('#advice-lead').textContent = advice.lead;
  $('#advice-tips').replaceChildren(...advice.tips.map(tip => {
    const li = element('li');
    li.append(element('strong', null, tip.title), element('p', null, tip.text));
    return li;
  }));
}

const WA_ICON = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3.2a8.7 8.7 0 0 0-7.5 13.1L3.3 20.7l4.5-1.2A8.7 8.7 0 1 0 12 3.2Z"/><path d="M8.9 7.9c.2-.4.4-.4.7-.4h.5c.2 0 .4 0 .6.5l.8 1.8c.1.2.1.4 0 .6l-.5.7c-.1.2-.2.3 0 .6.5.9 1.3 1.8 2.3 2.3.3.2.4.1.6-.1l.7-.8c.2-.2.3-.2.6-.1l1.7.8c.3.1.4.2.4.4 0 .5-.2 1.4-1.2 1.8-.9.4-2 .4-3.9-.5a9.4 9.4 0 0 1-3.8-3.7c-.9-1.6-.6-2.9-.2-3.4Z"/></svg>';
let lastIqama = '';

// The halaqa teacher: name, class and a WhatsApp button with a ready message.
// A teacher on leave or without a number is not returned; the parent can write to the administration instead.
function renderTeacher(teacher, studentFullName, firstName) {
  const card = $('#teacher');
  card.replaceChildren();
  const link = teacherWhatsappLink(teacher, studentFullName);
  const avatar = element('div', 'teacher-avatar');
  avatar.setAttribute('aria-hidden', 'true');
  const info = element('div', 'teacher-info');
  const label = element('p', 'teacher-label', link ? 'معلّم الحلقة' : 'للتواصل بخصوص التقرير');
  const title = element('h3', null);
  title.id = 'teacher-title';
  const note = element('p', 'teacher-note');
  if (link) {
    avatar.textContent = String(teacher.name).trim().charAt(0);
    title.append(`الأستاذ ${String(teacher.name).trim()}`);
    if (teacher.class) title.append(element('span', 'teacher-class', `حلقة ${teacher.class}`));
    note.textContent = `لديك استفسار أو ملاحظة على تقرير ${firstName}؟ تواصل مع معلّمه مباشرة، وستُكتب لك رسالة جاهزة.`;
    const button = element('a', 'wa-button');
    button.href = link; button.target = '_blank'; button.rel = 'noopener';
    button.innerHTML = WA_ICON;
    button.append(element('span', null, 'تواصل مع المعلم عبر واتساب'));
    info.append(label, title, note);
    card.append(avatar, info, button);
  } else {
    avatar.textContent = '✉';
    title.append('إدارة المنصة');
    note.textContent = `لمناقشة تقرير ${firstName} أرسل لنا طلبًا، وسنتواصل معك في أقرب وقت.`;
    const button = element('button', 'wa-button admin', 'تواصل مع الإدارة');
    button.type = 'button';
    button.addEventListener('click', () => {
      openSupport(lastIqama);
      if (!fields.name.value) fields.name.value = studentFullName;
      if (!fields.note.value) fields.note.value = 'أودّ مناقشة تقرير ابني مع معلّم الحلقة.';
    });
    info.append(label, title, note);
    card.append(avatar, info, button);
  }
  card.hidden = false;
}

const surahUnit = n => n === 2 ? 'سورتان' : n >= 3 && n <= 10 ? 'سور' : 'سورة';

function showReport({ name, months, teacher }) {
  const cleanName = String(name).trim();
  const firstName = cleanName.split(/\s+/)[0] || 'ابنكم';
  studentName.textContent = cleanName;
  $('#student-initial').textContent = firstName.charAt(0);

  const periods = buildPeriods(months);
  lastPeriods = periods;
  const shown = visiblePeriods(periods);
  const memTotal = totalOf(periods, 'memorization'), revTotal = totalOf(periods, 'revision');
  const surahs = surahsCovered(months);
  const span = shown.length === 1 ? shown[0].name : shown.length === 2 ? 'الفترتين' : 'الفترات الثلاث';
  $('#report-sub').textContent = `الفصل الدراسي الأول ١٤٤٨ هـ · ${shown.length === 1 ? 'فترة واحدة معروضة' : `${number.format(shown.length)} فترات معروضة`}`;

  $('#kpis').replaceChildren(
    kpi({ tone: 'mem', iconPaths: ICONS.memorization, label: `حفظ جديد في ${span}`, value: memTotal, unit: 'آية', note: memTotal === null ? 'لم يُسجَّل بالأرقام' : 'مجموع آيات الحفظ الجديد' }),
    kpi({ tone: 'rev', iconPaths: ICONS.revision, label: `مراجعة في ${span}`, value: revTotal, unit: 'آية', note: revTotal === null ? 'لم يُسجَّل بالأرقام' : 'مجموع آيات المراجعة' }),
    kpi({ tone: 'sur', iconPaths: ICONS.book, label: 'سور مرّ عليها في الحفظ', value: surahs.length || null, unit: surahUnit(surahs.length), note: surahs.length ? 'من الحفظ الجديد المسجّل' : 'لم تُسجَّل سور بعد' }),
    trendKpi(periods),
  );
  const best = bestPeriodLine(periods, firstName);
  $('#cheer').textContent = best;
  $('#cheer').hidden = !best;

  const max = Math.max(1, ...shown.flatMap(period => [period.memorization.count ?? 0, period.revision.count ?? 0]));
  $('#periods').replaceChildren(...periods.map(period => periodCard(period, max)));

  renderColumns(periods);
  renderRing(periods, ringKind);
  renderJourney(periods);
  renderTeacher(teacher, cleanName, firstName);

  $('#surahs').hidden = !surahs.length;
  $('#surahs-sub').textContent = surahs.length ? `${number.format(surahs.length)} ${surahUnit(surahs.length)} في ${span}` : '';
  $('#surah-chips').replaceChildren(...surahs.map(n => element('span', null, SURAHS[n - 1]?.name || String(n))));
  renderAdvice(periods, firstName);

  report.hidden = false;
  document.title = `تقرير ${firstName} | يسرناه`;
  report.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  studentName.focus({ preventScroll: true });
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (submit.disabled) return;
  const iqama = normalizeDigits(input.value);
  setStatus('');
  if (iqama.length !== 10) {
    box.classList.add('is-error');
    setStatus('رقم الإقامة مكوّن من ١٠ أرقام. تأكد من الرقم ثم حاول مرة أخرى.');
    input.focus();
    return;
  }
  report.hidden = true;
  lastIqama = iqama;
  const notFound = () => setStatus('لا يوجد تقرير مرتبط بهذا الرقم حتى الآن. تأكد من الرقم، أو أرسل طلبًا للدعم الفني وسنربطه بحساب ابنك.',
    { action: { label: 'إرسال طلب دعم فني ←', run: () => openSupport(iqama) } });

  if (isPreview) {
    if (iqama !== '2000000000') { notFound(); return; }
    showReport(preview);
    return;
  }

  submit.disabled = true; submit.classList.add('is-loading'); input.readOnly = true;
  setStatus('جاري البحث عن التقرير…', { info: true });
  try {
    const response = await fetch(`${config.supabaseUrl}/functions/v1/parent-report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: config.supabasePublishableKey },
      body: JSON.stringify({ iqama }),
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    });
    if (response.status === 404) { notFound(); return; }
    if (response.status === 429) { setStatus('زادت محاولات البحث. انتظر دقيقة ثم حاول مرة أخرى.'); return; }
    if (!response.ok) throw new Error('Report request failed');
    const result = await response.json();
    if (typeof result.name !== 'string' || ![2, 3].includes(result.months?.length)) throw new Error('Invalid report');
    setStatus('');
    showReport(result);
  } catch {
    setStatus('تعذّر عرض التقرير الآن. تحقق من الاتصال وحاول بعد قليل.', { action: { label: 'إعادة المحاولة', run: () => form.requestSubmit() } });
  } finally {
    submit.disabled = false; submit.classList.remove('is-loading'); input.readOnly = false;
  }
});

$('#print').addEventListener('click', () => window.print());
$('#again').addEventListener('click', () => {
  report.hidden = true; input.value = ''; updateCounter(); setStatus('');
  document.title = 'تقرير ابني | يسرناه · مدارس الأندلس الأهلية';
  window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
  setTimeout(() => input.focus({ preventScroll: true }), reduceMotion ? 0 : 350);
});

/* ——— Support request ——— */
const dialog = $('#support');
const supportForm = $('#support-form');
const supportError = dialog.querySelector('.support-error');
const supportSubmit = supportForm.querySelector('button[type="submit"]');
const fields = { name: $('#s-name'), iqama: $('#s-iqama'), class: $('#s-class'), phone: $('#s-phone'), note: $('#s-note') };
const UNKNOWN_CLASS = 'unknown';
fields.class.append(...CLASSES.map(value => { const option = element('option', null, value); option.value = value; return option; }));
fields.class.append(Object.assign(element('option', null, 'لا أعرف الفصل'), { value: UNKNOWN_CLASS }));

function openSupport(iqama = '') {
  supportForm.hidden = false;
  $('#support-done').hidden = true;
  supportError.hidden = true;
  Object.values(fields).forEach(field => field.removeAttribute('aria-invalid'));
  const digits = normalizeDigits(iqama || input.value).slice(0, 10);
  if (digits) fields.iqama.value = digits;
  dialog.showModal();
  (fields.name.value ? fields.iqama : fields.name).focus();
}

function closeSupport() { dialog.close(); }
document.querySelectorAll('[data-open-support]').forEach(button => button.addEventListener('click', () => openSupport()));
dialog.addEventListener('click', event => {
  if (event.target.closest('[data-close-support]') || event.target === dialog) closeSupport();
});
fields.iqama.addEventListener('input', () => { const d = normalizeDigits(fields.iqama.value).slice(0, 10); if (fields.iqama.value !== d) fields.iqama.value = d; });
fields.phone.addEventListener('input', () => { const v = fields.phone.value.replace(/[٠-٩]/g, d => String(d.charCodeAt(0) & 15)); if (v !== fields.phone.value) fields.phone.value = v; });

function invalid(field, message) {
  field.setAttribute('aria-invalid', 'true');
  supportError.textContent = message;
  supportError.hidden = false;
  field.focus();
}

supportForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (supportSubmit.disabled) return;
  Object.values(fields).forEach(field => field.removeAttribute('aria-invalid'));
  supportError.hidden = true;
  const name = fields.name.value.trim().replace(/\s+/g, ' ');
  const iqama = normalizeDigits(fields.iqama.value);
  const phone = fields.phone.value.replace(/[\s-]/g, '');
  if (name.split(' ').length < 3 || name.length < 6) return invalid(fields.name, 'اكتب اسم الطالب ثلاثيًا على الأقل (يفضّل رباعيًا).');
  if (iqama.length !== 10) return invalid(fields.iqama, 'رقم الإقامة مكوّن من ١٠ أرقام.');
  if (!fields.class.value) return invalid(fields.class, 'اختر فصل الطالب، أو «لا أعرف الفصل» في آخر القائمة.');
  if (phone && !/^\+?\d{8,15}$/.test(phone)) return invalid(fields.phone, 'رقم الجوال غير صحيح. مثال: 05xxxxxxxx');

  const done = ref => {
    $('#support-ref').innerHTML = '';
    $('#support-ref').append('رقم طلبك: ', element('bdi', null, `#${number.format(ref)}`));
    supportForm.hidden = true;
    $('#support-done').hidden = false;
    supportForm.reset();
    $('#support-done .primary-button').focus();
  };

  if (isPreview) { done(1); return; }
  supportSubmit.disabled = true; supportSubmit.classList.add('is-loading');
  try {
    const response = await fetch(`${config.supabaseUrl}/rest/v1/rpc/submit_parent_support`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: config.supabasePublishableKey, Authorization: `Bearer ${config.supabasePublishableKey}` },
      body: JSON.stringify({ p_name: name, p_iqama: iqama, p_class: fields.class.value && fields.class.value !== UNKNOWN_CLASS ? fields.class.value : null, p_phone: phone || null, p_note: fields.note.value.trim() || null }),
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error('Support request failed');
    const result = await response.json();
    if (result?.status === 429) { supportError.textContent = 'أرسلت عدة طلبات خلال وقت قصير. حاول بعد ساعة، أو تواصل مع المدرسة.'; supportError.hidden = false; return; }
    if (result?.status === 400) {
      const field = { name: fields.name, iqama: fields.iqama, class: fields.class, phone: fields.phone }[result.field] || fields.name;
      return invalid(field, 'تأكد من البيانات المكتوبة ثم أرسل مرة أخرى.');
    }
    if (result?.status !== 200) throw new Error('Unexpected response');
    done(result.ref);
  } catch {
    supportError.textContent = 'تعذّر إرسال الطلب الآن. تحقق من الاتصال وحاول مرة أخرى.';
    supportError.hidden = false;
  } finally {
    supportSubmit.disabled = false; supportSubmit.classList.remove('is-loading');
  }
});
