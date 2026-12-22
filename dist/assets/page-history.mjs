// The browser's back button walks through the platform's own pages instead of leaving it.
// Each page shown is one history entry; below the first one there is a resting entry, so the first
// «رجوع» on the home page only says that the next one leaves.
//
//   place()          the page on screen now, as plain data
//   home()           the page to rest on before leaving
//   visit(place)     show that page -> true, false (stay here) or 'skip' (that page no longer exists for this account)
//   onEdge()         called on the resting entry
//   documents()      where open dialogs are looked for, the innermost first
export function createPageHistory({ place, home, visit, onEdge = () => {}, documents = () => [document], win = window }) {
  const { history } = win, key = value => JSON.stringify(value);
  let at = null, spot = 0, visiting = false, closed = false;
  const known = new Map(); // entry number -> page, for going up to a parent page
  const write = (n, page, push) => {
    history[push ? 'pushState' : 'replaceState']({ yassarnahu: { n, page } }, '');
    at = { n, page }; spot = n; known.set(n, key(page));
  };
  const hop = steps => { if (steps) history.go(steps); };

  // After every drawing. up: the new page is above the old one, so an earlier entry of it is reused.
  function track({ up = false } = {}) {
    if (closed || visiting) return;
    const page = place();
    if (!at) {
      const old = history.state?.yassarnahu;
      if (old?.n > 0) return old.page?.who === page?.who ? write(old.n, page) : write(old.n + 1, page, true); // a reload, or another dashboard opened from this page
      write(0, home()); return write(1, page, true);
    }
    if (spot !== at.n || key(page) === key(at.page) && at.n > 0) return;
    if (up) for (let n = at.n - 1; n > 0; n--) if (known.get(n) === key(page)) { const steps = n - at.n; at = { n, page }; return hop(steps); }
    for (const n of known.keys()) if (n > at.n) known.delete(n);
    write(at.n + 1, page, true);
  }

  function closeDialog() {
    for (const doc of documents()) {
      const open = [...doc?.querySelectorAll('dialog[open]') || []]; if (!open.length) continue;
      const view = doc.defaultView, dialog = doc.elementFromPoint(view.innerWidth / 2, view.innerHeight / 2)?.closest('dialog[open]') || open.at(-1);
      // The same as Escape: a window that is saving, or has unsaved work, may refuse.
      const event = new view.Event('cancel', { cancelable: true });
      if (dialog.dispatchEvent(event) && dialog.open) dialog.close();
      return true;
    }
    return false;
  }

  async function onPop(event) {
    const state = event.state?.yassarnahu; if (closed || !state) return; // links to a part of the page
    spot = state.n;
    if (at && state.n === at.n) return track(); // back in place after a refusal or a shortcut
    if (visiting) { closeDialog(); return; } // settled when the visit ends
    if (at && closeDialog()) return hop(at.n - spot);
    const from = at?.n ?? state.n + 1; let answer;
    visiting = true;
    try { answer = await visit(state.n ? state.page : home(), state.n); } catch { answer = false; }
    visiting = false; if (closed) return;
    if (answer === 'skip' && state.n < from) { if (at) at = { n: state.n, page: null }; return hop(-1); }
    if (answer !== true) return hop(at ? at.n - spot : 0);
    at = { n: state.n, page: state.page };
    if (spot !== at.n) return hop(at.n - spot);
    if (state.n) { const now = place(); if (key(now) !== key(state.page)) write(state.n, now); } else onEdge();
  }
  win.addEventListener('popstate', onPop);
  return { track, forget() { at = null; known.clear(); }, destroy() { closed = true; win.removeEventListener('popstate', onPop); } };
}
