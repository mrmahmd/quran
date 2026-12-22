// The browser's back button inside the platform (dist/assets/page-history.mjs), on a small stand-in for the browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPageHistory } from '../../dist/assets/page-history.mjs';

const settle = () => new Promise(done => setTimeout(done, 60));
function browser() {
  let pop; const list = [{ state: null }], win = { left: false, addEventListener: (_, f) => { pop = f; }, removeEventListener: () => { pop = null; } }; let i = 0;
  win.history = {
    get state() { return list[i].state; }, pushState(state) { list.splice(++i, Infinity, { state }); }, replaceState(state) { list[i] = { state }; },
    go(steps) { setTimeout(() => { if (i + steps < 0) { win.left = true; return; } if (i + steps >= list.length) return; i += steps; pop?.({ state: list[i].state }); }); },
  };
  return win;
}
function app({ visit } = {}) {
  const win = browser(), it = { win, page: 'home', edge: 0, answer: true };
  it.pages = createPageHistory({ win, documents: () => [], place: () => it.page, home: () => 'home', onEdge: () => it.edge++, visit: visit || (async page => { if (it.answer === true) { it.page = page; it.pages.track(); } return it.answer; }) });
  it.go = (page, options) => { it.page = page; it.pages.track(options); }; it.back = async () => { win.history.go(-1); await settle(); };
  it.pages.track(); return it;
}
test('back walks page by page, and the home page warns before leaving', async () => {
  const it = app(); it.go('all'); it.go('section'); it.pages.track();
  await it.back(); assert.equal(it.page, 'all'); await it.back(); assert.equal(it.page, 'home'); assert.equal(it.edge, 0);
  await it.back(); assert.deepEqual([it.page, it.edge, it.win.left], ['home', 1, false]);
  it.go('week'); await it.back(); assert.equal(it.page, 'home', 'moving on after the warning keeps back inside');
  await it.back(); assert.equal(it.win.left, true);
});
test('staying on unsaved work keeps the page and its place', async () => {
  const it = app(); it.go('all'); it.go('section'); it.answer = false;
  await it.back(); await settle(); assert.equal(it.page, 'section'); it.answer = true; await it.back(); assert.equal(it.page, 'all');
});
test('a «ارجع» button does not add a page to walk through again', async () => {
  const it = app(); it.go('all'); it.go('section'); it.go('all', { up: true }); await settle();
  await it.back(); assert.equal(it.page, 'home');
});
test('pages of another account are passed over', async () => {
  const it = app(); it.go('theirs'); it.go('theirs 2'); it.go('mine');
  it.answer = 'skip'; it.win.history.go(-1); await settle(); await settle(); assert.equal(it.win.left, true);
});
