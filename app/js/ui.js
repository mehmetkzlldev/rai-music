// Arayüz yardımcıları: DOM kurucu, biçimlendirme, bildirim, menü, pencere, sürükle-bırak.
import { icon } from './icons.js';

export const $ = sel => document.querySelector(sel);

// Güvenli DOM kurucu: metinler her zaman textContent olarak eklenir.
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (tag === 'img') {
    // Uzak görseller yönlendiren bilgisi olmadan istenir; yüklenemeyen görsel gizlenir.
    el.referrerPolicy = 'no-referrer';
    el.addEventListener('error', () => el.classList.add('broken'));
    el.addEventListener('load', () => el.classList.remove('broken'));
  }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid);
  return el;
}

// Büyük kapaklar için yüksek çözünürlüklü görsel (1280×720). Video için büyük görsel yoksa
// sunucu 120 piksellik bir yer tutucu döndürür; o zaman 480×360'lık görsele düşülür
// (o görselin üst ve altındaki siyah bantlar CSS ile kırpılır: .letterbox).
export function hiRes(img, videoId) {
  // Sırayla denenir: 1280×720 (yeni videolar) → 640×480 → 480×360 (her videoda var).
  const sources = [['hq720', false], ['sddefault', true], ['hqdefault', true]];
  let step = 0;
  const load = () => {
    const [name, letterbox] = sources[step];
    const last = step === sources.length - 1;
    const next = () => { step++; load(); };
    img.classList.toggle('letterbox', letterbox);
    img.onload = last ? null : () => { if (img.naturalWidth < 400) next(); };
    img.onerror = last ? null : next;
    img.src = `https://i.ytimg.com/vi/${videoId}/${name}.jpg`;
  };
  load();
  return img;
}

export function ic(name, cls = '') {
  const span = h('span', { class: ('ic ' + cls).trim(), 'aria-hidden': 'true' });
  span.innerHTML = icon(name); // sabit, güvenilir SVG
  return span;
}

export function fmt(seconds) {
  if (seconds == null || !isFinite(seconds)) return '–';
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const min = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return hrs ? `${hrs}:${String(min).padStart(2, '0')}:${sec}` : `${min}:${sec}`;
}

export function fmtLong(seconds) {
  const min = Math.round(seconds / 60);
  return min >= 60 ? `${Math.floor(min / 60)} sa ${min % 60} dk` : `${min} dk`;
}

const compactFormat = new Intl.NumberFormat('tr', { notation: 'compact', maximumFractionDigits: 1 });
export const compact = n => compactFormat.format(n);

export function openExternal(url) {
  if (window.rai) window.rai.open(url);
  else window.open(url, '_blank', 'noopener');
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const area = h('textarea', { style: 'position:fixed;opacity:0' });
    area.value = text;
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
}

export function toast(message, type = '') {
  const el = h('div', { class: 'toast ' + type, role: type === 'err' ? 'alert' : 'status' }, message);
  $('#toasts').append(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, type === 'err' ? 4500 : 2400);
}

/* ---------- Menü ---------- */

const menuEl = () => $('#menu');
export const menuOpen = () => !menuEl().hidden;

export function closeMenu() {
  const el = menuEl();
  el.hidden = true;
  el.replaceChildren();
}

// items: { label, icon, run, danger, keep, checked } | { heading } | 'sep'
export function openMenu(pos, items) {
  closeMenu();
  const el = menuEl();
  for (const item of items) {
    if (!item) continue;
    if (item === 'sep') { el.append(h('div', { class: 'menu-sep', role: 'separator' })); continue; }
    if (item.heading) { el.append(h('div', { class: 'menu-label' }, item.heading)); continue; }
    el.append(h('button', {
      class: 'menu-item' + (item.danger ? ' danger' : '') + (item.checked ? ' checked' : ''), role: 'menuitem',
      onclick: e => { e.stopPropagation(); if (!item.keep) closeMenu(); item.run(); },
    }, item.icon ? ic(item.icon) : h('span', { class: 'ic' }), h('span', { class: 'grow' }, item.label), item.checked ? ic('check') : null));
  }
  el.hidden = false;
  const box = el.getBoundingClientRect();
  const x = Math.max(8, Math.min(pos.alignRight ? pos.x - box.width : pos.x, innerWidth - box.width - 8));
  const y = Math.max(8, Math.min(pos.above ? pos.y - box.height : pos.y, innerHeight - box.height - 8));
  el.style.left = x + 'px';
  el.style.top = y + 'px';
  el.querySelector('button')?.focus();
}

// Tıklanan düğmenin altına (ya da sağ tık noktasına) hizalı menü konumu.
export function menuPos(e, opts = {}) {
  if (e.type === 'contextmenu') return { x: e.clientX, y: e.clientY };
  const r = e.currentTarget.getBoundingClientRect();
  return opts.above ? { x: r.right, y: r.top - 6, alignRight: true, above: true } : { x: r.right, y: r.bottom + 4, alignRight: true };
}

/* ---------- Pencere (modal) ---------- */

let closeCurrent = null;
export const modalOpen = () => !!closeCurrent;
export function closeModal() { closeCurrent?.(); }

export function modal({ title, body, actions, wide = false, onClose = null }) {
  closeCurrent?.();
  const previous = document.activeElement;
  const close = () => { backdrop.remove(); closeCurrent = null; previous?.focus?.(); onClose?.(); };
  const submit = actions.find(a => a.submit);
  const foot = h('div', { class: 'modal-foot' }, actions.map(a => h('button', {
    class: 'btn' + (a.primary ? ' primary' : '') + (a.danger ? ' danger' : ''),
    type: a.submit ? 'submit' : 'button',
    onclick: a.submit ? null : () => (a.run ? a.run(close) : close()),
  }, a.label)));
  const form = h('form', {
    class: 'modal' + (wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title,
    onsubmit: e => { e.preventDefault(); submit?.run(close); },
  }, h('h2', {}, title), h('div', { class: 'modal-body' }, body), foot);
  const backdrop = h('div', { class: 'modal-back', onmousedown: e => { if (e.target === backdrop) close(); } }, form);
  $('#modal-root').append(backdrop);
  closeCurrent = close;
  // preventScroll: uzun pencereler (ör. tasarım seçici) alttaki düğmeye kaymadan, baştan açılsın.
  (form.querySelector('input, select') || form.querySelector('.btn.primary') || form.querySelector('button'))?.focus({ preventScroll: true });
  return { close, form, foot };
}

/* ---------- Sürükle-bırak sıralama ---------- */

// Kapsayıcıdaki `selector` öğeleri draggable="true" ve data-i (gerçek dizin) taşımalıdır.
// Bırakıldığında onMove(from, to) çağrılır; `to`, öğe çıkarıldıktan sonraki hedef dizindir.
export function sortable(container, selector, onMove) {
  let from = -1;
  const clear = () => container.querySelectorAll(selector).forEach(el => el.classList.remove('drop-before', 'drop-after', 'dragging'));
  const after = (e, el) => { const r = el.getBoundingClientRect(); return e.clientY > r.top + r.height / 2; };

  container.addEventListener('dragstart', e => {
    const el = e.target.closest?.(selector);
    if (!el || el.getAttribute('draggable') !== 'true') return;
    from = Number(el.dataset.i);
    el.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(from));
  });
  container.addEventListener('dragover', e => {
    if (from < 0) return;
    const el = e.target.closest?.(selector);
    if (!el) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    container.querySelectorAll(selector).forEach(x => x.classList.remove('drop-before', 'drop-after'));
    el.classList.add(after(e, el) ? 'drop-after' : 'drop-before');
  });
  container.addEventListener('drop', e => {
    if (from < 0) return;
    const el = e.target.closest?.(selector);
    if (!el) return;
    e.preventDefault();
    let to = Number(el.dataset.i) + (after(e, el) ? 1 : 0);
    if (to > from) to--;
    const start = from;
    from = -1;
    clear();
    if (to !== start) onMove(start, to);
  });
  container.addEventListener('dragend', () => { from = -1; clear(); });
}
