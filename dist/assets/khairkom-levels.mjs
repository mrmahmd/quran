// مسار «تحسين التلاوة» لجمعية خيركم: ١٤ مستوى (khairkom-recitation-levels.sql).
// The teacher picks one level for every recitation nominee; the administration sees it and may set it.
// Shared by the round-four sheet (khairkom-round-four.mjs), the admin page and the printed report.

const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const num = value => new Intl.NumberFormat('ar-EG').format(value);

// kind: base = القاعدة النورانية · recite = تلاوة · memorize = حفظ · both = تلاوة وحفظ
export const RECITATION_LEVELS = [
  { no: 1, name: 'الأول', kind: 'base', syllabus: 'القاعدة النورانية' },
  { no: 2, name: 'الثاني', kind: 'recite', syllabus: 'تلاوة سورة الفاتحة ومن سورة الناس إلى سورة النبأ' },
  { no: 3, name: 'الثالث', kind: 'recite', syllabus: 'تلاوة من سورة المرسلات إلى سورة الملك' },
  { no: 4, name: 'الرابع', kind: 'recite', syllabus: 'تلاوة من سورة التحريم إلى سورة المجادلة' },
  { no: 5, name: 'الخامس', kind: 'recite', syllabus: 'تلاوة من سورة الحديد إلى سورة ق' },
  { no: 6, name: 'السادس', kind: 'memorize', syllabus: 'حفظ من سورة الناس إلى سورة الضحى' },
  { no: 7, name: 'السابع', kind: 'both', syllabus: 'تلاوة سورة الفاتحة ومن سورة الناس إلى سورة ق، وحفظ سورة الفاتحة ومن سورة الناس إلى سورة الضحى' },
  { no: 8, name: 'الثامن', kind: 'recite', syllabus: 'تلاوة من سورة الحجرات إلى سورة الصافات' },
  { no: 9, name: 'التاسع', kind: 'recite', syllabus: 'تلاوة من سورة يس إلى سورة الشعراء' },
  { no: 10, name: 'العاشر', kind: 'recite', syllabus: 'تلاوة من سورة الفرقان إلى سورة الإسراء' },
  { no: 11, name: 'الحادي عشر', kind: 'recite', syllabus: 'تلاوة من سورة النحل إلى سورة يونس' },
  { no: 12, name: 'الثاني عشر', kind: 'recite', syllabus: 'تلاوة من سورة التوبة إلى سورة المائدة' },
  { no: 13, name: 'الثالث عشر', kind: 'recite', syllabus: 'تلاوة من سورة النساء إلى سورة البقرة' },
  { no: 14, name: 'الرابع عشر', kind: 'recite', syllabus: 'تلاوة من سورة الناس إلى سورة البقرة' },
];

export const LEVEL_KINDS = { base: 'تأسيس', recite: 'تلاوة', memorize: 'حفظ', both: 'تلاوة وحفظ' };

// The track in three stages, as the teacher reads it from the start of the Mushaf's end to its beginning.
export const LEVEL_STAGES = [
  { title: 'البداية', hint: 'تعلّم الحروف والقراءة', levels: [1] },
  { title: 'من الناس إلى ق', hint: 'المفصّل، مع حفظ من الناس إلى الضحى', levels: [2, 3, 4, 5, 6, 7] },
  { title: 'بقية المصحف', hint: 'حتى سورة البقرة ثم ختمة كاملة', levels: [8, 9, 10, 11, 12, 13, 14] },
];

export const validLevel = value => Number.isInteger(value) && value >= 1 && value <= 14;
export const levelInfo = value => RECITATION_LEVELS.find(level => level.no === Number(value)) || null;

// «المستوى الثالث»
export function levelName(value) {
  const level = levelInfo(value);
  return level ? `المستوى ${level.name}` : 'لم يُحدَّد المستوى';
}

// «المستوى الثالث: تلاوة من سورة المرسلات إلى سورة الملك»
export function levelLabel(value) {
  const level = levelInfo(value);
  return level ? `المستوى ${level.name}: ${level.syllabus}` : 'لم يُحدَّد المستوى';
}

// Recitation rows (test_parts empty) of round 4 that still have no level.
export function missingLevels(rows = []) {
  return rows.filter(row => Array.isArray(row.test_parts) && row.test_parts.length === 0 && !row.external && !validLevel(row.recitation_level));
}

// The 14 tiles, grouped by stage. Clicks are handled by the caller through [data-level].
export function levelGridMarkup(selected, { disabled = false } = {}) {
  return `<div class="lv-path">${LEVEL_STAGES.map((stage, index) => `<section class="lv-stage">
    <header><b>${num(index + 1)}</b><div><strong>${esc(stage.title)}</strong><small>${esc(stage.hint)}</small></div></header>
    <div class="lv-grid">${stage.levels.map(no => {
      const level = levelInfo(no), on = Number(selected) === no;
      return `<button type="button" class="lv-tile is-${level.kind} ${on ? 'is-on' : ''}" data-level="${no}" role="radio" aria-checked="${on}" ${disabled ? 'disabled' : ''}>
        <span class="lv-no" aria-hidden="true">${num(no)}</span>
        <span class="lv-body"><strong>المستوى ${esc(level.name)}</strong><small>${esc(level.syllabus)}</small></span>
        <span class="lv-kind">${esc(LEVEL_KINDS[level.kind])}</span></button>`;
    }).join('')}</div></section>`).join('')}</div>`;
}

// A small chip for tables and cards.
export function levelChip(value) {
  const level = levelInfo(value);
  if (!level) return '<span class="lv-chip is-missing">⚠ لم يُحدَّد المستوى</span>';
  return `<span class="lv-chip is-${level.kind}" title="${esc(level.syllabus)}"><b>${num(level.no)}</b>المستوى ${esc(level.name)}</span>`;
}

// A sheet with only the level. Resolves with the saved level, or null when closed.
// save(level) must persist it and may throw an error with an Arabic message.
export function openLevelDialog({ host = document.body, studentName, subtitle = '', current = null, save }) {
  return new Promise(resolve => {
    let chosen = validLevel(Number(current)) ? Number(current) : null, done = null;
    const dialog = document.createElement('dialog');
    dialog.className = 'r4-dialog lv-dialog';
    dialog.setAttribute('dir', 'rtl');
    dialog.innerHTML = `<form method="dialog" novalidate>
      <header class="r4-dialog-head lv-head"><span class="r4-avatar" aria-hidden="true">🎙</span><div><p>مسار تحسين التلاوة · جمعية خيركم</p><h2>${esc(studentName)}</h2>${subtitle ? `<small>${esc(subtitle)}</small>` : ''}</div><button type="button" class="r4-x" data-lv-close aria-label="إغلاق">×</button></header>
      <p class="lv-intro">اختر المستوى الذي يناسب الطالب الآن. يظهر تحت كل مستوى مقرره كما في جدول الجمعية.</p>
      <div role="radiogroup" aria-label="مستوى تحسين التلاوة">${levelGridMarkup(chosen)}</div>
      <footer class="r4-dialog-foot lv-foot"><p class="lv-pick" data-lv-pick aria-live="polite"></p><p class="r4-form-error" role="alert"></p>
        <div><button type="submit" class="r4-save lv-save" data-lv-save>✓ حفظ المستوى</button><button type="button" class="light-button" data-lv-close>رجوع</button></div></footer>
    </form>`;
    host.append(dialog);
    const error = dialog.querySelector('.r4-form-error'), button = dialog.querySelector('[data-lv-save]');
    const sync = () => {
      dialog.querySelectorAll('[data-level]').forEach(tile => { const on = Number(tile.dataset.level) === chosen; tile.classList.toggle('is-on', on); tile.setAttribute('aria-checked', on); });
      dialog.querySelector('[data-lv-pick]').textContent = chosen ? `اختيارك: ${levelLabel(chosen)}` : 'لم تختر مستوى بعد.';
      button.disabled = !chosen;
    };
    dialog.addEventListener('click', event => {
      if (event.target === dialog || event.target.closest('[data-lv-close]')) { dialog.close(); return; }
      const tile = event.target.closest('[data-level]');
      if (tile && !tile.disabled) { chosen = Number(tile.dataset.level); error.textContent = ''; sync(); }
    });
    dialog.querySelector('form').addEventListener('submit', async event => {
      event.preventDefault();
      if (!chosen) { error.textContent = 'اختر مستوى من ١ إلى ١٤.'; return; }
      button.disabled = true; button.textContent = 'جارٍ الحفظ…';
      try { await save(chosen); done = chosen; dialog.close(); }
      catch (e) {
        error.textContent = e?.message && /[؀-ۿ]/.test(e.message) ? e.message : 'تعذر حفظ المستوى. أعد المحاولة.';
        button.disabled = false; button.textContent = '✓ حفظ المستوى';
      }
    });
    dialog.addEventListener('close', () => { dialog.remove(); resolve(done); });
    sync();
    dialog.showModal();
    dialog.querySelector('.lv-tile.is-on')?.scrollIntoView({ block: 'center' });
  });
}
