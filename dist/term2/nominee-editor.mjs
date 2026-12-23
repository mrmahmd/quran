// نافذة ترشيح طالب لجمعية خيركم: نوع الترشيح، ورقم الهوية، والأجزاء أو مستوى التلاوة.
// يستخدمها المعلم في حلقته، والإدارة عند تعديل مرشح أو إضافته. قواعد الأجزاء والهوية من وحدات الشكل الحالي.
import { formatTestParts, juzName, juzSurahs, normalizeIdentityNumber, openRound, testPartOptions, validIdentityNumber, validTestParts } from '../assets/khairkom-model.mjs?v=nasfirst';
import { LEVEL_STAGES, levelInfo, validLevel } from '../assets/khairkom-levels.mjs?v=1';
import { roundsText } from '../assets/khairkom-round-four.mjs?v=levels1';

const QUICK = [['عمّ فقط', [30]], ['تبارك وعمّ', [29, 30]], ['آخر ٣ أجزاء', [28, 29, 30]], ['آخر ٥ أجزاء', [26, 27, 28, 29, 30]], ['امسح', []]];
const ID_HINT = 'من ٦ إلى ٢٠ رقمًا';

// What still stops a nomination from being saved, in the words the form shows ('' when it is ready).
export function nomineeProblem({ type, parts, identity, level }, period, { withLevel = period === 4 } = {}) {
  if (!validIdentityNumber(identity)) return 'اكتب رقم هوية صحيحًا، من ٦ إلى ٢٠ رقمًا.';
  if (type === 'recitation') return withLevel && !validLevel(level) ? 'اختر مستوى التلاوة، من ١ إلى ١٤.' : '';
  return validTestParts(parts, period) ? '' : 'اختر جزءًا واحدًا على الأقل.';
}

export function createNomineeEditor({ ar, esc, pressed, ask, buttons }) {
  let work = null, check = null, turn = 0, timer = 0;
  const $ = query => document.querySelector(`#dlg ${query}`);
  const levels = () => `<div class="khl">${LEVEL_STAGES.map(stage => `<h3>${esc(stage.title)}</h3>${stage.levels.map(no => `<button type="button" data-a="neLevel" data-v="${no}"><b>${ar(no)}</b><span>${esc(levelInfo(no).syllabus)}</span></button>`).join('')}`).join('')}</div>`;
  function sync() {
    for (const b of document.querySelectorAll('#dlg [data-a=neType]')) b.setAttribute('aria-pressed', b.dataset.v === work.type);
    for (const b of document.querySelectorAll('#dlg [data-a=nePart]')) b.setAttribute('aria-pressed', work.parts.has(+b.dataset.v));
    for (const b of document.querySelectorAll('#dlg [data-a=neLevel]')) b.setAttribute('aria-pressed', +b.dataset.v === work.level);
    if ($('#neParts')) $('#neParts').hidden = work.type === 'recitation';
    if ($('#neLevels')) $('#neLevels').hidden = work.type !== 'recitation';
    if ($('#neSum')) $('#neSum').textContent = work.parts.size ? formatTestParts([...work.parts], work.period) : 'لم تختر أجزاء بعد';
    if ($('#dbad')) $('#dbad').hidden = true;
  }
  function note(text, tone = '') { const box = $('#neNote'); if (box) { box.textContent = text; box.className = tone; } }
  function identity(value) {
    clearTimeout(timer); const mine = ++turn, number = normalizeIdentityNumber(value);
    if (!number) return note(ID_HINT);
    if (!validIdentityNumber(number)) return note('الرقم غير مكتمل، ' + ID_HINT, 'dn');
    if (!check) return note('الرقم صحيح', 'up');
    note('جارٍ التحقق من الرقم…');
    timer = setTimeout(async () => {
      try { const found = await check(number); if (mine === turn) note(found?.prior?.length ? `الرقم صحيح. رُشّح صاحبه في ${roundsText(found.prior)}، ويمكن ترشيحه الآن` : 'الرقم صحيح', 'up'); }
      catch { if (mine === turn) note('تعذر التحقق الآن، ونتحقق عند الحفظ'); }
    }, 450);
  }
  return {
    // Resolves with { value: '' | 'yes' | 'remove', type, parts, identity, level } and the fields of `before`.
    async open({ title, text = '', before = '', period, value = {}, withLevel = period === 4, yes = 'احفظ', removable = false, need = () => '', checkIdentity = null }) {
      work = { period, type: value.type || 'memorization', parts: new Set(value.parts || []), level: validLevel(value.level) ? value.level : null }; check = checkIdentity;
      const options = testPartOptions(period).filter(n => n < 31).reverse(), pick = answer => ({ type: work.type, parts: work.type === 'recitation' ? [] : [...work.parts].sort((a, b) => a - b), identity: normalizeIdentityNumber(answer.identity), level: work.type === 'recitation' ? work.level : null });
      const wait = ask(`<div class="khe"><h2>${esc(title)}</h2>${text ? `<p class="hint">${text}</p>` : ''}${before}
        <div class="kh2">${openRound(period) ? `<div class="kht"><span>نوع الترشيح</span><div class="seg" role="group" aria-label="نوع الترشيح">${[['memorization', 'حفظ'], ['recitation', 'تحسين التلاوة']].map(([v, t]) => `<button type="button" data-a="neType" data-v="${v}">${t}</button>`).join('')}</div></div>` : ''}
        <label>رقم هوية الطالب<input id="neId" name="identity" inputmode="numeric" dir="ltr" autocomplete="off" maxlength="25" value="${esc(value.identity || '')}"><small id="neNote" role="status">${ID_HINT}</small></label></div>
        <section id="neParts"><div class="khq"><b>أجزاء الاختبار</b>${QUICK.map(([t], k) => `<button type="button" class="btn x s" data-a="neQuick" data-v="${k}">${t}</button>`).join('')}</div>
          <div class="khj">${openRound(period) ? '<button type="button" class="all" data-a="nePart" data-v="31">من الناس للضحى</button>' : ''}${options.map(n => `<button type="button" data-a="nePart" data-v="${n}" title="${esc(juzSurahs(n))}"><b>${ar(n)}</b><span>${esc(juzName(n).replace('جزء ', ''))}</span></button>`).join('')}</div><p class="khm" id="neSum" role="status"></p></section>
        ${withLevel ? `<section id="neLevels"><b>مستوى التلاوة</b>${levels()}</section>` : ''}
        <div class="act kha"><button class="btn" value="yes">${yes}</button>${removable ? '<button class="btn x rm" value="remove" formnovalidate>ألغِ الترشيح</button>' : ''}<button class="btn x" value="no" formnovalidate>رجوع</button></div></div>`,
      { need: (fields, pressedButton) => pressedButton === 'remove' ? '' : need(fields) || nomineeProblem(pick(fields), period, { withLevel }) });
      sync(); if (value.identity) identity(value.identity);
      const answer = await wait; clearTimeout(timer); turn++;
      return { ...answer, ...pick(answer) };
    },
    // The level alone, for a saved recitation nominee. Resolves with the level, or null.
    async level({ title, text = '', current = null }) {
      work = { period: 4, type: 'recitation', parts: new Set(), level: validLevel(current) ? current : null }; check = null;
      const wait = ask(`<div class="khe"><h2>${esc(title)}</h2>${text ? `<p class="hint">${text}</p>` : ''}${levels()}${buttons('احفظ المستوى')}</div>`, { need: () => validLevel(work.level) ? '' : 'اختر مستوى من ١ إلى ١٤.' });
      sync(); $('[aria-pressed=true]')?.scrollIntoView({ block: 'center' });
      return (await wait).value ? work.level : null;
    },
    input(el) { if (el.id !== 'neId') return false; identity(el.value); return true; },
    actions: {
      neType(v) { work.type = v; sync(); }, neLevel(v) { work.level = +v; sync(); },
      nePart(v) { const n = +v; if (!work.parts.delete(n)) work.parts.add(n); sync(); },
      neQuick(v) { work.parts = new Set(QUICK[+v][1]); sync(); },
    },
  };
}
