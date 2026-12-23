// الرسائل عند الإدارة: صندوق واحد لأولياء الأمور والمعلمين. القائمة في جانب، والرسالة وما يلزمها في الجانب الآخر.
// المطابقة والقرارات من نفس وحدات الشكل الحالي، فالنتيجة واحدة في الشكلين.
import { holdsNumber, parentMessage, searchSeed, whatsappNumberFor } from '../assets/support-inbox-view.mjs?v=4';
import { classRoster, currentMatches, normalizeName, rankCandidates } from '../assets/support-match.mjs?v=2';
import { ISSUE_CATEGORIES, splitBlocked, STATUS_LABELS, teacherMessage } from '../assets/platform-issues-view.mjs?v=4';
import { priorLines } from '../assets/khairkom-round-four.mjs?v=levels1';

export const MESSAGE_TABS = { supportInbox: 'أولياء الأمور', platformIssues: 'المعلمون' };
const FILTERS = { open: 'بانتظارك', closed: 'انتهت', all: 'الكل' };
const PARENT = 'supportInbox';

// What one parent's request needs: whose number is it now, is the name in the class the parent wrote, and who else is like it.
export function parentCase(row, directory) {
  const roster = classRoster(row, directory), matches = roster.filter(s => s.level);
  return { state: !row.current ? 'none' : currentMatches(row, row.current) ? 'ok' : 'wrong', roster, matches,
    similar: matches.length ? [] : rankCandidates(row, directory).filter(s => !s.sameClass) };
}
// The same rule as the platform's own search: every written word somewhere in the name, whatever the spelling of its letters.
export function findStudents(query, directory, limit = 15) {
  const words = normalizeName(query); if (!words.length) return [];
  return directory.filter(s => { const name = normalizeName(s.name).join(''); return words.every(w => name.includes(w)); }).slice(0, limit);
}

export function createAdminMessages({ api, state, ui }) {
  const { ar, esc, i, head, pressed, students, ask, buttons, confirm, toast, guarded, errorText, failed, render, day } = ui;
  let rows = null, directory = null, problem = '', on = false, turn = 0, asked = false, filter = 'open', find = '', reading = false, seek = null, caret = 0;
  const picked = {}, drafts = new Map(), unfolded = new Set();
  const tab = () => state().section, isOpen = r => r.status === 'open' || r.status === 'new';
  const dateOf = value => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date(value));
  const time = value => dateOf(value) === dateOf(Date.now()) ? new Intl.DateTimeFormat('ar-EG', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' }).format(new Date(value)) : day(dateOf(value));
  const title = r => tab() === PARENT ? r.student_name : r.teacher_name;
  const under = r => tab() === PARENT ? r.note || (r.class_name ? `فصل ${r.class_name}، التقرير لا يظهر` : 'التقرير لا يظهر') : r.message;
  const all = () => rows?.[tab()] || [];
  const shown = () => { const q = normalizeName(find); return all().filter(r => (filter === 'all' || (filter === 'open') === isOpen(r)) && (!find.trim() || String(r.iqama || '').includes(find.trim()) || q.length && q.every(w => normalizeName([title(r), under(r), r.ring, r.student_name, ISSUE_CATEGORIES[r.category]].join(' ')).join('').includes(w)))); };
  const current = () => all().find(r => r.id === picked[tab()]) || shown()[0] || null;
  const linkOut = (number, text, label) => number ? `<a class="btn l wa" target="_blank" rel="noopener" href="https://wa.me/${number}?text=${encodeURIComponent(text)}">${i('msg')}${label}</a>` : '';
  const latin = value => `<bdi dir="ltr">${esc(value)}</bdi>`;

  // ---------- ولي الأمر ----------
  const where = s => [s.teacher && esc(s.teacher), (s.school_class || s.ring_class) && `فصل ${latin(s.school_class || s.ring_class)}`].filter(Boolean).join('، ');
  function studentLine(row, s, tag = '') {
    const mine = holdsNumber(row, s);
    return `<li><div><b>${esc(s.name)}</b><small>${where(s)}</small></div>${tag ? `<span class="ck g">${esc(tag)}</span>` : ''}<span class="ck ${mine ? 'y' : s.linked ? 'm' : 'g'}">${mine ? 'الرقم مربوط به' : s.linked ? 'له رقم آخر' : 'بدون رقم'}</span>${isOpen(row) && !mine ? `<button class="btn s" data-a="msLink" data-v="${esc(s.id)}" aria-label="ربط الرقم بالطالب ${esc(s.name)}">اربطه</button>` : ''}</li>`;
  }
  const step = (tone, question, answer, more = '') => `<section class="stp ${tone}"><h3>${question}</h3><p>${answer}</p>${more}</section>`;
  function parentBody(row) {
    if (!isOpen(row)) return `<div class="msb">${step('ok', 'النتيجة', row.linked_student ? `رُبط الرقم بالطالب <b>${esc(row.linked_student)}</b>، والتقرير متاح لولي الأمر.` : 'أُغلق الطلب دون ربط رقم.')}</div>`;
    const now = row.current, holder = now ? `<b>${esc(now.name)}</b>${now.teacher ? ` (${esc(now.teacher)}${now.class ? `، ${latin(now.class)}` : ''})` : ''}` : '';
    if (!directory) return `<div class="msb"><p class="hint" role="status">جارٍ مقارنة الاسم بطلاب المنصة…</p></div>`;
    const c = parentCase(row, directory), cls = row.class_name ? latin(row.class_name) : '';
    const first = step(c.state === 'ok' ? 'ok' : 'no', 'لمن الرقم الآن؟', c.state === 'none' ? 'غير مربوط بأي طالب، لذلك لا يظهر التقرير.' : c.state === 'ok' ? `مربوط بـ ${holder}، وهو الاسم الذي كتبه ولي الأمر.` : `مربوط بـ ${holder}، وهذا اسم آخر. غالبًا الربط خاطئ.`);
    const list = c.matches.length ? `<ul class="stu">${c.matches.map(s => studentLine(row, s, s.label)).join('')}</ul>` : '';
    const whole = c.roster.length ? `<details data-ms="${row.id}" ${unfolded.has(row.id) ? 'open' : ''}><summary>كل طلاب الفصل، ${students(c.roster.length)}</summary><ul class="stu">${c.roster.map(s => studentLine(row, s)).join('')}</ul></details>` : '';
    const second = step(c.matches.length ? 'ok' : 'no', 'هل الطالب في الفصل المكتوب؟', !cls ? 'لم يكتب ولي الأمر الفصل.' : c.matches.length ? `نعم، الاسم موجود في فصل ${cls}.` : c.roster.length ? `لا، الاسم غير موجود في فصل ${cls}.` : `لا يوجد طلاب في فصل ${cls} على المنصة.`, list + whole);
    const text = seek?.id === row.id ? seek.text : searchSeed(row.student_name);
    const third = `<section class="stp"><h3>${c.similar.length ? 'أسماء مشابهة، أو ابحث بنفسك' : 'ابحث بنفسك'}</h3>${c.similar.length ? `<ul class="stu">${c.similar.map(s => studentLine(row, s, s.label)).join('')}</ul>` : ''}<input id="msSeek" type="search" value="${esc(text)}" aria-label="ابحث عن طالب بالاسم" placeholder="الاسم الأول واسم الأب" autocomplete="off"><div id="msFound">${seek?.id === row.id ? found(row) : ''}</div></section>`;
    return `<div class="msb">${first}${second}${third}</div>`;
  }
  const found = row => { const list = findStudents(seek?.text || '', directory || []); return list.length ? `<ul class="stu">${list.map(s => studentLine(row, s)).join('')}</ul>` : `<p class="hint">${seek?.text.trim() ? 'لا يوجد طالب بهذا الاسم. جرّب جزءًا أقصر منه.' : 'اكتب جزءًا من الاسم.'}</p>`; };
  function parentDetail(row) {
    const message = parentMessage(row, row.linked_student, new URL('../parent-report.html', location.href).href);
    return `<div class="msh"><div><h2>${esc(row.student_name)}</h2><small>طلب رقم ${ar(row.id)}، ${time(row.created_at)}</small></div><span class="ck ${isOpen(row) ? 'm' : 'y'}">${isOpen(row) ? 'بانتظارك' : `${i('check')}تم الحل`}</span></div>
      <dl class="fcts"><div><dt>رقم الإقامة</dt><dd>${latin(row.iqama)}<button class="lk" data-a="msCopy" data-v="${esc(row.iqama)}">نسخ</button></dd></div><div><dt>الفصل</dt><dd>${row.class_name ? latin(row.class_name) : 'لم يُكتب'}</dd></div><div><dt>الجوال</dt><dd>${row.phone ? latin(row.phone) : 'لم يُكتب'}</dd></div></dl>
      ${row.note ? `<blockquote>${esc(row.note)}</blockquote>` : ''}${parentBody(row)}
      <div class="msf">${isOpen(row) ? '<button class="btn l" data-a="msStatus" data-v="done">أغلق الطلب دون ربط</button>' : '<button class="btn l" data-a="msStatus" data-v="new">أعد فتح الطلب</button>'}${isOpen(row) ? '' : linkOut(whatsappNumberFor(row.phone), message, 'أبلغ ولي الأمر واتساب')}</div>`;
  }

  // ---------- المعلم ----------
  function teacherDetail(row) {
    const block = row.category === 'khairkom_block', prior = row.prior || [], wait = isOpen(row);
    const evidence = !block ? '' : `<div class="msb">${step(row.unblocked || !prior.length ? 'ok' : 'no', `الطالب ${esc(row.student_name || 'غير معروف')}${row.student_class ? `، ${latin(row.student_class)}` : ''}`, row.unblocked ? 'الحظر مرفوع عنه.' : prior.length ? 'محظور الآن، لأنه رُشّح من قبل:' : 'لا يوجد له ترشيح سابق الآن، فالحظر غير قائم.', prior.length ? `<ul class="pr">${priorLines(prior).map(l => `<li>${esc(l)}</li>`).join('')}</ul>` : '')}</div>`;
    return `<div class="msh"><div><h2>${esc(row.teacher_name)}</h2><small>${row.ring ? `حلقة ${esc(row.ring)}، ` : ''}${time(row.created_at)}</small></div><span class="ck g">${esc(ISSUE_CATEGORIES[row.category] || row.category)}</span><span class="ck ${wait ? 'm' : 'y'}">${wait ? 'بانتظارك' : esc(STATUS_LABELS[row.status])}</span></div>
      <blockquote>${esc(row.message)}</blockquote>${!block && row.student_name ? `<p class="hint">يخص الطالب ${esc(row.student_name)}.</p>` : ''}${evidence}
      ${wait ? `<label class="rpl">ردك للمعلم<textarea id="msReply" rows="4" maxlength="1000" placeholder="${block ? 'اتركه فارغًا ليصله الرد الجاهز' : 'اكتب ردك هنا، ويصله في لوحته'}">${esc(drafts.get(row.id) || '')}</textarea></label>
        <div class="msf">${block ? '<button class="btn g" data-a="msDecide" data-v="unblock">فك الحظر عن الطالب</button><button class="btn l" data-a="msDecide" data-v="reject">أبقِ الحظر</button>' : '<button class="btn g" data-a="msDecide" data-v="resolve">أرسل الرد، تم الحل</button><button class="btn l" data-a="msDecide" data-v="reject">أرسل الرد فقط</button>'}<button class="btn l" data-a="msBulk">فك الحظر عن أكثر من طالب</button></div>`
        : `<div class="msb">${step('ok', `ردك، ${time(row.resolved_at)}`, esc(row.reply || ''))}</div><div class="msf">${linkOut(whatsappNumberFor(row.teacher_phone), teacherMessage(row), 'أبلغ المعلم واتساب')}</div>`}`;
  }

  // ---------- الصفحة ----------
  const waiting = key => (rows?.[key] || []).filter(isOpen).length;
  const tabs = () => `<div class="seg wktabs" role="group" aria-label="رسائل من؟">${Object.entries(MESSAGE_TABS).map(([v, t]) => `<button data-a="section" data-v="${v}" ${pressed(tab() === v)}>${t}${waiting(v) ? `<em aria-label="${ar(waiting(v))} بانتظارك">${ar(waiting(v))}</em>` : ''}</button>`).join('')}</div>`;
  const items = () => { const now = current(); return shown().map(r => `<button class="mi" data-a="msPick" data-v="${r.id}" ${pressed(now?.id === r.id)}><b>${esc(title(r))}</b><em class="${isOpen(r) ? 'w' : ''}">${time(r.created_at)}</em><small>${esc(under(r))}</small></button>`).join('') || `<p class="hint">${find.trim() ? 'لا نتيجة بهذا البحث.' : filter === 'open' ? 'لا رسائل بانتظارك. تظهر الرسائل الجديدة هنا وحدها.' : 'لا رسائل هنا بعد.'}</p>`; };
  function page() {
    const row = rows && current(), n = waiting(tab());
    const body = !rows ? `<div class="wkno"><p role="status">${problem ? esc(problem) : 'جارٍ التحميل…'}</p>${problem ? '<button class="btn" data-a="msRetry">أعد المحاولة</button>' : ''}</div>`
      : `<div class="msgs ${reading ? 'rd' : ''}"><aside class="msl"><input id="msFind" type="search" value="${esc(find)}" placeholder="${tab() === PARENT ? 'اسم الطالب أو رقم الإقامة' : 'اسم المعلم أو نص الرسالة'}" aria-label="ابحث في الرسائل" autocomplete="off"><div class="seg" role="group" aria-label="أي الرسائل">${Object.entries(FILTERS).map(([v, t]) => `<button data-a="msFilter" data-v="${v}" ${pressed(filter === v)}>${t}</button>`).join('')}</div><div class="mil" id="msList">${items()}</div></aside>
        <article class="msd" tabindex="0" aria-label="الرسالة"><button class="btn x bk" data-a="msBack">كل الرسائل</button>${row ? tab() === PARENT ? parentDetail(row) : teacherDetail(row) : `<div class="wkno">${i('check')}<p>لا توجد رسالة لعرضها.</p></div>`}</article></div>`;
    return `<div class="full wkp2 msp">${head(!rows ? 'رسائل الدعم الفني' : n ? tab() === PARENT ? `${ar(n)} من أولياء الأمور بانتظارك` : `${ar(n)} من رسائل المعلمين بانتظارك` : 'لا رسائل بانتظارك', 'الرسائل', tabs())}${body}</div>`;
  }

  async function load(quiet = false) {
    const mine = ++turn; asked = true; if (!quiet) problem = '';
    try {
      const [parents, teachers, list] = await Promise.all([api.supportInbox(), api.platformIssuesInbox(), directory || api.supportStudentDirectory()]);
      if (mine !== turn) return;
      const next = { supportInbox: parents || [], platformIssues: teachers || [] }, same = quiet && JSON.stringify(next) === JSON.stringify(rows);
      rows = next; directory = list || []; if (on && !same) render();
    } catch (error) { if (mine !== turn || failed(error) || quiet) return; problem = errorText(error); render(); }
  }
  const save = (work, text) => guarded(async () => { await work(); await load(true); toast(text); });
  const showTop = () => { document.querySelector('.msd')?.scrollTo(0, 0); if (matchMedia('(max-width:900px)').matches) scrollTo(0, 0); };

  return {
    page,
    mounted() { on = true; for (const id of ['msReply', 'msSeek', 'msFind']) { const el = document.getElementById(id); try { el?.setSelectionRange(caret, caret); } catch { /* not a text field */ } } if (!asked) load(); },
    left() { on = false; asked = false; reading = false; },
    refresh() { if (on && rows) load(true); },
    unsaved: () => [...drafts].some(([id, text]) => text.trim() && rows?.platformIssues.some(r => r.id === id && isOpen(r))),
    reset() { turn++; on = asked = reading = false; rows = directory = seek = null; problem = find = ''; filter = 'open'; drafts.clear(); unfolded.clear(); for (const k in picked) delete picked[k]; },
    input(el) {
      if (!['msReply', 'msSeek', 'msFind'].includes(el.id)) return false;
      caret = el.selectionStart; const row = current();
      if (el.id === 'msReply') drafts.set(row.id, el.value);
      if (el.id === 'msSeek') { seek = { id: row.id, text: el.value }; document.querySelector('#msFound').innerHTML = found(row); }
      if (el.id === 'msFind') { find = el.value; document.querySelector('#msList').innerHTML = items(); }
      return true;
    },
    change(el) { if (el.id !== 'msAll') return false; for (const box of document.querySelectorAll('#dlg [name^="s:"]:not(:disabled)')) box.checked = el.checked; return true; },
    toggle(el) { const id = +el.dataset?.ms; if (id) el.open ? unfolded.add(id) : unfolded.delete(id); },
    actions: {
      msRetry() { load(); render(); }, msFilter(v) { filter = v; delete picked[tab()]; render(); }, msBack() { reading = false; render(); },
      msPick(v) { picked[tab()] = +v; reading = true; seek = null; render(); showTop(); },
      async msCopy(v) { try { await navigator.clipboard.writeText(v); toast('نُسخ الرقم'); } catch { toast('انسخ الرقم بنفسك'); } },
      async msLink(v) {
        const row = current(), s = directory.find(x => x.id === v); if (!row || !s) return;
        const moves = row.current && row.current.id !== s.id ? ` الرقم مربوط الآن بـ ${esc(row.current.name)} وسيُنقل منه.` : '', other = s.linked ? ' ولهذا الطالب رقم آخر سيحل هذا الرقم مكانه.' : '';
        const answer = await ask(`<h2>ربط رقم الإقامة؟</h2><p>يُربط الرقم ${latin(row.iqama)} بالطالب ${esc(s.name)}${s.teacher ? ` (${esc(s.teacher)})` : ''}، ويظهر تقريره لولي الأمر فورًا.${moves}${other}</p><label style="margin-top:12px">اسم الطالب في السجل بعد الربط<input name="full_name" maxlength="150" value="${esc(row.student_name)}"></label><p class="hint">هذا هو الاسم الذي كتبه ولي الأمر، ويظهر بعد الربط في حلقته وتقاريره.${s.name === row.student_name ? '' : ` <button type="button" class="lk" data-a="msKeep" data-v="${esc(s.name)}">أبقِ الاسم الحالي</button>`}</p>${buttons('اربط الرقم')}`, { need: f => f.full_name.trim().length < 3 ? 'اكتب اسم الطالب كاملًا.' : '' });
        if (!answer.value) return;
        picked[tab()] = row.id; const name = answer.full_name.trim().replace(/\s+/g, ' '), renamed = name !== s.name;
        return save(async () => {
          await api.supportLinkStudent(row.id, s.id); directory = null; seek = null;
          if (renamed) try { await api.renameStudent(s.id, name); } catch (error) { await load(true); throw new Error(`رُبط الرقم، لكن الاسم لم يتغيّر: ${errorText(error)}`); }
        }, renamed ? 'رُبط الرقم وتغيّر الاسم، والتقرير متاح الآن لولي الأمر' : 'رُبط الرقم، والتقرير متاح الآن لولي الأمر');
      },
      msKeep(v) { document.querySelector('#dlg [name=full_name]').value = v; },
      msStatus(v) { const row = current(); picked[tab()] = row.id; return save(() => api.supportSetStatus(row.id, v), v === 'done' ? 'أُغلق الطلب' : 'أُعيد فتح الطلب'); },
      async msDecide(v) {
        const row = current(), reply = (drafts.get(row.id) || '').trim(), block = row.category === 'khairkom_block';
        if (!block && !reply) { toast('اكتب ردك للمعلم أولًا'); return document.querySelector('#msReply')?.focus(); }
        const says = reply ? `الرد: «${esc(reply)}»` : 'ويصل للمعلم الرد الجاهز.';
        const [q, text, yes] = v === 'unblock' ? ['فك الحظر عن الطالب؟', `يستطيع ${esc(row.teacher_name)} ترشيح ${esc(row.student_name)} في الترشيح الرابع. ${says}`, 'فك الحظر'] : block ? ['إبقاء الحظر؟', `يبقى ${esc(row.student_name)} محظورًا. ${says}`, 'أبقِ الحظر'] : ['إرسال الرد؟', `يصل إلى ${esc(row.teacher_name)}. ${says}`, 'أرسل الرد'];
        if (!await confirm(q, text, yes)) return;
        picked[tab()] = row.id;
        return save(async () => { await api.resolvePlatformIssue(row.id, v, reply); drafts.delete(row.id); }, v === 'unblock' ? 'فُكّ الحظر، ووصل الرد للمعلم' : 'وصل الرد للمعلم');
      },
      async msBulk() {
        const row = current(); let list = null; if (!await guarded(async () => { list = await api.platformIssueBlockedStudents(row.id); })) return;
        const { blocked, unblocked } = splitBlocked(list);
        if (!blocked.length) return toast(unblocked.length ? 'كل طلابه المحظورين فُكّ عنهم الحظر من قبل' : 'لا يوجد طلاب محظورون عند هذا المعلم');
        const line = (s, done) => `<label class="xl"><input type="checkbox" name="s:${esc(s.student_id)}" ${done ? 'checked disabled' : ''}><span><b>${esc(s.full_name)}</b><small>${done ? 'فُكّ عنه الحظر من قبل' : esc(priorLines(s.prior || []).join('، '))}</small></span></label>`;
        const answer = await ask(`<h2>فك الحظر عن طلاب ${esc(row.teacher_name)}</h2><p>حدّد من لم يُختبر فعلًا في كشف الجمعية.</p><label class="xl al"><input type="checkbox" id="msAll"><span><b>حدّد الكل، ${students(blocked.length)}</b></span></label><div class="cf">${blocked.map(s => line(s, false)).join('')}${unblocked.map(s => line(s, true)).join('')}</div><label>الرد للمعلم<textarea name="reply" rows="2" maxlength="1000" placeholder="اتركه فارغًا ليصله رد جاهز بالأسماء">${esc(drafts.get(row.id) || '')}</textarea></label>${buttons('فك الحظر عمّن حدّدت')}`, { need: f => Object.keys(f).some(k => k.startsWith('s:')) ? '' : 'حدّد طالبًا واحدًا على الأقل.' });
        if (!answer.value) return;
        const ids = Object.keys(answer).filter(k => k.startsWith('s:')).map(k => k.slice(2)); picked[tab()] = row.id;
        return save(async () => { await api.unblockTeacherStudents(row.id, ids, answer.reply.trim()); drafts.delete(row.id); }, `فُكّ الحظر (${students(ids.length)})، ووصل الرد للمعلم`);
      },
    },
  };
}
