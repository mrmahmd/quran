import { monthlyAmount, compare } from './monthly-comparison-model.mjs?v=periods3c';
import { monthlyRangeText, SURAHS } from './monthly-model.mjs?v=periods3c';
import { revisionFromSurahs } from './revision-surahs.mjs?v=periods3c';

// The report shows the periods the administration made visible (parent_report_lookup returns null for
// the others). Hidden or unwritten periods at the end are left out; an earlier visible period with no
// record shows «لم يُسجَّل».
const PARTS = ['الفترة الأولى', 'الفترة الثانية', 'الفترة الثالثة'];
// School weeks of the second and third periods this term (period-one-model.mjs periodWeeks: 1, 4, 8).
// The first period is compared by totals, as in the administration's comparison; later periods by the
// average ayat per week, because they differ in length.
const PERIOD_WEEKS = [null, 4, 8];
function reportParts(months) {
  let last = months.length - 1;
  while (last >= 0 && !months[last]) last -= 1;
  return months.slice(0, last + 1).map((month, index) => ({ month, name: PARTS[index], index }));
}
const pairWeeks = parts => parts.length >= 2 && PERIOD_WEEKS[parts.at(-2).index] ? [PERIOD_WEEKS[parts.at(-2).index], PERIOD_WEEKS[parts.at(-1).index]] : null;
const both = parts => parts.length === 1 ? parts[0].name : parts.length === 2 ? 'الفترتين' : 'الفترات الثلاث';
const perWeek = new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 1 });
import { teacherWhatsappLink } from './parent-contact.mjs?v=1';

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
      null, // the third period: hidden from parents until the administration shows it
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

const totalOf = amounts => amounts.some(a => a.count !== null) ? amounts.reduce((sum, a) => sum + (a.count ?? 0), 0) : null;

function kpi({ label, accent, value, unit, note, trend }) {
  const card = element('div', `kpi${trend ? ' trend' : ''}`);
  const head = element('span', 'kpi-label');
  if (accent) { const dot = element('i'); dot.style.setProperty('--accent', accent); head.append(dot); }
  head.append(label);
  const line = element('div', 'kpi-value');
  if (trend) line.append(element('span', 'trend-arrow', trend));
  const big = element('b', null, value === null ? '—' : '');
  line.append(big);
  if (unit && value !== null) line.append(element('span', null, unit));
  card.append(head, line);
  if (note) card.append(element('small', null, note));
  if (typeof value === 'number') countUp(big, value);
  else if (value !== null) big.textContent = value;
  return card;
}

// How much the latest period moved: ayat per week when the periods are compared by weeks, otherwise ayat.
const moved = result => result.weeklyChange ?? result.change;
const unit = (result, up) => result.weeklyChange !== null ? (up ? 'آية في الأسبوع زيادة' : 'آية في الأسبوع أقل') : (up ? 'آية زيادة' : 'آية أقل');

function trendCard(result, parts) {
  const { state } = result;
  if (parts.length < 2) return kpi({ label: 'اتجاه الحفظ', value: '—', trend: '•', note: 'يظهر عند إضافة فترة ثانية للتقرير' });
  const [a, b] = parts.slice(-2).map(part => part.name);
  if (state === 'unavailable') return kpi({ label: 'اتجاه الحفظ', value: '—', trend: '•', note: `يظهر عند تسجيل مقدار ${a} و${b} بالأرقام` });
  if (state === 'same') return kpi({ label: 'اتجاه الحفظ', value: 'ثابت', trend: '=', note: `نفس المقدار في ${a} و${b}` });
  const up = state === 'new' || moved(result) > 0;
  return kpi({ label: 'اتجاه الحفظ', value: perWeek.format(Math.abs(moved(result))), unit: unit(result, up), trend: up ? '↑' : '↓',
    note: `${b} مقارنة ب${a}${result.weeklyChange !== null ? ' (متوسط الأسبوع)' : ''}` });
}

function deltaBadge(result, parts) {
  if (parts.length < 2 || result.state === 'unavailable') return element('span', 'delta', 'مقارنة غير متاحة');
  if (result.state === 'same') return element('span', 'delta', 'ثابت');
  const up = result.state === 'new' || moved(result) > 0;
  return element('span', `delta ${up ? 'up' : 'down'}`, `${up ? '↑ أكثر' : '↓ أقل'} ${perWeek.format(Math.abs(moved(result)))} ${result.weeklyChange !== null ? 'آية في الأسبوع' : 'آية'}`);
}

function renderTrack(kind, title, icon, parts) {
  const amounts = parts.map(({ month }) => month ? monthlyAmount(month[kind]) : { count: null, label: 'لم يُسجَّل' });
  const result = parts.length >= 2 ? compare(amounts.at(-2), amounts.at(-1), pairWeeks(parts)) : { state: 'unavailable', change: null, weeklyChange: null };
  const section = element('section', `track ${kind}`);
  const head = element('div', 'track-head');
  const h3 = element('h3');
  h3.append(element('span', null, icon), title);
  head.append(h3, deltaBadge(result, parts));
  section.append(head);

  const max = Math.max(1, ...amounts.map(a => a.count ?? 0));
  if (amounts.some(a => a.count !== null)) {
    const bars = element('div', 'bars');
    bars.setAttribute('aria-hidden', 'true');
    amounts.forEach((a, index) => {
      const row = element('div', 'bar-row');
      const bar = element('div', 'bar');
      const fill = element('i');
      fill.style.setProperty('--w', `${a.count ? Math.max(4, a.count * 100 / max) : 0}%`);
      bar.append(fill);
      row.append(element('span', null, parts[index].name), bar, element('b', null, a.count === null ? '—' : `${number.format(a.count)} آية`));
      bars.append(row);
    });
    section.append(bars);
  }

  const list = element('div', 'months');
  amounts.forEach(({ count, label }, index) => {
    const card = element('div', 'month');
    const header = element('div', 'month-header');
    header.append(element('strong', null, parts[index].name));
    if (count !== null) header.append(element('span', null, `${number.format(count)} آية`));
    card.append(header, element('p', `range${count === null && !label.startsWith('من') ? ' muted' : ''}`, label));
    list.append(card);
  });
  section.append(list);
  return { section, amounts, result };
}

function cheerText(firstName, result, parts) {
  if (parts.length < 2) return '';
  const latest = parts.at(-1).name, { state } = result;
  if (state === 'up') return `ما شاء الله! زاد حفظ ${firstName} في ${latest}. تشجيعكم سرّ استمراره.`;
  if (state === 'new') return `بداية مباركة! بدأ ${firstName} الحفظ في ${latest} بـ ${number.format(result.change)} آية.`;
  if (state === 'same') return `ثبات جميل من ${firstName} على نفس المعدل، بارك الله فيه.`;
  if (state === 'down') return `قلّ معدل الحفظ قليلًا في ${latest}؛ متابعتكم اليومية في البيت تعيد ${firstName} إلى نشاطه بإذن الله.`;
  return '';
}

function surahsCovered(months) {
  const numbers = new Set();
  months.forEach(month => {
    const value = month?.memorization;
    if (!value || monthlyAmount(value).count === null || !value.range) return;
    const { from_surah: from, to_surah: to } = value.range;
    for (let s = Math.min(from, to); s <= Math.max(from, to); s += 1) numbers.add(s);
  });
  return [...numbers].sort((a, b) => a - b);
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

function showReport({ name, months, teacher }) {
  const cleanName = String(name).trim();
  const firstName = cleanName.split(/\s+/)[0] || 'ابنكم';
  studentName.textContent = cleanName;
  $('#student-initial').textContent = firstName.charAt(0);

  const parts = reportParts(months);
  const memorization = renderTrack('memorization', 'الحفظ', '✦', parts);
  const revision = renderTrack('revision', 'المراجعة', '↻', parts);
  $('#tracks').replaceChildren(memorization.section, revision.section);

  const memTotal = totalOf(memorization.amounts), revTotal = totalOf(revision.amounts);
  $('#kpis').replaceChildren(
    kpi({ label: `حفظ جديد في ${both(parts)}`, accent: '#00718a', value: memTotal, unit: 'آية', note: memTotal === null ? 'لم يُسجَّل بالأرقام' : `مجموع ${parts.map(part => part.name).join(' و')}` }),
    kpi({ label: `مراجعة في ${both(parts)}`, accent: '#a8742f', value: revTotal, unit: 'آية', note: revTotal === null ? 'لم يُسجَّل بالأرقام' : `مجموع ${parts.map(part => part.name).join(' و')}` }),
    trendCard(memorization.result, parts),
  );

  const cheer = cheerText(firstName, memorization.result, parts);
  $('#cheer').textContent = cheer;
  $('#cheer').hidden = !cheer;
  renderTeacher(teacher, cleanName, firstName);

  const surahs = surahsCovered(months);
  $('#surahs').hidden = !surahs.length;
  $('#surah-chips').replaceChildren(...surahs.map(n => element('span', null, SURAHS[n - 1]?.name || String(n))));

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
