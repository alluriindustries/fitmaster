// Small shared UI helpers: DOM, bottom sheets, toasts, inline SVG charts and icons.
export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => [...root.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmt1 = (v) => (Math.round(v * 10) / 10).toString();

export const ICON = {
  tv: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="5" width="19" height="13" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 21h8M12 18v3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  mic: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  camera: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l1.6-2.2h6.8L17 8h3v11H4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="13.3" r="3.4" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
  photo: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="9" cy="10" r="1.8" fill="currentColor"/><path d="M4 17l5-4.5 4 3.5 3-2.5 4 3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M15 15l5 5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12-7.5z" fill="currentColor"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor"/></svg>',
  next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5l9 7-9 7zM17 5h2v14h-2z" fill="currentColor"/></svg>',
  prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 5l-9 7 9 7zM5 5h2v14H5z" fill="currentColor"/></svg>',
  drop: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3s6 6.6 6 11a6 6 0 0 1-12 0c0-4.4 6-11 6-11z" fill="currentColor"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
  chevron: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
  flip: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M18 3v4h-4M6 21v-4h4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" fill="currentColor"/></svg>',
};

// ---------- Bottom sheet ----------
let sheetClose = null;
/** Open a bottom sheet. render(el) fills it; returns a close function. */
export function sheet(title, render, { onClose, tall = false } = {}) {
  closeSheet();
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = `<div class="sheet-bg"></div><section class="sheet ${tall ? 'tall' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <header class="sheet-head"><h2>${esc(title)}</h2><button class="iconbtn" data-close aria-label="Close">${ICON.close}</button></header><div class="sheet-body"></div></section>`;
  document.body.appendChild(wrap);
  const close = () => { wrap.remove(); if (sheetClose === close) sheetClose = null; onClose?.(); };
  wrap.querySelector('.sheet-bg').onclick = close;
  wrap.querySelector('[data-close]').onclick = close;
  sheetClose = close;
  render(wrap.querySelector('.sheet-body'), close);
  requestAnimationFrame(() => wrap.classList.add('open'));
  return close;
}
export function closeSheet() { sheetClose?.(); }

let toastT;
export function toast(msg) {
  let el = $('#toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  el.textContent = msg; el.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 2600);
}

/** Two-tap confirm on a button: first tap arms it, second within 4 s runs fn. */
export function confirmTap(btn, label, fn) {
  if (btn.dataset.armed === '1') { btn.dataset.armed = ''; fn(); return; }
  const old = btn.textContent; btn.dataset.armed = '1'; btn.textContent = label;
  setTimeout(() => { if (btn.dataset.armed) { btn.dataset.armed = ''; btn.textContent = old; } }, 4000);
}

// ---------- Charts (inline SVG, sized by viewBox) ----------
/** Bars with an optional target line. values: [{ label, v }] */
export function barChart(values, { target = null, color = 'var(--accent)', h = 140, unit = '' } = {}) {
  const W = 320, pad = 18, max = Math.max(1, target || 0, ...values.map((x) => x.v)) * 1.1, bw = (W - pad) / Math.max(1, values.length);
  const y = (v) => h - 18 - (v / max) * (h - 30);
  const bars = values.map((x, i) => `<rect x="${pad + i * bw + bw * 0.15}" y="${y(x.v)}" width="${bw * 0.7}" height="${Math.max(0, h - 18 - y(x.v))}" rx="3" fill="${x.v > 0 ? color : 'transparent'}"><title>${esc(x.label)}: ${Math.round(x.v)} ${unit}</title></rect>`).join('');
  const every = Math.ceil(values.length / 7);
  const labels = values.map((x, i) => (i % every === 0 ? `<text x="${pad + i * bw + bw / 2}" y="${h - 4}" text-anchor="middle">${esc(x.label)}</text>` : '')).join('');
  const t = target ? `<line x1="${pad}" x2="${W}" y1="${y(target)}" y2="${y(target)}" class="tline"/><text x="${W}" y="${y(target) - 4}" text-anchor="end" class="tlabel">target ${Math.round(target)}</text>` : '';
  return `<svg class="chart" viewBox="0 0 ${W} ${h}" role="img" aria-label="Bar chart">${bars}${t}${labels}</svg>`;
}
/** Line chart. points: [{ label, v }] */
export function lineChart(points, { h = 140, unit = '', color = 'var(--accent)' } = {}) {
  if (points.length < 2) return '<p class="sub">Not enough data for a trend yet.</p>';
  const W = 320, pad = 26, vs = points.map((p) => p.v), lo = Math.min(...vs), hi = Math.max(...vs), span = hi - lo || 1;
  const x = (i) => pad + (i / (points.length - 1)) * (W - pad - 6), y = (v) => 10 + (1 - (v - lo) / span) * (h - 34);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
  const dots = points.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.v)}" r="3" fill="${color}"><title>${esc(p.label)}: ${fmt1(p.v)} ${unit}</title></circle>`).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${h}" role="img" aria-label="Trend chart"><path d="${d}" fill="none" stroke="${color}" stroke-width="2.5"/>${dots}
    <text x="2" y="${y(hi) + 4}">${fmt1(hi)}</text><text x="2" y="${y(lo) + 4}">${fmt1(lo)}</text>
    <text x="${pad}" y="${h - 4}">${esc(points[0].label)}</text><text x="${W - 6}" y="${h - 4}" text-anchor="end">${esc(points.at(-1).label)}</text></svg>`;
}
/** Ring progress (0..1+) with centre text. */
export function ring(frac, center, sub, { size = 150, color = 'var(--accent)', over = false } = {}) {
  const r = 44, c = 2 * Math.PI * r, f = Math.max(0, Math.min(1, frac));
  return `<div class="ringbox" style="width:${size}px;height:${size}px"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="${r}" class="track"/><circle cx="50" cy="50" r="${r}" class="arc" style="stroke:${over ? 'var(--bad)' : color};stroke-dasharray:${c};stroke-dashoffset:${c * (1 - f)}"/></svg>
    <div class="ringnum"><b>${esc(center)}</b><span>${esc(sub)}</span></div></div>`;
}
/** Horizontal meter for a nutrient. kind: min | max | range */
export function meter(label, v, target, unit, kind = 'min') {
  const frac = target ? v / target : 0;
  const cls = kind === 'max' ? (frac > 1 ? 'bad' : frac > 0.85 ? 'warn' : 'good') : kind === 'range' ? (frac > 1.15 ? 'warn' : frac >= 0.85 ? 'good' : 'low') : (frac >= 0.9 ? 'good' : 'low');
  const left = kind === 'max' ? `limit ${Math.round(target)}` : `${Math.max(0, Math.round(target - v))} ${unit} left`;
  return `<div class="meter ${cls}"><div class="mrow"><span>${esc(label)}</span><span><b>${Math.round(v)}</b> / ${Math.round(target)} ${esc(unit)} · <span class="ml">${left}</span></span></div>
    <div class="mbar"><i style="width:${Math.min(100, frac * 100)}%"></i></div></div>`;
}
