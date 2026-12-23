// صفحة المعلم: ترشيحات خيركم لطلاب حلقته في كل الدورات، والتكريم الفصلي.
// قواعد الحفظ والنقاط من وحدات الشكل الحالي وقاعدة البيانات نفسها؛ هنا العرض والاختيار فقط.
import { applySavedNominations, formatTestParts, nominationRoundLabels, nominationType, normalizeIdentityNumber, openRound } from '../assets/khairkom-model.mjs?v=nasfirst';
import { levelName, validLevel } from '../assets/khairkom-levels.mjs?v=1';
import { nomineesText, roundsText } from '../assets/khairkom-round-four.mjs?v=levels1';
import { semesterSummary } from '../assets/evaluation-model.mjs';
import { nomineeProblem } from './nominee-editor.mjs?v=1';
import { firstRound, roundList } from './admin-honors.mjs?v=1';

export const OWN_HONOR_TABS = { khairkom: 'ترشيحات خيركم', honors: 'التكريم الفصلي' };

// The teacher's saved nominations as a draft: student → { type, parts, identity, level }.
export const draftFrom = (rows, username, period) => new Map(rows.filter(r => r.teacher_username === username && !r.external).map(r => [r.student_id, { type: nominationType(period, r.test_parts), parts: [...r.test_parts || []], identity: r.identity_number || '', level: validLevel(r.recitation_level) ? r.recitation_level : null }]));
// The rows as save_khairkom_nominations_period takes them, in a fixed order so two drafts can be compared.
export const draftRows = (draft, period) => [...draft].sort(([a], [b]) => a.localeCompare(b)).map(([student_id, d]) => ({ student_id, test_parts: d.type === 'recitation' ? [] : [...d.parts].sort((a, b) => a - b), identity_number: normalizeIdentityNumber(d.identity),
  ...(openRound(period) ? { nomination_type: d.type } : {}), ...(period === 4 && d.type === 'recitation' ? { recitation_level: d.level } : {}) }));
export const draftProblems = (draft, period) => [...draft].map(([id, d]) => [id, nomineeProblem(d, period)]).filter(x => x[1]);

export function createTeacherHonors({ api, state, ui, editor }) {
  const { ar, esc, i, head, pressed, students, confirm, toast, guarded, errorText, failed, render, tabs } = ui;
  let context = null, access = null, round = 0, saved = null, draft = new Map(), status = new Map(), chosen = new Set(), note = '', on = false, asked = false, saving = false, turn = 0, problem = '', show = 'all', caret = 0;
  const honours = () => state().section === 'honors', me = () => state().me, ready = () => context?.who === who(), who = () => `${me().username}|${state().term.id}`;
  const isOpen = () => round === 1 ? state().weekOpen() : access?.[round] === true, levelsOnly = () => round === 4 && !isOpen() && access?.levels === true;
  const own = () => saved?.sets.find(s => s.teacher_username === me().username), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const kept = () => draftFrom(saved.rows, me().username, round), draftChanged = () => !!saved && !same(draftRows(draft, round), draftRows(kept(), round));
  const honored = () => context.honors.map(h => h.student_id), honorsChanged = () => !!context && (!same([...chosen].sort(), honored().sort()) || note.trim() !== (context.honors[0]?.note || '').trim() && chosen.size > 0);
  const unsaved = () => ready() && (draftChanged() || honorsChanged());
  const list = () => context.students.filter(s => s.active || draft.has(s.id)), mixed = () => new Set(list().map(s => s.source_class || '')).size > 1, student = id => context.students.find(s => s.id === id);
  const takeHonors = () => { chosen = new Set(honored()); note = context.honors[0]?.note || ''; };
  const waitBox = () => `<div class="wkno"><p role="status">${problem ? esc(problem) : 'جارٍ التحميل…'}</p>${problem ? '<button class="btn" data-a="thRetry">أعد المحاولة</button>' : ''}</div>`;
  const saveBar = (dirty, text, yes) => `<div class="khsv ${dirty ? 'on' : ''}"><p role="status">${text}</p>${dirty ? '<button class="btn l" data-a="thUndo">تراجع</button>' : ''}${yes ? `<button class="btn g" data-a="thSave" ${saving ? 'disabled' : ''}>${saving ? 'جارٍ الحفظ…' : yes}</button>` : ''}</div>`;

  // ---------- ترشيحات خيركم ----------
  const roundSelect = () => access ? `<select class="wk" id="khRound" aria-label="دورة الترشيح">${roundList(access).map(n => `<option value="${n}" ${n === round ? 'selected' : ''}>${nominationRoundLabels[n]}</option>`).join('')}</select> <span class="ck ${isOpen() ? 'y' : 'g'}">${isOpen() ? 'مفتوح' : `${i('lock')}مغلق`}</span>` : 'جمعية خيركم';
  function card(s, bad) {
    const d = draft.get(s.id), prior = status.get(s.id)?.prior || [], wrong = d && bad.get(s.id), can = isOpen() || levelsOnly() && d?.type === 'recitation';
    const text = wrong ? wrong : d ? d.type === 'recitation' ? `تلاوة${validLevel(d.level) ? `، ${levelName(d.level)}` : ''}` : `${openRound(round) ? 'حفظ، ' : ''}${formatTestParts(d.parts, round === 4 ? 3 : round)}` : prior.length ? `رُشّح في ${roundsText(prior)}` : 'غير مرشح';
    return `<button class="kc6 ${wrong ? 'bad6' : d ? 'on' : ''}" data-a="thPick" data-v="${esc(s.id)}" ${pressed(d)} ${can ? '' : 'disabled'}>${i(d ? 'medal' : 'user')}<span><b>${esc(s.full_name)}</b><small>${mixed() && s.source_class ? `${esc(s.source_class)}، ` : ''}${esc(text)}</small></span></button>`;
  }
  function khairkomPart() {
    if (!saved || saved.period !== round) return waitBox();
    const all = list(), n = draft.size, memo = [...draft.values()].filter(d => d.type !== 'recitation').length, bad = new Map(isOpen() || levelsOnly() ? draftProblems(draft, round) : []), dirty = draftChanged();
    const shown = all.filter(s => show === 'all' || (show === 'on') === draft.has(s.id));
    const guide = isOpen() ? 'اضغط على اسم الطالب، ثم اكتب رقم هويته وحدّد ما يُختبر فيه. وفي النهاية احفظ الترشيحات.' : levelsOnly() ? 'الترشيح مغلق، والمطلوب منك الآن مستوى التلاوة فقط. اضغط على المرشح للتلاوة واختر مستواه، ويُحفظ فورًا.' : round === 1 ? 'يُفتح هذا الترشيح مع الأسبوع. ترى هنا ما حفظته.' : 'أغلقت الإدارة هذا الترشيح. ترى هنا ما حفظته.';
    const line = dirty ? `تغييرات لم تُحفظ${n ? `، ${nomineesText(n)}` : ''}` : own() ? n ? `محفوظ، ${nomineesText(n)}` : 'محفوظ، راجعت ولا مرشحين' : 'لم تراجع هذه الدورة بعد';
    return `<div class="wkg"><aside class="wka" aria-label="ملخص الترشيح"><div class="avg khv"><span>${dirty ? 'مرشحون، قبل الحفظ' : 'المرشحون'}</span><b>${ar(n)}<small> من ${students(all.length)}</small></b>${openRound(round) && n ? `<small>حفظ ${ar(memo)}، وتلاوة ${ar(n - memo)}</small>` : ''}</div><p class="hint">${guide}</p>${bad.size ? `<ul class="fw">${[...bad].map(([id, why]) => `<li>${esc(student(id)?.full_name || 'طالب')}<small>${esc(why)}</small></li>`).join('')}</ul>` : ''}</aside>
      <div class="wkm"><div class="wkbar"><div class="seg" role="group" aria-label="أي الطلاب">${[['all', `الكل ${ar(all.length)}`], ['on', `المرشحون ${ar(n)}`], ['off', `الباقون ${ar(all.filter(s => !draft.has(s.id)).length)}`]].map(([v, t]) => `<button data-a="thShow" data-v="${v}" ${pressed(show === v)}>${t}</button>`).join('')}</div></div>
        <div class="wks kgs">${shown.map(s => card(s, bad)).join('') || `<p class="hint">${all.length ? 'لا أحد هنا.' : 'لم تُضف أسماء طلابك بعد.'}</p>`}</div>${saveBar(dirty, line, isOpen() && all.length && (dirty || !own()) ? n ? 'احفظ الترشيحات' : 'راجعت، ولا مرشحين' : '')}</div></div>`;
  }

  // ---------- التكريم الفصلي ----------
  function honorsPart() {
    const rows = semesterSummary(context.students, context.reviews, context.evaluations).filter(s => s.weeks > 0 && (s.active || chosen.has(s.id)));
    if (!rows.length) return '<div class="wkno"><p>تظهر نقاط طلابك هنا بعد اعتماد أول أسبوع، ثم تختار المكرّمين.</p></div>';
    const dirty = honorsChanged(), n = chosen.size;
    return `<div class="wkg"><aside class="wka" aria-label="قائمة التكريم"><div class="avg khs"><span>اخترت للتكريم</span><b>${ar(n)}<small> من ${students(rows.length)}</small></b></div><p class="hint">الترتيب بمجموع نقاط الأسابيع المعتمدة، والاختيار لك. انظر أيضًا إلى التحسن والاستمرار.</p>
      ${n ? `<ol class="tp">${rows.filter(s => chosen.has(s.id)).map(s => `<li><span>${esc(s.full_name)}</span><b>${ar(s.total)}</b></li>`).join('')}</ol>` : ''}<label>ملاحظة، إن أردت<textarea id="thNote" rows="3" maxlength="500">${esc(note)}</textarea></label></aside>
      <div class="wkm"><div class="rep wkt khsa kho" tabindex="0" aria-label="نقاط الفصل"><table><thead><tr><th></th><th>الطالب</th><th>نقاط الفصل</th><th>التحسن</th><th>الحفظ والمراجعة</th><th>الالتزام</th><th>أسابيع</th><th></th></tr></thead><tbody>${rows.map((s, k) => `<tr class="${chosen.has(s.id) ? 'on' : ''}"><td>${ar(k + 1)}</td><td><b>${esc(s.full_name)}</b></td><td class="t">${ar(s.total)}</td><td>${ar(s.improvement)}</td><td>${ar(s.memorization_revision)}</td><td>${ar(s.commitment)}</td><td>${ar(s.weeks)}</td><td class="e"><button class="btn s ${chosen.has(s.id) ? 'sa6' : 'x'}" data-a="thHonor" data-v="${esc(s.id)}" ${pressed(chosen.has(s.id))} aria-label="${esc(s.full_name)}">${i('star')}${chosen.has(s.id) ? 'مكرّم' : 'اختره'}</button></td></tr>`).join('')}</tbody></table></div>
      ${saveBar(dirty, dirty ? 'تغييرات لم تُحفظ' : context.honors.length ? 'القائمة محفوظة' : 'لم تختر أحدًا بعد', dirty ? 'احفظ القائمة' : '')}</div></div>`;
  }
  const page = () => `<div class="full wkp2 hnp">${head(honours() ? `${esc(state().term.name)}، حلقة ${esc(me().ring)}` : roundSelect(), OWN_HONOR_TABS[state().section], tabs())}${!ready() ? waitBox() : honours() ? honorsPart() : khairkomPart()}</div>`;

  // ---------- البيانات ----------
  async function load(quiet = false) {
    const mine = ++turn, term = state().term.id, username = me().username, key = who(); asked = true; if (!quiet) problem = '';
    try {
      const [next, open, latest] = await Promise.all([api.context(username, term), api.khairkomRoundState(term), round || api.khairkomLatestRound(term)]), at = round || firstRound(open, latest);
      const [data, prior] = await Promise.all([api.khairkom(term, at), at === 4 ? api.khairkomRoundFourStatus(term, username).catch(() => []) : []]);
      if (mine !== turn || quiet && (unsaved() || saving)) return; // work begun meanwhile stays as it is
      const fresh = { who: key, ...next }, set = { period: at, ...data }, unchanged = quiet && same([fresh, open, set], [context, access, saved]);
      context = fresh; access = open; round = at; saved = set; status = new Map((prior || []).map(r => [r.student_id, r]));
      draft = kept(); takeHonors(); if (on && !unchanged) render();
    } catch (error) { if (mine !== turn || failed(error) || quiet) return; problem = errorText(error); render(); }
  }
  const leave = () => confirm('تغييرات لم تُحفظ', 'هل تريد الانتقال وترك ما اخترته؟', 'انتقل دون حفظ', 'ابقَ هنا');
  const drop = () => { if (saved) draft = kept(); if (context) takeHonors(); };
  async function store(work) { saving = true; try { return await guarded(work); } finally { saving = false; render(); } }

  return {
    page, unsaved,
    mounted() { on = true; if (!asked) load(ready()); try { document.querySelector('#thNote')?.setSelectionRange(caret, caret); } catch { /* not focused */ } },
    left() { on = asked = false; }, refresh() { if (on && ready() && !unsaved() && !saving) load(true); },
    reset() { turn++; on = asked = saving = false; context = access = saved = null; round = 0; draft = new Map(); status = new Map(); chosen = new Set(); note = problem = ''; show = 'all'; },
    async mayLeave() { if (!unsaved()) return true; if (!await leave()) return false; drop(); return true; },
    async change(id, value) { if (draftChanged()) { if (!await leave()) return render(); drop(); } round = +value; saved = null; show = 'all'; load(); render(); },
    input(el) { if (el.id !== 'thNote') return false; caret = el.selectionStart; const before = honorsChanged(); note = el.value; if (before !== honorsChanged()) render(); return true; },
    actions: {
      thRetry() { load(); render(); }, thShow(v) { show = v; render(); }, thUndo() { drop(); render(); load(true); },
      thHonor(v) { if (!chosen.delete(v)) chosen.add(v); render(); },
      async thPick(v) {
        const s = student(v), d = draft.get(v), at = round, prior = status.get(v)?.prior || [];
        if (levelsOnly()) {
          const level = await editor.level({ title: `مستوى ${s.full_name}`, current: d.level }); if (!level) return;
          return store(async () => { const done = await api.saveKhairkomLevels(state().term.id, me().username, [{ student_id: v, level }]); if (done?.saved !== true) throw new Error('لم يصل تأكيد الحفظ. أعد فتح الصفحة للتأكد.'); saved = { ...saved, rows: saved.rows.map(r => r.student_id === v && r.teacher_username === me().username ? { ...r, recitation_level: level } : r) }; draft = kept(); toast(`حُفظ ${levelName(level)}`); });
        }
        const answer = await editor.open({ title: s.full_name, text: prior.length ? `رُشّح في ${esc(roundsText(prior))}، ويمكن ترشيحه مرة أخرى.` : '', period: at, value: d || {}, yes: d ? 'اعتمد التعديل' : 'رشّح الطالب', removable: !!d, checkIdentity: at === 4 ? number => api.khairkomCheckIdentity(state().term.id, me().username, v, number) : null });
        if (!answer.value || at !== round) return;
        if (answer.value === 'remove') draft.delete(v); else draft.set(v, { type: answer.type, parts: answer.parts, identity: answer.identity, level: answer.level });
        render();
      },
      async thSave() {
        if (saving) return; const term = state().term.id, username = me().username;
        if (honours()) {
          if (!chosen.size && !await confirm('مسح قائمة التكريم؟', 'لن يبقى أي طالب في قائمة التكريم المحفوظة.', 'امسح القائمة')) return;
          return store(async () => { await api.honors({ p_teacher: username, p_term: term, p_students: [...chosen], p_note: note.trim() }); context = { ...context, honors: [...chosen].map(student_id => ({ student_id, note: note.trim() })) }; toast('حُفظت قائمة التكريم'); });
        }
        const bad = draftProblems(draft, round); if (bad.length) return toast(`${student(bad[0][0])?.full_name || 'طالب'}: ${bad[0][1]}`);
        const rows = draftRows(draft, round), at = round;
        if (!rows.length && !await confirm('لا مرشحين في حلقتك؟', `يُسجّل أنك راجعت ${nominationRoundLabels[at]} ولا يوجد مرشحون.`, 'سجّل المراجعة')) return;
        return store(async () => { const done = await api.saveKhairkom({ p_period: at, p_teacher: username, p_term: term, p_rows: rows, p_version: own()?.version || 0 }); saved = { ...applySavedNominations(saved, done, username, term, rows), period: at }; draft = kept(); toast(rows.length ? `حُفظت الترشيحات، ${nomineesText(rows.length)}` : 'سُجّلت المراجعة'); });
      },
    },
  };
}
