// Saving one week: every tap is kept on the device at once, then sent to the school database.
// States: saved · pending · saving · offline · conflict · error
import { emptyScores, isDirty, mergeSheets, sheetRows, takeTheirs } from './week-model.mjs';

const DELAY = 1200, RETRY = 8000;
// The database answers with a message; a lost connection has no code.
export const isNetworkError = error => !error?.code && !error?.status && /fetch|network|load failed|الاتصال/i.test(`${error?.name} ${error?.message}`);
const isStale = error => /حدّث الصفحة|تغيرت قائمة الطلاب|طالب غير تابع|التقييم المحفوظ يظل معتمدًا/.test(error?.message || '') && error?.code !== '42501';

export function createWeekSync({ api, teacher, term, week, storage, key, onChange = () => {} }) {
  let review = null, base = new Map(), rows = new Map(), state = 'saved', message = '', conflicts = [], timer, flying = null, closed = false;
  const set = (next, text = '') => { state = next; message = text; if (!closed) onChange(); };
  const keep = () => {
    try { if (isDirty(base, rows)) storage.setItem(key, JSON.stringify({ base: [...base.values()], rows: [...rows.values()] })); else storage.removeItem(key); } catch { /* the page still holds the edits */ }
  };
  const map = list => new Map(list.map(row => [row.student_id, row]));
  const approved = () => review?.status === 'submitted';

  function adopt(context) {
    review = context.reviews.find(row => row.week_start === week) || null;
    const theirs = sheetRows(context.students, context.evaluations, review);
    const joined = mergeSheets(base, rows, theirs);
    base = theirs; rows = joined.rows; conflicts = joined.conflicts; keep();
  }
  function open(context) {
    let draft = null;
    try { draft = JSON.parse(storage.getItem(key) || 'null'); } catch { /* unreadable draft */ }
    base = new Map(); rows = new Map();
    if (Array.isArray(draft?.rows) && Array.isArray(draft.base)) { base = map(draft.base); rows = map(draft.rows); }
    adopt(context);
    if (conflicts.length) set('conflict'); else if (isDirty(base, rows)) { set('pending'); schedule(0); } else set('saved');
  }
  function schedule(delay = DELAY) { clearTimeout(timer); if (!closed) timer = setTimeout(flush, delay); }
  async function send(submit) {
    const sent = new Map([...rows].map(([id, row]) => [id, { ...row }]));
    const saved = await api.saveWeek({ p_teacher: teacher, p_term: term, p_week: week, p_rows: [...sent.values()], p_submit: submit, p_version: review?.version || 0 });
    review = saved; base = sent; keep();
  }
  // One request at a time. After a clash, read the saved sheet, join the edits and try once more.
  async function run(submit) {
    set('saving');
    for (let turn = 0; ; turn++) {
      try { await send(submit); break; }
      catch (error) {
        if (isNetworkError(error)) { set('offline'); schedule(RETRY); throw error; }
        if (!isStale(error) || turn > 1) { set('error', error.message); throw error; }
        try { adopt(await api.context(teacher, term)); }
        catch (again) { if (isNetworkError(again)) { set('offline'); schedule(RETRY); } else set('error', again.message); throw again; }
        if (conflicts.length) { set('conflict'); throw Object.assign(new Error('راجع الدرجات التي تغيّرت من جهاز آخر.'), { code: 'conflict' }); }
        if (!isDirty(base, rows) && !(submit && !approved())) break; // the lost answer had been saved
        if (approved() && !submit) { set('pending'); return; }
      }
    }
    if (isDirty(base, rows)) { set('pending'); if (!approved()) schedule(); } else set('saved');
  }
  function flush() {
    clearTimeout(timer);
    if (flying) return flying.catch(() => {}).then(() => flush());
    // Edits to an approved week wait for «احفظ التعديلات»: it must stay complete.
    if (!isDirty(base, rows) || conflicts.length || approved()) return Promise.resolve();
    flying = run(false).finally(() => { flying = null; });
    return flying.catch(() => {});
  }
  async function submit() {
    clearTimeout(timer);
    if (flying) await flying.catch(() => {});
    flying = run(true).finally(() => { flying = null; });
    return flying;
  }
  return {
    open, flush, submit, refresh: context => { if (!flying) { adopt(context); if (conflicts.length) set('conflict'); else set(isDirty(base, rows) ? 'pending' : 'saved'); } },
    edit(id, change) { rows.set(id, { ...(rows.get(id) || emptyScores(id)), ...change }); keep(); set(isDirty(base, rows) ? (state === 'offline' ? 'offline' : state === 'saving' ? 'saving' : 'pending') : state === 'saving' ? 'saving' : 'saved'); if (!approved()) schedule(); },
    resolve(mine) { if (!mine) rows = takeTheirs(rows, conflicts); conflicts = []; keep(); set(isDirty(base, rows) ? 'pending' : 'saved'); if (!approved()) schedule(0); },
    discard() { rows = new Map([...base].map(([id, row]) => [id, { ...row }])); conflicts = []; keep(); set('saved'); },
    async saveKnight(student) { await flush(); if (flying) await flying; review = await api.knight({ p_teacher: teacher, p_term: term, p_week: week, p_student: student, p_note: review?.knight_note || '', p_version: review?.version || 0 }); onChange(); },
    close() { closed = true; clearTimeout(timer); },
    get review() { return review; }, get rows() { return rows; }, get base() { return base; }, get state() { return state; }, get message() { return message; }, get conflicts() { return conflicts; },
    get dirty() { return isDirty(base, rows); }, get approved() { return approved(); },
  };
}
