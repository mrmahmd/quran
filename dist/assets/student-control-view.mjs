// «التحكم في الطلاب والحلقات» (student-control-center.sql): the platform owner's account only.
// Rings and students in one place: transfer (history stays with the teacher who did the work and the
// student's report shows his whole journey), archive, rename, and permanent delete with a reason
// (a snapshot is kept, so it can be restored from the log).
import { buildPeople, matchesQuery, duplicateGroups, totalWork, impactText, DELETE_REASONS, ARCHIVE_REASONS, ACTION_LABELS } from './student-control-model.mjs?v=1';

const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const n = value => new Intl.NumberFormat('ar-EG').format(value || 0);
const when = value => new Intl.DateTimeFormat('ar-EG', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Riyadh' }).format(new Date(value));
const cls = value => value ? `<bdi dir="ltr">${esc(value)}</bdi>` : '';

export function createStudentControl({ repo, notify, run, onChanged }) {
  const panel = document.createElement('section');
  panel.className = 'ctl-workspace';
  const dialog = document.createElement('dialog');
  dialog.className = 'ctl-dialog';
  let teachers = [], people = [], log = [], loaded = false;
  let tab = 'rings', ring = '', query = '', selected = new Set(), pending = null;

  const teacher = username => teachers.find(row => row.username === username);
  const ringLabel = username => { const t = teacher(username); return t ? `${t.class ? t.class + ' · ' : ''}${t.name}` : username || '—'; };
  const activeTeachers = () => teachers.filter(row => row.active);
  const ringPeople = username => people.filter(person => person.active && person.teacher === username);
  const byKey = key => people.find(person => person.key === key);

  async function load() {
    try {
      const [roster, entries] = await Promise.all([repo.controlRoster(), repo.controlLog()]);
      teachers = roster?.teachers || []; people = buildPeople(roster?.students || []); log = entries || [];
    } catch (error) { notify(error?.message || 'تعذّر تحميل الطلاب.', true); }
    loaded = true;
    if (!ring || !teacher(ring)?.active) ring = activeTeachers()[0]?.username || '';
    selected = new Set([...selected].filter(key => byKey(key)));
  }

  function journey(person) {
    if (person.journey.length < 2) return '';
    return `<span class="ctl-journey" title="رحلة الطالب بين الحلقات">${person.journey.map(username => `<span>${esc(ringLabel(username))}</span>`).join('<i aria-hidden="true">←</i>')}</span>`;
  }

  function counts(person) {
    const t = person.totals;
    const bits = [[t.weekly, 'تقييم'], [t.monthly, 'شهري'], [t.levels, 'مستوى'], [t.honors, 'تكريم'], [t.khairkom, 'خيركم'], [t.knight, 'فارس']]
      .filter(([v]) => v).map(([v, label]) => `${n(v)} ${label}`);
    return bits.length ? bits.join(' · ') : 'بلا تقارير بعد';
  }

  function row(person, { archived = false, showRing = false } = {}) {
    const checked = selected.has(person.key);
    return `<li class="ctl-row ${checked ? 'is-picked' : ''}" data-key="${esc(person.key)}">
      ${archived ? '' : `<label class="ctl-pick"><input type="checkbox" data-pick ${checked ? 'checked' : ''} aria-label="تحديد ${esc(person.name)}"></label>`}
      <span class="ctl-avatar" aria-hidden="true">${esc(person.name.trim().charAt(0))}</span>
      <span class="ctl-main"><strong>${esc(person.name)}</strong>
        <small>${showRing || archived ? `${esc(ringLabel(person.teacher))} · ` : ''}${person.class ? `الفصل ${cls(person.class)} · ` : ''}${counts(person)}${person.linked ? ' · <span class="ctl-tag">ولي الأمر مربوط</span>' : ''}</small>
        ${journey(person)}</span>
      <span class="ctl-actions">${archived
        ? `<button type="button" class="light-button" data-do="unarchive">إعادة</button>`
        : `<button type="button" class="light-button" data-do="transfer">نقل</button><button type="button" class="light-button" data-do="rename">الاسم</button><button type="button" class="light-button" data-do="archive">أرشفة</button>`}
        <button type="button" class="ctl-danger" data-do="delete">حذف</button></span>
    </li>`;
  }

  function ringsTab() {
    const list = activeTeachers();
    const searching = query.trim().length > 0;
    const shown = searching ? people.filter(person => matchesQuery(person, query)).sort((a, b) => b.active - a.active)
      : ringPeople(ring).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
    const t = teacher(ring);
    return `<div class="ctl-layout">
      <nav class="ctl-rings" aria-label="الحلقات">${list.map(row => `<button type="button" data-ring="${esc(row.username)}" aria-current="${!searching && row.username === ring}">
        <span>${row.class ? cls(row.class) + ' · ' : ''}${esc(row.name)}</span><b>${n(ringPeople(row.username).length)}</b></button>`).join('')}</nav>
      <div class="ctl-pane">
        <div class="ctl-search"><input type="search" data-query value="${esc(query)}" placeholder="ابحث باسم الطالب في كل الحلقات" autocomplete="off" aria-label="بحث عن طالب"></div>
        ${searching ? `<p class="ctl-muted">${n(shown.length)} نتيجة في كل الحلقات</p>` : t ? `<header class="ctl-ring-head"><div><h3>${esc(t.name)}</h3><small>${t.class ? `الحلقة ${cls(t.class)} · ` : ''}${n(shown.length)} طالبًا نشطًا</small></div>
          <div class="ctl-ring-tools"><button type="button" class="light-button" data-select-all>${shown.length && shown.every(p => selected.has(p.key)) ? 'إلغاء التحديد' : 'تحديد الكل'}</button>
          ${shown.length ? '<button type="button" class="light-button" data-move-ring>نقل كل الحلقة…</button>' : ''}</div></header>` : ''}
        ${bulkBar()}
        <ul class="ctl-list">${shown.length ? shown.map(person => person.active ? row(person, { showRing: searching }) : row(person, { archived: true })).join('')
          : `<li class="ctl-empty">${searching ? 'لا يوجد طالب بهذا الاسم.' : 'لا يوجد طلاب نشطون في هذه الحلقة.'}</li>`}</ul>
      </div></div>`;
  }

  function bulkBar() {
    if (!selected.size) return '';
    return `<div class="ctl-bulk" role="region" aria-label="الطلاب المحددون"><strong>${n(selected.size)} محدد</strong>
      <button type="button" class="solid-button" data-bulk="transfer">نقل المحدد</button>
      <button type="button" class="light-button" data-bulk="archive">أرشفة المحدد</button>
      <button type="button" class="ctl-danger" data-bulk="delete">حذف المحدد نهائيًا</button>
      <button type="button" class="ctl-link" data-bulk="clear">إلغاء التحديد</button></div>`;
  }

  function archiveTab() {
    const list = people.filter(person => !person.active && (!query.trim() || matchesQuery(person, query))).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
    return `<div class="ctl-pane wide"><div class="ctl-search"><input type="search" data-query value="${esc(query)}" placeholder="ابحث في الأرشيف" autocomplete="off" aria-label="بحث في الأرشيف"></div>
      <p class="ctl-muted">طلاب مؤرشفون: لا يظهرون في الحلقات، وتقاريرهم محفوظة. «إعادة» ترجعه لحلقته، و«حذف» يمسحه نهائيًا مع تقاريره.</p>
      <ul class="ctl-list">${list.length ? list.map(person => row(person, { archived: true })).join('') : '<li class="ctl-empty">الأرشيف فارغ.</li>'}</ul></div>`;
  }

  function duplicatesTab() {
    const groups = duplicateGroups(people);
    return `<div class="ctl-pane wide"><p class="ctl-muted">أسماء متطابقة لطلاب نشطين (بعد توحيد الهمزات والتاء المربوطة). احذف النسخة الخطأ أو أرشفها.</p>
      ${groups.length ? groups.map(group => `<section class="ctl-dup"><h4>${esc(group[0].name)} <small>× ${n(group.length)}</small></h4><ul class="ctl-list">${group.map(person => row(person, { showRing: true })).join('')}</ul></section>`).join('')
        : '<div class="ctl-empty big">لا توجد أسماء مكررة الآن ✓</div>'}</div>`;
  }

  function logTab() {
    return `<div class="ctl-pane wide"><ol class="ctl-log">${log.length ? log.map(entry => {
      const d = entry.details || {};
      const detail = entry.action === 'transfer' ? `من ${esc(ringLabel(entry.from))} إلى ${esc(ringLabel(entry.to))}${d.kept_history ? ' · بقي إنجازه عند معلمه السابق' : ''}`
        : entry.action === 'delete' ? `${esc(entry.from ? ringLabel(entry.from) : '')} · حُذف معه: ${n(d.weekly)} تقييم، ${n(d.monthly)} شهري${d.levels ? `، ${n(d.levels)} مستوى` : ''}${d.khairkom ? `، ${n(d.khairkom)} خيركم` : ''}`
        : entry.action === 'rename' ? `الاسم السابق: ${esc(d.old || '')}` : esc(entry.from ? ringLabel(entry.from) : '');
      const canRestore = entry.action === 'delete' && !entry.restored_at;
      return `<li class="ctl-log-item act-${esc(entry.action)}"><span class="ctl-log-badge">${esc(ACTION_LABELS[entry.action] || entry.action)}</span>
        <span class="ctl-main"><strong>${esc(entry.name)}</strong><small>${detail}</small>${entry.reason ? `<small class="ctl-reason">السبب: ${esc(entry.reason)}</small>` : ''}</span>
        <time datetime="${esc(entry.at)}">${esc(when(entry.at))}</time>
        ${canRestore ? `<button type="button" class="light-button" data-restore="${esc(entry.id)}">استرجاع</button>` : entry.restored_at ? '<span class="ctl-tag">استُرجع</span>' : ''}</li>`;
    }).join('') : '<li class="ctl-empty">لم تُسجّل عمليات بعد.</li>'}</ol></div>`;
  }

  function draw() {
    const active = people.filter(p => p.active).length, archived = people.filter(p => !p.active).length;
    const dups = duplicateGroups(people).length;
    const week = log.filter(entry => Date.now() - new Date(entry.at).getTime() < 7 * 864e5).length;
    panel.innerHTML = `<div class="section-heading"><div><p class="section-kicker">لحساب مسؤول المنصة فقط</p><h2>التحكم في الطلاب والحلقات</h2>
      <p>انقل الطلاب بين الحلقات، أو أرشفهم، أو احذفهم نهائيًا مع كتابة السبب. عند النقل يبقى إنجاز المعلم السابق محفوظًا له، ويبدأ الطالب رحلة جديدة مع معلمه الجديد، وتقريره يعرض رحلته كاملة.</p></div></div>
      <div class="ctl-stats">
        <div class="ctl-stat accent"><b>${n(active)}</b><span>طالب نشط</span></div>
        <div class="ctl-stat"><b>${n(activeTeachers().length)}</b><span>حلقة</span></div>
        <div class="ctl-stat"><b>${n(archived)}</b><span>في الأرشيف</span></div>
        <div class="ctl-stat ${dups ? 'warn' : ''}"><b>${n(dups)}</b><span>اسم مكرر</span></div>
        <div class="ctl-stat"><b>${n(week)}</b><span>عملية هذا الأسبوع</span></div>
      </div>
      <div class="support-tabs ctl-tabs" role="tablist" aria-label="أقسام التحكم">
        ${[['rings', 'الحلقات والطلاب'], ['archive', 'الأرشيف'], ['duplicates', `الأسماء المكررة${dups ? ` (${n(dups)})` : ''}`], ['log', 'سجل العمليات']]
          .map(([key, label]) => `<button type="button" role="tab" aria-selected="${tab === key}" data-tab="${key}">${label}</button>`).join('')}
      </div>
      ${!loaded ? '<p class="ctl-muted">جارٍ تحميل الطلاب…</p>' : tab === 'rings' ? ringsTab() : tab === 'archive' ? archiveTab() : tab === 'duplicates' ? duplicatesTab() : logTab()}`;
    panel.append(dialog);
  }

  // ---- dialogs ----
  function namesList(list) {
    const shown = list.slice(0, 8).map(p => `<li>${esc(p.name)} <small>${esc(ringLabel(p.teacher))}</small></li>`).join('');
    return `<ul class="ctl-names">${shown}${list.length > 8 ? `<li class="ctl-muted">و${n(list.length - 8)} آخرون</li>` : ''}</ul>`;
  }
  const reasonField = (reasons, required) => `<label>السبب${required ? '' : ' (اختياري)'}<select data-reason>${required ? '<option value="">اختر السبب…</option>' : '<option value="">بدون سبب</option>'}${reasons.map(r => `<option>${esc(r)}</option>`).join('')}<option value="__other">سبب آخر…</option></select></label>
    <label data-other hidden>اكتب السبب<input data-other-text maxlength="300" placeholder="اكتب السبب باختصار"></label>`;

  function openDialog(kind, list) {
    pending = { kind, list };
    const many = list.length > 1, first = list[0];
    const title = { delete: many ? `حذف ${n(list.length)} طلاب نهائيًا` : `حذف نهائي: ${first.name}`, transfer: many ? `نقل ${n(list.length)} طلاب` : `نقل: ${first.name}`,
      archive: many ? `أرشفة ${n(list.length)} طلاب` : `أرشفة: ${first.name}`, unarchive: `إعادة: ${first.name}`, rename: `تعديل اسم: ${first.name}` }[kind];
    const from = [...new Set(list.map(p => p.teacher))];
    let body = '';
    if (kind === 'delete') body = `<p class="ctl-warn">سيُحذف ${many ? 'هؤلاء الطلاب' : 'الطالب'} من المنصة مع كل سجلاته في كل الحلقات التي مرّ بها: ${esc(impactText(list))}.</p>
      ${many ? namesList(list) : ''}${reasonField(DELETE_REASONS, true)}
      <label>للتأكيد اكتب كلمة «حذف»<input data-confirm-word autocomplete="off" placeholder="حذف"></label>
      <p class="ctl-muted">تُحفظ نسخة كاملة قبل الحذف، ويمكن استرجاعها من «سجل العمليات».</p>`;
    if (kind === 'transfer') body = `<p class="ctl-muted">من ${from.map(u => esc(ringLabel(u))).join('، ')}</p>${many ? namesList(list) : ''}
      <label>إلى الحلقة<select data-target><option value="">اختر الحلقة الجديدة…</option>${activeTeachers().filter(t => !(from.length === 1 && t.username === from[0])).map(t => `<option value="${esc(t.username)}">${esc(ringLabel(t.username))}</option>`).join('')}</select></label>
      <div class="ctl-explain"><b>ماذا يحدث؟</b><span>✓ درجاته وتقاريره السابقة تبقى في إنجاز معلمه السابق ولا تنقص.</span><span>✓ يبدأ مع المعلم الجديد رحلة جديدة من اليوم.</span><span>✓ تقريره وتقرير ولي الأمر يعرضان رحلته كاملة.</span></div>
      <label>سبب النقل (اختياري)<input data-free-reason maxlength="300" placeholder="مثلًا: تغيير الفصل"></label>`;
    if (kind === 'archive') body = `<p class="ctl-muted">يختفي من الحلقة وتبقى تقاريره محفوظة، ويمكن إعادته في أي وقت.</p>${many ? namesList(list) : ''}${reasonField(ARCHIVE_REASONS, false)}`;
    if (kind === 'unarchive') body = `<p class="ctl-muted">يعود إلى ${esc(ringLabel(first.teacher))} بكل تقاريره.</p>`;
    if (kind === 'rename') body = `<label>الاسم الصحيح<input data-name maxlength="150" value="${esc(first.name)}"></label><p class="ctl-muted">يتغير الاسم في كل سجلاته وتقاريره.</p>`;
    const yes = { delete: 'حذف نهائي', transfer: 'نقل', archive: 'أرشفة', unarchive: 'إعادة', rename: 'حفظ الاسم' }[kind];
    dialog.innerHTML = `<form method="dialog" class="ctl-form kind-${kind}"><h2>${esc(title)}</h2>${body}<p class="ctl-error" data-error hidden></p>
      <footer><button type="button" class="light-button" data-cancel>إلغاء</button><button type="submit" class="${kind === 'delete' ? 'ctl-danger solid' : 'solid-button'}">${yes}</button></footer></form>`;
    dialog.showModal();
    dialog.querySelector('select, input')?.focus();
  }

  function readReason() {
    const select = dialog.querySelector('[data-reason]');
    if (!select) return dialog.querySelector('[data-free-reason]')?.value.trim() || '';
    return select.value === '__other' ? dialog.querySelector('[data-other-text]').value.trim() : select.value;
  }

  dialog.addEventListener('change', event => {
    if (event.target.matches('[data-reason]')) {
      const other = dialog.querySelector('[data-other]');
      other.hidden = event.target.value !== '__other';
      if (!other.hidden) other.querySelector('input').focus();
    }
  });
  dialog.addEventListener('input', () => { const e = dialog.querySelector('[data-error]'); if (e) e.hidden = true; });
  dialog.addEventListener('click', event => { if (event.target.closest('[data-cancel]')) { dialog.close(); pending = null; } });
  dialog.addEventListener('submit', async event => {
    event.preventDefault();
    if (!pending) return;
    const { kind, list } = pending;
    const fail = text => { const e = dialog.querySelector('[data-error]'); e.textContent = text; e.hidden = false; };
    const ids = list.map(p => p.id), reason = readReason();
    let work, done;
    if (kind === 'delete') {
      if (reason.length < 3) return fail('اختر سبب الحذف أو اكتبه.');
      if (dialog.querySelector('[data-confirm-word]').value.trim() !== 'حذف') return fail('اكتب كلمة «حذف» للتأكيد.');
      work = () => repo.controlDelete(ids, reason); done = list.length > 1 ? `حُذف ${n(list.length)} طلاب نهائيًا.` : `حُذف ${list[0].name} نهائيًا.`;
    } else if (kind === 'transfer') {
      const target = dialog.querySelector('[data-target]').value;
      if (!target) return fail('اختر الحلقة الجديدة.');
      work = () => repo.controlTransfer(ids, target, reason); done = `نُقل ${list.length > 1 ? n(list.length) + ' طلاب' : list[0].name} إلى ${ringLabel(target)}.`;
    } else if (kind === 'archive') {
      if (dialog.querySelector('[data-reason]').value === '__other' && reason.length < 3) return fail('اكتب السبب.');
      work = () => repo.controlSetActive(ids, false, reason); done = 'تمت الأرشفة.';
    } else if (kind === 'unarchive') {
      work = () => repo.controlSetActive(ids, true, ''); done = 'أُعيد الطالب إلى حلقته.';
    } else if (kind === 'rename') {
      const name = dialog.querySelector('[data-name]').value.trim();
      if (name.length < 3) return fail('اكتب اسم الطالب.');
      work = () => repo.controlRename(ids[0], name); done = 'تم تعديل الاسم.';
    }
    dialog.close(); pending = null;
    await run(async () => { await work(); selected.clear(); onChanged?.(); await load(); draw(); }, done);
  });

  // ---- page events ----
  let searchTimer = 0;
  panel.addEventListener('input', event => {
    if (!event.target.matches('[data-query]')) return;
    query = event.target.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      const pos = event.target.selectionStart; draw();
      const input = panel.querySelector('[data-query]'); input?.focus(); input?.setSelectionRange(pos, pos);
    }, 200);
  });

  panel.addEventListener('change', event => {
    if (!event.target.matches('[data-pick]')) return;
    const key = event.target.closest('[data-key]').dataset.key;
    event.target.checked ? selected.add(key) : selected.delete(key);
    draw();
  });

  panel.addEventListener('click', async event => {
    if (event.target.closest('dialog')) return;
    const tabButton = event.target.closest('[data-tab]');
    if (tabButton) { tab = tabButton.dataset.tab; query = ''; selected.clear(); draw(); return; }
    const ringButton = event.target.closest('[data-ring]');
    if (ringButton) { ring = ringButton.dataset.ring; query = ''; selected.clear(); draw(); return; }
    if (event.target.closest('[data-select-all]')) {
      const list = ringPeople(ring);
      const all = list.length && list.every(p => selected.has(p.key));
      list.forEach(p => all ? selected.delete(p.key) : selected.add(p.key));
      draw(); return;
    }
    if (event.target.closest('[data-move-ring]')) { openDialog('transfer', ringPeople(ring)); return; }
    const bulk = event.target.closest('[data-bulk]');
    if (bulk) {
      if (bulk.dataset.bulk === 'clear') { selected.clear(); draw(); return; }
      const list = [...selected].map(byKey).filter(p => p?.active);
      if (list.length > 60) { notify('اختر ٦٠ طالبًا على الأكثر في العملية الواحدة.', true); return; }
      if (list.length) openDialog(bulk.dataset.bulk, list);
      return;
    }
    const restore = event.target.closest('[data-restore]');
    if (restore) {
      await run(async () => { await repo.controlRestore(Number(restore.dataset.restore)); onChanged?.(); await load(); draw(); }, 'استُرجع الطالب مع كل تقاريره.');
      return;
    }
    const act = event.target.closest('[data-do]');
    if (act) {
      const person = byKey(act.closest('[data-key]').dataset.key);
      if (person) openDialog(act.dataset.do, [person]);
    }
  });

  return {
    async show(host) {
      host.replaceChildren(panel);
      draw();
      await load();
      if (panel.isConnected) draw();
    },
  };
}
