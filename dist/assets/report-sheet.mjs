// One look for every report the platform downloads: A4 sheets with the Yassarnahu mark, the title and the
// school mark on top, the term and period under them, and the page number at the foot.
// A builder returns one article (reportArticle); layoutReport() cuts it into sheets; downloadSheets() saves them.
import { platformName, schoolBranch, schoolName } from './brand.mjs';
import { arabicDigits, toArabicDigits } from './dashboard-numerals.mjs';
import { preparePdfExport } from './champions-pdf.mjs?v=grouped-khairkom1';

export const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const logo = name => new URL(`../term2/img/${name}.webp`, import.meta.url).href;
const issuedOn = () => new Intl.DateTimeFormat('ar-EG', { dateStyle: 'long', timeZone: 'Asia/Riyadh' }).format(new Date());

export function sheetHeader({ kicker, title, subtitle = '', meta = [] }) {
  return `<header class="rs-head"><div class="rs-mark"><img src="${logo('logo-color')}" alt="شعار يسرناه"></div><div class="rs-title">${kicker ? `<span class="rs-kicker">${escapeHtml(kicker)}</span>` : ''}<h1>${escapeHtml(title)}</h1>${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ''}</div><div class="rs-mark"><img src="${logo('school-color')}" alt="شعار ${schoolName}"></div></header>
  <div class="rs-bar">${meta.filter(Boolean).map(text => `<span>${escapeHtml(text)}</span>`).join('')}</div>`;
}
export const sheetFooter = (extra = '') => `<footer class="rs-foot"><span>${platformName} · ${schoolName} · ${schoolBranch}</span><span>${extra || `أُعدّ في ${escapeHtml(issuedOn())}`}</span><b data-sheet-page></b></footer>`;

export const reportCell = (value, className = '') => `<td${className ? ` class="${className}"` : ''}>${escapeHtml(value ?? '—')}</td>`;
export const reportChip = (text, tone) => `<span class="rs-chip is-${tone}">${escapeHtml(text)}</span>`;
// One bar drawn as a two-colour background: html2canvas loses a coloured child inside a rounded box.
export const reportMeter = value => { const n = Math.max(0, Math.min(100, Math.round(value))); return `<td class="rs-share"><span class="rs-meter" style="background-image:linear-gradient(to left,var(--c) ${n}%,#DCE5E7 ${n}%)"></span><b>${n}%</b></td>`; };
export const reportEmpty = message => `<div class="rs-empty">${escapeHtml(message)}</div>`;
// columns: [heading, width in %, 'start' | undefined (centred)]
export const reportTable = (columns, rows) => `<table class="rs-table"><colgroup>${columns.map(([, width]) => `<col style="width:${width}%">`).join('')}</colgroup><thead><tr>${columns.map(([text, , side]) => `<th scope="col"${side ? ' class="rs-start"' : ''}>${escapeHtml(text)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;

// tone: green | gold | purple | aqua. onePage: tighten the rows before a second page is opened.
export function reportArticle({ tone = 'green', kicker, title, subtitle, meta, stats = [], body, note, onePage = false }) {
  return `<article class="rs t-${tone}" dir="rtl" lang="ar" data-title="${escapeHtml([title, ...(meta || [])].filter(Boolean).join(' · '))}"${onePage ? ' data-one-page' : ''}>${sheetHeader({ kicker, title, subtitle, meta })}<div class="rs-body">${stats.length ? `<section class="rs-stats">${stats.map(([number, label, color]) => `<div class="rs-stat is-${color || 'blue'}"><strong>${escapeHtml(number)}</strong><span>${escapeHtml(label)}</span></div>`).join('')}</section>` : ''}${body}${note ? `<aside class="rs-note">${escapeHtml(note)}</aside>` : ''}</div>${sheetFooter()}</article>`;
}

const LEAST_ROWS = 3; // never leave a heading with one or two rows at the foot of a page
const tightness = ['', 'rs-tight', 'rs-tighter'];

function sheetsOf(article, host) {
  const blocks = [...article.querySelector('.rs-body').children];
  const frame = article.cloneNode(true);
  frame.querySelector('.rs-body').replaceChildren();
  const sheets = [];
  let body;
  const open = () => {
    const sheet = frame.cloneNode(true);
    if (sheets.length) sheet.classList.add('rs-next');
    host.append(sheet); sheets.push(sheet); body = sheet.querySelector('.rs-body');
  };
  const fits = () => body.scrollHeight <= body.clientHeight + 1;
  open();

  if (article.hasAttribute('data-one-page')) {
    for (const size of tightness) {
      if (size) frame.classList.add(size);
      sheets.pop().remove(); open();
      body.append(...blocks.map(block => block.cloneNode(true)));
      if (fits()) return sheets;
    }
    frame.className = article.className;
    sheets.pop().remove(); open();
  }

  for (const block of blocks) {
    const whole = block.cloneNode(true);
    body.append(whole);
    if (fits()) continue;
    whole.remove();
    const rows = [...block.querySelectorAll('.rs-table > tbody > tr')];
    if (!rows.length) { if (body.childElementCount) open(); body.append(whole); continue; }
    let at = 0;
    while (at < rows.length) {
      const part = block.cloneNode(true), tbody = part.querySelector('.rs-table > tbody');
      tbody.replaceChildren();
      if (at) part.querySelector('.rs-section-head h2')?.append(' (تابع)');
      const fresh = !body.childElementCount;
      body.append(part);
      let count = 0;
      while (at + count < rows.length) {
        const row = rows[at + count].cloneNode(true);
        tbody.append(row);
        if (!fits()) { row.remove(); break; }
        count++;
      }
      const left = rows.length - at - count;
      if (!fresh && left && count < LEAST_ROWS) { part.remove(); open(); continue; }
      if (!count) { tbody.append(rows[at].cloneNode(true)); count = 1; } // a row taller than the page
      at += count;
      if (at < rows.length) open();
    }
  }
  return sheets;
}

// markup: one article or several, each starting on a page of its own. Returns the detached pages.
export async function layoutReport(markup) {
  await Promise.all([400, 600, 800].map(weight => document.fonts.load(`${weight} 20px AlexandriaReport`, 'تقرير')));
  const source = document.createElement('div');
  source.innerHTML = markup;
  const host = document.createElement('div'), pages = document.createElement('div');
  host.className = 'rs-host'; pages.className = 'rs-pages';
  host.append(pages); document.body.append(host);
  try {
    const articles = [...source.querySelectorAll('article.rs')];
    articles.forEach(article => { arabicDigits(article)(); sheetsOf(article, pages); });
    pages.dataset.title = toArabicDigits(articles[0].dataset.title);
    numberSheets(pages);
    await Promise.all([...pages.querySelectorAll('img')].map(image => image.decode()));
    pages.remove();
    return pages;
  } finally { host.remove(); }
}

export function numberSheets(pages) {
  const number = new Intl.NumberFormat('ar-EG');
  [...pages.children].forEach((page, index) => { page.querySelector('[data-sheet-page]').textContent = `صفحة ${number.format(index + 1)} من ${number.format(pages.children.length)}`; });
}

export async function sheetsPdf(pages, title = pages.dataset.title, onPage) {
  await preparePdfExport();
  const pdf = new window.jspdf.jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const host = document.createElement('div'); host.className = 'rs-host';
  const copy = pages.cloneNode(true); copy.style.zoom = '';
  host.append(copy); document.body.append(host);
  try {
    await Promise.all([...copy.querySelectorAll('img')].map(image => image.decode()));
    const sheets = [...copy.children], scale = sheets.length > 8 ? 1.6 : 2;
    for (const [index, sheet] of sheets.entries()) {
      onPage?.(index + 1, sheets.length);
      copy.replaceChildren(sheet); // html2canvas copies the whole document: keep only the page being drawn
      const canvas = await window.html2canvas(sheet, { width: 1000, height: 1414, scale, windowWidth: 1280, windowHeight: 1500, scrollX: 0, scrollY: 0, backgroundColor: '#ffffff', logging: false });
      if (index) pdf.addPage();
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.93), 'JPEG', 0, 0, 210, 297);
      canvas.width = canvas.height = 0;
    }
    pdf.setProperties({ title: `${title} · ${platformName}`, author: schoolName });
    return pdf.output('blob');
  } finally { host.remove(); }
}

export async function downloadSheets(pages, onPage) {
  const url = URL.createObjectURL(await sheetsPdf(pages, undefined, onPage));
  const link = Object.assign(document.createElement('a'), { href: url, download: `${pages.dataset.title.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s*·\s*/g, ' - ')}.pdf` });
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
