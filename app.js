import { openStore, cloudReady, authState, signInGoogle, signOutUser } from './data.js';
import { vapidPublicKey } from './config.js';
import {
  pad, ymd, monthKey, parseYmd, addDays, mondayOf, startOfDay,
  periodKey, isDone, returnDate, nextDue, addMonths, zonedDate, notifPrefs, changes,
  scheduled, isPending, occursOn, findOccurrence, dueAfter, everyLabel, scheduleLabel, UNIDADES, parseProducto, categoriaDe, parseFecha } from './logic.js';

/* =====================================================================
   Nuestro hogar — tareas, compras, menú, recetas, estante y gastos
   ===================================================================== */

const COLS = ['tareas', 'zonas', 'compras', 'menu', 'gastos', 'ajustes', 'recetas', 'secciones', 'estante', 'productos', 'eventos', 'miembros', 'notas', 'notif'];
const TESSERACT = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.esm.min.js';
const ZXING = 'https://cdn.jsdelivr.net/npm/@zxing/browser@0.1.5/+esm';
const pushReady = cloudReady && !!vapidPublicKey && !/^PEGA/i.test(vapidPublicKey);

/* ------------------------- Utilidades ------------------------- */
/* append() nativo escribe «null»/«undefined»/«false» como texto: lo filtramos para poder usar `cond && elemento`. */
const _append = Element.prototype.append;
Element.prototype.append = function append(...kids) {
  return _append.apply(this, kids.flat(Infinity).filter((k) => k != null && k !== false));
};
const $ = (sel, root = document) => root.querySelector(sel);

function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v; // solo con constantes internas (iconos)
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k in el) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  if (props?.onclick && /^(div|section)$/.test(tag) && props.class !== 'overlay') {
    if (!el.hasAttribute('role')) el.setAttribute('role', 'button');
    el.tabIndex = 0;
    el.addEventListener('keydown', (e) => {
      if (e.target === el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); el.click(); }
    });
  }
  if (props?.placeholder && !el.hasAttribute('aria-label')) el.setAttribute('aria-label', props.placeholder);
  if (props?.class === 'group-title') { el.setAttribute('role', 'heading'); el.setAttribute('aria-level', '2'); }
  return el;
}

const LS = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* nada */ } },
};

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
const sum = (arr) => arr.reduce((a, b) => a + b, 0);
const eur = (n) => new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(n || 0);
const parseNum = (s) => {
  let t = String(s).replace(/[\s€]/g, '');
  if (/^[1-9]\d{0,2}(\.\d{3})+(,\d*)?$/.test(t)) t = t.replace(/\./g, ''); // punto de miles
  return Number(t.replace(',', '.'));
};
const lines = (s) => String(s || '').split('\n').map((x) => x.trim()).filter(Boolean);
const byOrder = (arr) => [...arr].sort((a, b) => (a.order || 0) - (b.order || 0) || String(a.name).localeCompare(String(b.name)));
const fmtLong = (d) => cap(d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }));
const fmtShort = (d) => d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
const fmtBack = (d) => {
  const diff = Math.round((startOfDay(d) - startOfDay(new Date())) / 864e5);
  return diff === 1 ? 'mañana' : d.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
};
const daysLeft = (s) => Math.round((parseYmd(s) - startOfDay(new Date())) / 864e5);
const isUrl = (s) => /^https?:\/\//i.test(String(s || ''));

function monthLabel(key) {
  const [y, m] = key.split('-').map(Number);
  return cap(new Date(y, m - 1, 1).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }));
}
function shiftMonth(key, delta) {
  const [y, m] = key.split('-').map(Number);
  return monthKey(new Date(y, m - 1 + delta, 1));
}
function randomCode() {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  const buf = new Uint8Array(18);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => chars[b % chars.length]).join('');
}

/* ------------------------- Iconos ------------------------- */
const svg = (inner, extra = '') =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${extra}>${inner}</svg>`;
const I = {
  check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 'stroke-width="3"'),
  plus: svg('<path d="M12 5v14M5 12h14"/>', 'stroke-width="2.6"'),
  camera: svg('<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>'),
  bell: svg('<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>'),
  bellOff: svg('<path d="M13.73 21a2 2 0 0 1-3.46 0"/><path d="M18.63 13A17.89 17.89 0 0 1 18 8"/><path d="M6.26 6.26A5.86 5.86 0 0 0 6 8c0 7-3 9-3 9h14"/><path d="M18 8a6 6 0 0 0-9.33-5"/><path d="M1 1l22 22"/>'),
  tareas: svg('<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>'),
  compras: svg('<circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/>'),
  menu: svg('<path d="M18 8h1a4 4 0 0 1 0 8h-1"/><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"/><path d="M6 1v3M10 1v3M14 1v3"/>'),
  recetas: svg('<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>'),
  despensa: svg('<path d="M7 3h10v3H7z"/><path d="M6 8a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2z"/>'),
  buscar: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
  teclado: svg('<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>'),
  barras: svg('<path d="M4 5v14M8 5v14M11 5v14M15 5v14M17 5v14M20 5v14"/>'),
  ban: svg('<circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/>'),
  estante: svg('<path d="M21 8v13H3V8"/><path d="M1 3h22v5H1z"/><path d="M10 12h4"/>'),
  gastos: svg('<rect x="1" y="4" width="22" height="16" rx="2" ry="2"/><path d="M1 10h22"/>'),
  agenda: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 4v16"/>'),
  inicio: svg('<path d="M3 11l9-8 9 8"/><path d="M5 10v10h5v-6h4v6h5V10"/>'),
  calendario: svg('<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>'),
  ajustes: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>'),
};
const icon = (name, cls = 'ic') => h('span', { class: cls, html: I[name] });

/* ------------------------- Constantes ------------------------- */
const FREQS = [
  { id: 'diaria', label: 'Diaria' },
  { id: 'semanal', label: 'Semanal' },
  { id: 'quincenal', label: 'Quincenal' },
  { id: 'mensual', label: 'Mensual' },
  { id: 'anual', label: 'Anual' },
  { id: 'unica', label: 'Puntual' },
];
const FREQ_LABEL = Object.fromEntries(FREQS.map((f) => [f.id, f.label]));
const FREQ_ORDER = Object.fromEntries(FREQS.map((f, i) => [f.id, i]));

const URG = [
  { v: 3, label: 'Urgente', short: 'Urgente' },
  { v: 2, label: 'Medio', short: 'Medio' },
  { v: 1, label: 'Poco urgente', short: 'Poco' },
  { v: 0, label: 'Nada urgente', short: 'Nada' },
];

const DEFAULT_ZONES = [
  { id: 'cocina', name: 'Cocina', emoji: '🍳', order: 1 },
  { id: 'bano', name: 'Baño', emoji: '🚿', order: 2 },
  { id: 'habitacion', name: 'Habitación', emoji: '🛏️', order: 3 },
  { id: 'salon', name: 'Salón', emoji: '🛋️', order: 4 },
  { id: 'mascotas', name: 'Mascotas', emoji: '🐾', order: 5 },
  { id: 'proyectos', name: 'Proyectos y arreglos', emoji: '🔨', order: 6 },
];
const DEFAULT_SECTIONS = [
  { id: 'nevera', name: 'Nevera', emoji: '🧊', order: 1 },
  { id: 'congelador', name: 'Congelador', emoji: '❄️', order: 2 },
  { id: 'estante', name: 'Armario', emoji: '🥫', order: 3 },
];

const DAYS_SHORT = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const SLOTS = {
  desayuno: { id: 'desayuno', label: 'Desayuno', emoji: '☕' },
  media: { id: 'media', label: 'Media mañana', emoji: '🍎' },
  comida: { id: 'comida', label: 'Comida', emoji: '🍝' },
  merienda: { id: 'merienda', label: 'Merienda', emoji: '🥪' },
  cena: { id: 'cena', label: 'Cena', emoji: '🌙' },
};
const SLOTS_BY_N = {
  2: ['comida', 'cena'],
  3: ['desayuno', 'comida', 'cena'],
  5: ['desayuno', 'media', 'comida', 'merienda', 'cena'],
};
const TIPOS = [['', 'Cualquiera'], ['desayuno', 'Desayuno'], ['comida', 'Comida'], ['cena', 'Cena'], ['snack', 'Snack / postre']];
const tipoOfSlot = (id) => ({ media: 'snack', merienda: 'snack' }[id] || id);

const FIXED = [
  { id: 'mensual', label: 'Mensual', months: 1 },
  { id: 'trimestral', label: 'Trimestral', months: 3 },
  { id: 'semestral', label: 'Semestral', months: 6 },
  { id: 'anual', label: 'Anual', months: 12 },
];

/* ------------------------- Estado ------------------------- */
const S = {
  tab: 'inicio',
  user: null,
  name: '',
  code: '',
  store: null,
  ready: false,
  data: Object.fromEntries(COLS.map((c) => [c, []])),
  srv: {}, // colecciones ya confirmadas por el servidor (no solo caché)
  hooks: {},
  seeding: {},
  today: ymd(new Date()),
  ui: {
    taskView: 'zona', taskFilter: 'todas',
    shopList: 'comida', newUrg: 2, openUrg: null,
    date: ymd(new Date()), followToday: true, openMeal: null,
    month: monthKey(new Date()), calDay: ymd(new Date()), calOpen: false, calView: LS.get('hogar_calview') === 'agenda' ? 'agenda' : 'mes',
    recSearch: '', estSearch: '', estSec: 'todas', lastSec: null,
  },
};
const ST = { cols: {}, errors: {}, error: null };

/* ------------------------- Tareas ------------------------- */
const isDoneNow = (t) => isDone(t, new Date());
const isPendingNow = (t) => isPending(t, new Date());

function toggleTask(t) {
  const now = new Date();
  S.store.update('tareas', t.id, isDone(t, now)
    ? { doneKey: null, doneDay: null, doneBy: null, doneById: null, doneAt: null }
    : { doneKey: periodKey(t.freq, now), doneDay: ymd(now), doneBy: S.name, doneById: myId(), doneAt: Date.now() });
}
function toggleMute(t) {
  S.store.update('tareas', t.id, { silenciada: !t.silenciada });
  toast(t.silenciada ? `🔔 Avisos activados para «${t.name}»` : `🔕 Sin avisos para «${t.name}»`);
}
const zoneOf = (id) => S.data.zonas.find((z) => z.id === id);

/* ------------------------- Menú -> compra ------------------------- */
const itemName = (c) => norm(c.orig || c.name); // orig: nombre antes de renombrarlo en la lista
/* Quita un ingrediente, salvo que otra comida de hoy en adelante lo necesite. */
function dropItem(c, gone) {
  const other = S.data.menu.find((m) => !gone.includes(m.id) && String(m.id).slice(0, 10) >= ymd(new Date()) &&
    (m.ingredientes || []).some((i) => norm(i) === itemName(c)));
  if (other) S.store.update('compras', c.id, { src: other.id });
  else S.store.del('compras', c.id);
}
function syncIngredients(key, ingredientes) {
  const mine = S.data.compras.filter((c) => c.src === key);
  const want = new Map();
  ingredientes.forEach((i) => { const n = norm(i); if (n && !want.has(n)) want.set(n, i.trim()); });

  mine.forEach((c) => { if (!c.done && !want.has(itemName(c))) dropItem(c, [key]); });

  const pendingFood = new Set(S.data.compras
    .filter((c) => (c.lista || 'comida') === 'comida' && !c.done).map(itemName));
  // Una receta se puede volver a comprar; una comida ya comprada no se repite al reeditarla.
  const mineNames = new Set(mine.filter((c) => !c.done || !key.startsWith('receta_')).map(itemName));
  let added = 0;
  for (const [n, label] of want) {
    if (mineNames.has(n) || pendingFood.has(n)) continue;
    S.store.add('compras', { name: label, lista: 'comida', urg: 2, done: false, doneBy: null, doneAt: null, src: key });
    added++;
  }
  return added;
}
function removeMealItems(...keys) {
  S.data.compras.filter((c) => keys.includes(c.src) && !c.done).forEach((c) => dropItem(c, keys));
}
function addToList(name, lista) {
  if (S.data.compras.some((c) => (c.lista || 'comida') === lista && !c.done && norm(c.name) === norm(name))) { toast('Ya está en la lista'); return; }
  S.store.add('compras', { name, lista, urg: 2, done: false, doneBy: null, doneAt: null, src: null });
  toast('🛒 Añadido a la compra');
}

/* ------------------------- Hojas (ventanas) y avisos ------------------------- */
function openSheet(title, build, onClose, opts = {}) {
  const root = $('#sheet-root');
  const overlay = h('div', { class: 'overlay', onclick: (e) => { if (e.target === overlay) close(); } });
  const body = h('div', { class: 'sheet-body' });
  const opener = document.activeElement;
  const panel = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, tabIndex: -1 },
    h('div', { class: 'sheet-head' },
      h('h2', {}, title),
      h('button', { class: 'icon-btn', 'aria-label': 'Cerrar', onclick: () => close() }, '✕')),
    body);
  if (opts.center) overlay.classList.add('center');
  if (opts.swipeDown) {
    const head = panel.firstChild;
    head.classList.add('drag');
    if (opts.cancel) { // «Cancelar» a la izquierda y título centrado
      head.classList.add('with-cancel');
      const x = head.querySelector('button');
      x.textContent = 'Cancelar'; x.classList.add('cancel'); head.prepend(x);
    }
    let y0 = null; let dy = 0;
    panel.addEventListener('touchstart', (e) => { y0 = !e.target.closest('[data-noswipe]') && (head.contains(e.target) || body.scrollTop <= 0) ? e.touches[0].clientY : null; dy = 0; }, { passive: true });
    panel.addEventListener('touchmove', (e) => {
      if (y0 == null) return;
      dy = e.touches[0].clientY - y0;
      if (dy > 0) { if (e.cancelable) e.preventDefault(); panel.style.transform = `translateY(${dy}px)`; }
    }, { passive: false });
    panel.addEventListener('touchend', () => { panel.style.transform = ''; if (y0 != null && dy > 90) close(); y0 = null; });
  }
  overlay.append(panel);
  root.append(overlay);
  document.body.classList.add('lock');
  if (!history.state?.sheet) history.pushState({ tab: S.tab, sheet: true }, '');
  lockBackground();
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    overlay.remove();
    if (!root.children.length) document.body.classList.remove('lock');
    lockBackground();
    if (onClose) onClose();
    if (opener?.isConnected) opener.focus({ preventScroll: true });
  }
  build(body, close);
  if (!panel.contains(document.activeElement)) panel.focus({ preventScroll: true });
  return close;
}
function lockBackground() {
  const sheets = [...$('#sheet-root').children];
  sheets.forEach((o, i) => { o.inert = i < sheets.length - 1; });
  ['#stick', '#view', '#tabs'].forEach((s) => { $(s).inert = sheets.length > 0; });
}
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  const last = $('#sheet-root').lastElementChild;
  if (last) last.querySelector('.sheet-head .icon-btn')?.click();
});

let toastTimer;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2800);
}

/* ------------------------- Componentes de formulario ------------------------- */
const field = (label, input, hint) => {
  if (!/^(INPUT|SELECT|TEXTAREA)$/.test(input.tagName)) input.setAttribute('role', 'group');
  input.setAttribute('aria-label', label);
  return h('div', { class: 'field' }, h('label', {}, label), input, hint && h('div', { class: 'hint' }, hint));
};
function bad(el) {
  el.classList.add('err');
  el.setAttribute('aria-invalid', 'true');
  el.focus();
  el.addEventListener('input', () => { el.classList.remove('err'); el.removeAttribute('aria-invalid'); }, { once: true });
  toast('Revisa el campo marcado');
}

function chipGroup(options, value, onChange) {
  let current = value;
  const wrap = h('div', { class: 'chips', style: 'flex-wrap:wrap' });
  const paint = () => wrap.querySelectorAll('.chip').forEach((b) => { const on = b.dataset.v === String(current); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  options.forEach(([v, label, extra]) => {
    wrap.append(h('button', {
      type: 'button', class: 'chip', 'data-v': String(v),
      onclick: () => { current = v; paint(); if (onChange) onChange(v); },
    }, extra || null, label));
  });
  paint();
  return { el: wrap, get: () => current };
}
const bubble = (v, cls = '') => h('span', { class: `bubble b${v} ${cls}` });

function seg(options, value, onPick) {
  return h('div', { class: 'seg' }, options.map(([v, label]) =>
    h('button', { type: 'button', class: String(v) === String(value) ? 'on' : '', 'aria-pressed': String(String(v) === String(value)), onclick: () => onPick(v) }, label)));
}

const searchBox = (value, placeholder, onInput) => {
  const input = h('input', { type: 'search', value, placeholder, autocomplete: 'off', enterKeyHint: 'search' });
  input.addEventListener('input', () => onInput(input.value));
  return h('div', { class: 'search' }, input);
};

/* ============================ TAREAS ============================ */
function chromeTareas(box) {
  const U = S.ui;
  box.append(
    seg([['zona', 'Por zona'], ['freq', 'Por frecuencia']], U.taskView, (v) => { U.taskView = v; refresh(); }),
    h('div', { class: 'chips' }, [['todas', 'Todas'], ['pendientes', 'Pendientes'], ['hechas', 'Hechas']].map(([v, l]) =>
      h('button', { class: 'chip' + (U.taskFilter === v ? ' on' : ''), 'aria-pressed': String(U.taskFilter === v), onclick: () => { U.taskFilter = v; refresh(); } }, l))),
  );
}

function viewTareas(root) {
  const U = S.ui;
  const all = S.data.tareas;
  const done = all.filter(isDoneNow).length;
  const total = done + all.filter(isPendingNow).length; // las que aún no tocan no cuentan
  const pct = total ? Math.round((done / total) * 100) : 0;

  root.append(h('section', { class: 'hero' },
    h('div', { class: 'hero-row' },
      h('div', {},
        h('div', { class: 'hero-kicker' }, `Hola, ${S.name}`),
        h('div', { class: 'hero-big' }, !all.length ? 'Empieza aquí' : !total ? 'Nada para hoy' : done === total ? '¡Todo hecho! 🎉' : `${done} de ${total} hechas`)),
      h('div', { class: 'hero-pct' }, total ? pct + '%' : '✨')),
    h('div', { class: 'bar' }, h('i', { style: `width:${pct}%` }))));

  if (!all.length) {
    root.append(h('div', { class: 'empty' }, h('div', { class: 'big' }, '🧹'),
      h('b', {}, 'Aún no hay tareas'), 'Pulsa + para añadir la primera: diaria, semanal, puntual…'));
    return;
  }

  const f = U.taskFilter;
  const list = all.filter((t) => f === 'todas' || (f === 'pendientes' ? isPendingNow(t) : isDoneNow(t)));
  if (!list.length) {
    root.append(h('div', { class: 'empty' }, h('div', { class: 'big' }, f === 'hechas' ? '🌱' : '✅'),
      h('b', {}, f === 'hechas' ? 'Nada hecho todavía' : 'No queda nada pendiente')));
  }

  const rank = (a, b) => (isDoneNow(a) - isDoneNow(b)) || (FREQ_ORDER[a.freq] - FREQ_ORDER[b.freq]) ||
    String(a.name).localeCompare(String(b.name));

  if (U.taskView === 'zona') {
    const zonas = byOrder(S.data.zonas);
    const known = new Set(zonas.map((z) => z.id));
    const groups = zonas.map((z) => ({ id: z.id, title: z.name, emoji: z.emoji, items: list.filter((t) => t.zona === z.id) }));
    groups.push({ id: null, title: 'Sin zona', emoji: '📦', items: list.filter((t) => !known.has(t.zona)) });
    groups.filter((g) => g.items.length).forEach((g) => root.append(groupCard(g, false, rank)));
  } else {
    FREQS.map((fr) => ({ id: null, title: fr.label, emoji: freqEmoji(fr.id), items: list.filter((t) => t.freq === fr.id) }))
      .filter((g) => g.items.length).forEach((g) => root.append(groupCard(g, true, rank)));
  }

  const doneOnce = all.filter((t) => t.freq === 'unica' && isDoneNow(t));
  if (doneOnce.length) {
    root.append(h('button', {
      class: 'link-btn',
      onclick: () => { if (confirm(`¿Quitar ${doneOnce.length} tarea(s) puntual(es) ya hechas?`)) doneOnce.forEach((t) => S.store.del('tareas', t.id)); },
    }, `Quitar ${doneOnce.length} puntual(es) hecha(s)`));
  }
}
const freqEmoji = (id) => ({ diaria: '☀️', semanal: '📅', quincenal: '🗓️', mensual: '🌙', anual: '🎯', unica: '📌' }[id]);

function groupCard(g, showZone, rank) {
  const n = g.items.length;
  const d = g.items.filter(isDoneNow).length;
  return h('section', { class: 'card group' },
    h('div', { class: 'group-head' },
      h('div', { class: 'group-title' }, h('span', { class: 'emoji' }, g.emoji), g.title),
      h('div', { class: 'group-count' }, `${d}/${n}`),
      g.id && h('button', { class: 'mini', 'aria-label': 'Añadir tarea aquí', onclick: () => taskSheet(null, g.id) }, icon('plus'))),
    [...g.items].sort(rank).map((t) => taskRow(t, showZone)));
}

function taskRow(t, showZone) {
  const d = isDoneNow(t);
  const z = zoneOf(t.zona);
  const next = scheduled(t) && !isPendingNow(t)
    ? (t.modo === 'desde' ? dueAfter(t) : findOccurrence(t, addDays(new Date(), d ? 1 : 0), 1)) : null;
  const back = scheduled(t) ? next : d ? returnDate(t) : null;
  const desde = t.modo === 'desde' && t.freq !== 'unica';
  return h('div', { class: 'row' + (d ? ' done' : '') },
    h('button', { class: 'check' + (d ? ' on' : ''), 'aria-label': `${d ? 'Marcar como pendiente' : 'Marcar como hecha'}: ${t.name}`, onclick: () => toggleTask(t) }, icon('check', '')),
    h('div', { class: 'row-main', onclick: () => taskSheet(t) },
      h('div', { class: 'row-title' }, t.name),
      h('div', { class: 'row-meta' },
        h('span', { class: `pill f-${t.freq}`, title: desde ? 'Se cuenta desde que la haces' : '' }, (scheduled(t) ? scheduleLabel(t) : FREQ_LABEL[t.freq] || t.freq) + (desde ? ' ⟳' : '')),
        showZone && z && h('span', {}, `${z.emoji} ${z.name}`),
        whoNames(t.asignada) && h('span', {}, `👤 ${whoNames(t.asignada)}`),
        t.comments?.length && h('span', {}, `💬 ${t.comments.length}`),
        d && t.doneBy && h('span', { class: 'by' }, `✓ ${t.doneBy}`),
        back && h('span', {}, `↻ ${fmtBack(back)}`))),
    !d && h('button', {
      class: 'bell' + (t.silenciada ? ' off' : ''),
      'aria-label': t.silenciada ? 'Activar avisos de esta tarea' : 'Silenciar avisos de esta tarea',
      onclick: () => toggleMute(t),
    }, icon(t.silenciada ? 'bellOff' : 'bell', '')));
}

const MAX_CADA = { diaria: 30, semanal: 26, mensual: 24, anual: 10 };
const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const ORDINALS = [[1, 'Primer'], [2, 'Segundo'], [3, 'Tercer'], [4, 'Cuarto'], [5, 'Último']];
const dayMonth = (s) => parseYmd(s).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' });

/* Calendario por meses que se pasa con el dedo (desplazamiento nativo con imán). */
function monthPicker(value, onPick) {
  let selected = value;
  const today = ymd(new Date());
  const base = parseYmd(value);
  const track = h('div', { class: 'mp-track' });
  const buttons = [];
  for (let i = -12; i <= 24; i++) {
    const first = new Date(base.getFullYear(), base.getMonth() + i, 1);
    const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const grid = h('div', { class: 'mp-grid' }, WEEKDAYS.map((w) => h('span', { class: 'mp-wd', 'aria-hidden': 'true' }, w[0])),
      Array.from({ length: (first.getDay() + 6) % 7 }, () => h('span', {})));
    for (let n = 1; n <= days; n++) {
      const key = ymd(new Date(first.getFullYear(), first.getMonth(), n));
      const b = h('button', { type: 'button', class: 'mp-day' + (key === today ? ' today' : ''), 'data-day': key, 'aria-label': fmtLong(parseYmd(key)),
        onclick: () => { selected = key; paint(); onPick(key); } }, n);
      buttons.push(b);
      grid.append(b);
    }
    track.append(h('div', { class: 'mp-month' },
      h('div', { class: 'mp-title' }, first.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' })), grid));
  }
  const paint = () => buttons.forEach((b) => { const on = b.dataset.day === selected; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  const move = (n) => track.scrollBy({ left: n * track.clientWidth, behavior: 'smooth' });
  const el = h('div', { class: 'mp', 'data-noswipe': '' }, track, h('div', { class: 'mp-nav' },
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Mes anterior', onclick: () => move(-1) }, '‹'),
    h('span', { class: 'tag' }, 'Desliza para cambiar de mes'),
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Mes siguiente', onclick: () => move(1) }, '›')));
  el.hidden = true;
  return {
    el,
    toggle() {
      el.hidden = !el.hidden;
      if (!el.hidden) { paint(); track.scrollLeft = 12 * track.clientWidth; }
    },
  };
}

function taskSheet(t, preZona) {
  const zonas = byOrder(S.data.zonas);
  if (!zonas.length) { toast('Primero crea alguna zona (Ajustes → Zonas)'); return; }
  openSheet(t ? 'Editar tarea' : 'Nueva tarea', (body, close) => {
    body.closest('.sheet').classList.add('task-sheet');
    const today = ymd(new Date());
    const name = h('input', { type: 'text', value: t ? t.name : '', placeholder: 'Ej. Fregar los platos', maxLength: 80, autocomplete: 'off', enterKeyHint: 'done' });
    const zona = h('select', {}, zonas.map((z) => h('option', { value: z.id }, `${z.emoji} ${z.name}`)));
    zona.value = (t && zoneOf(t.zona) ? t.zona : preZona) || zonas[0].id;

    // Las tareas antiguas (sin `inicio`) se muestran como se comportaban: lunes, día 1 y 1 de enero.
    const old = !!t && !t.inicio;
    const ref = parseYmd(t?.inicio || today);
    let freq = t ? t.freq : (preZona === 'proyectos' ? 'unica' : 'semanal');
    let cada = t?.cada || 1;
    if (freq === 'quincenal') { freq = 'semanal'; cada = 2; }
    let dias = [...(t?.dias || [old ? 0 : (ref.getDay() + 6) % 7])];
    const mensual = { modo: 'dia', dia: old ? 1 : ref.getDate(), semana: Math.min(5, Math.ceil(ref.getDate() / 7)), dow: (ref.getDay() + 6) % 7, ...(t?.mensual || {}) };
    let anual = t?.anual || (old ? `${ref.getFullYear()}-01-01` : ymd(ref));
    let inicio = t?.inicio || today;
    let modo = t?.modo || 'fijo';
    let perdidos = t?.perdidos !== false;
    const shared = (t?.asignada?.length || 0) !== 1;
    let who = shared ? '' : t.asignada[0];

    const block = (title, ...kids) => h('div', { class: 'tk-block' }, title && h('h3', {}, title), ...kids);
    const pick = (cls, on, onclick, ...kids) => h('button', { type: 'button', class: cls + (on ? ' on' : ''), 'aria-pressed': String(on), onclick }, ...kids);
    const dynamic = h('div', { class: 'tk-dynamic' });

    const freqRow = h('div', { class: 'tk-freqs', role: 'group', 'aria-label': 'Se repite' });
    const onceRow = h('div', {});
    const paintFreq = () => {
      freqRow.replaceChildren(...[['diaria', 'Diario'], ['semanal', 'Semanal'], ['mensual', 'Mensual'], ['anual', 'Anual']]
        .map(([v, l]) => pick('tk-opt', freq === v, () => setFreq(v), l)));
      onceRow.replaceChildren(pick('tk-opt once', freq === 'unica', () => setFreq('unica'), 'Una sola vez'));
    };
    const setFreq = (v) => { freq = v; cada = Math.min(cada, MAX_CADA[v] || 1); paintFreq(); paintDynamic(); };

    // Incrementador «Cada N …» con puntos.
    const stepLabel = h('b', { 'aria-live': 'polite' });
    const dots = h('div', { class: 'tk-dots', 'aria-hidden': 'true' });
    const minus = h('button', { type: 'button', class: 'tk-step', 'aria-label': 'Restar', onclick: () => setCada(cada - 1) }, '−');
    const plus = h('button', { type: 'button', class: 'tk-step', 'aria-label': 'Sumar', onclick: () => setCada(cada + 1) }, '+');
    const setCada = (n) => {
      const max = MAX_CADA[freq] || 1;
      cada = Math.max(1, Math.min(max, n));
      stepLabel.textContent = everyLabel(freq, cada);
      minus.disabled = cada === 1;
      plus.disabled = cada === max;
      const count = Math.min(max, 12);
      const first = Math.max(1, Math.min(cada - 6, max - count + 1));
      dots.replaceChildren(...Array.from({ length: count }, (_, i) => h('i', { class: first + i === cada ? 'now' : first + i < cada ? 'on' : '' })));
    };
    const stepper = block(null, h('div', { class: 'tag' }, 'Repetir cada'),
      h('div', { class: 'tk-stepper' }, minus, h('div', { class: 'tk-mid' }, stepLabel, dots), plus));

    const weekDays = (selected, onTap) => h('div', { class: 'tk-days' }, WEEKDAYS.map((w, i) => pick('tk-day', selected(i), () => onTap(i), w)));
    const annualCal = monthPicker(anual, (v) => { anual = v; annualCal.el.hidden = true; paintDynamic(); });
    let monthGridOpen = false;
    const paintDynamic = () => {
      const parts = [];
      const fixed = modo === 'fijo';
      if (freq === 'semanal' && fixed) {
        parts.push(block(null, h('div', { class: 'tag' }, 'En días'), weekDays((i) => dias.includes(i), (i) => {
          if (!dias.includes(i)) dias.push(i); else if (dias.length > 1) dias = dias.filter((d) => d !== i);
          paintDynamic();
        })));
      }
      if (freq === 'mensual' && fixed) {
        const tabs = h('div', { class: 'tk-two' }, [['dia', 'El día'], ['semana', 'Día de la semana']]
          .map(([v, l]) => pick('tk-opt', mensual.modo === v, () => { mensual.modo = v; paintDynamic(); }, l)));
        const detail = mensual.modo === 'dia'
          ? [h('button', { type: 'button', class: 'tk-big', 'aria-expanded': String(monthGridOpen), onclick: () => { monthGridOpen = !monthGridOpen; paintDynamic(); } }, `📅  Día ${mensual.dia} de cada mes  ›`),
            monthGridOpen && h('div', { class: 'mp-grid' }, Array.from({ length: 31 }, (_, i) => pick('mp-day', mensual.dia === i + 1, () => { mensual.dia = i + 1; monthGridOpen = false; paintDynamic(); }, i + 1)))]
          : [h('div', { class: 'tk-two wrap' }, ORDINALS.map(([v, l]) => pick('tk-opt', mensual.semana === v, () => { mensual.semana = v; paintDynamic(); }, l))),
            weekDays((i) => mensual.dow === i, (i) => { mensual.dow = i; paintDynamic(); })];
        parts.push(block(null, tabs, ...detail));
      }
      if (freq === 'anual' && fixed) {
        parts.push(block(null, h('button', { type: 'button', class: 'tk-big', onclick: () => annualCal.toggle() }, `📅  ${dayMonth(anual)}  ›`),
          annualCal.el, h('div', { class: 'tag' }, `Anual el ${dayMonth(anual)}`)));
      }
      if (freq !== 'unica') parts.push(stepper); // los días elegidos van encima de «Repetir cada»
      dynamic.replaceChildren(...parts);
      setCada(cada);
      repeatBox.hidden = freq === 'unica';
      lostRow.hidden = freq === 'unica' || modo === 'desde';
    };

    // A partir de
    const startRow = h('div', { class: 'tk-start' });
    const startCal = monthPicker(inicio, (v) => { inicio = v; startCal.el.hidden = true; paintStart(); });
    const paintStart = () => startRow.replaceChildren(
      pick('tk-opt', inicio === today, () => { inicio = today; startCal.el.hidden = true; paintStart(); }, 'Hoy'),
      pick('tk-opt', inicio !== today, () => startCal.toggle(), inicio === today ? '📅  Elegir fecha' : `📅  ${dayMonth(inicio)}`));

    // Quién la hace
    const people = members().length ? members() : [{ id: myId(), name: S.name }];
    const whoBox = h('div', { class: 'tk-list' });
    const card = (on, onclick, ico, title, desc) => pick('tk-card', on, onclick,
      h('span', { class: 'tk-ico', 'aria-hidden': 'true' }, ico),
      h('span', { class: 'tk-text' }, h('b', {}, title), desc && h('small', {}, desc)),
      h('span', { class: 'tk-check', 'aria-hidden': 'true' }, on ? '✓' : ''));
    const paintWho = () => whoBox.replaceChildren(
      card(!who, () => { who = ''; paintWho(); }, '👥', 'Compartida', 'Cualquiera puede completar esta tarea'),
      ...people.map((m) => card(who === m.id, () => { who = m.id; paintWho(); }, h('span', { class: 'tk-avatar' }, (m.name || '?')[0].toUpperCase()), m.name)));

    // Cómo se repite
    const modeBox = h('div', { class: 'tk-list' });
    const paintMode = () => modeBox.replaceChildren(
      card(modo === 'fijo', () => { modo = 'fijo'; paintMode(); paintDynamic(); }, '🗓️', 'Días fijos', 'Vuelve los mismos días, pase lo que pase'),
      card(modo === 'desde', () => { modo = 'desde'; paintMode(); paintDynamic(); }, '↺', 'Después de hacerla', 'La espera empieza de nuevo cada vez que alguien la hace'));
    const repeatBox = block('Cómo se repite', modeBox);
    const lostSwitch = toggle(perdidos, 'Mostrar días perdidos', (on) => { perdidos = on; });
    const lostRow = h('div', { class: 'tk-lost' },
      h('div', {}, h('b', {}, 'Mostrar días perdidos'), h('div', { class: 'tag' }, 'Un día sin hacer sigue pendiente, y te avisa, hasta que la hagas')), lostSwitch);

    let comments = [...(t?.comments || [])];
    const commentList = h('div', {});
    const paintComments = () => commentList.replaceChildren(...comments.map((c) => h('div', { class: 'comment' }, h('b', {}, whoNames([c.by]) || '—'), ' ', c.text)));
    paintComments();
    const commentIn = h('input', { type: 'text', placeholder: 'Escribe un comentario…', maxLength: 300 });
    const comment = () => {
      const text = commentIn.value.trim();
      if (!text) return;
      const c = { by: myId(), at: Date.now(), text };
      comments = [...(S.data.tareas.find((x) => x.id === t.id)?.comments || comments).filter((x) => x.at !== c.at), c];
      S.store.push('tareas', t.id, 'comments', c, { commentedAt: c.at });
      commentIn.value = ''; paintComments();
    };

    const read = () => ({
      name: name.value.trim(), zona: zona.value,
      asignada: who ? [who] : [],
      freq, cada: freq === 'unica' ? 1 : cada, dias: [...dias].sort(), mensual: { ...mensual }, anual, inicio,
      modo: freq === 'unica' ? 'fijo' : modo, perdidos,
    });
    const SCHEDULE = ['freq', 'cada', 'dias', 'mensual', 'anual', 'inicio', 'modo', 'perdidos'];
    let before;
    const save = () => {
      const full = read();
      if (!full.name) { bad(name); return; }
      let data = full;
      if (t) {
        data = changes(full, before);
        // Si cambia algo del horario se guarda entero, para que la tarea antigua pase al formato nuevo.
        if (SCHEDULE.some((k) => k in data)) SCHEDULE.forEach((k) => { data[k] = full[k]; });
      }
      if (data.asignada?.some((id) => !(t?.asignada || []).includes(id))) Object.assign(data, { assignedAt: Date.now(), assignedBy: myId() });
      if (t) { if (Object.keys(data).length) S.store.update('tareas', t.id, data); }
      else S.store.add('tareas', { ...data, silenciada: false, doneKey: null, doneDay: null, doneBy: null, doneAt: null });
      close();
    };
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });

    paintFreq(); paintStart(); paintWho(); paintMode(); paintDynamic();
    before = read();
    body.append(
      field('¿Qué hay que hacer?', name),
      field('Zona de la casa', zona),
      block('Se repite', freqRow, onceRow),
      dynamic,
      block('A partir de', startRow, startCal.el),
      block('Asignado a', whoBox),
      repeatBox,
      lostRow,
      t && h('div', { class: 'field' }, h('label', {}, 'Comentarios'), commentList,
        h('div', { class: 'row-inline' }, commentIn, h('button', { type: 'button', class: 'btn small ghost', style: 'width:auto', onclick: comment }, 'Enviar'))),
      t && h('button', { class: 'btn danger', onclick: () => { if (confirm('¿Borrar esta tarea?')) { S.store.del('tareas', t.id); close(); } } }, 'Borrar tarea'),
      h('div', { class: 'save-bar' }, h('button', { class: 'btn primary', onclick: save }, t ? '✓  Guardar horario' : '✓  Añadir horario')));
    if (!t) setTimeout(() => name.focus(), 60);
  }, undefined, { swipeDown: true });
}

/* Gestor genérico de zonas / secciones */
function manageSheet({ title, col, defEmoji, placeholder, countOf, countText, focusAdd }) {
  openSheet(title, (body) => {
    const listEl = h('div', { style: 'display:flex;flex-direction:column;gap:10px' });
    const emoji = h('input', { type: 'text', value: defEmoji, maxLength: 4, 'aria-label': 'Emoji' });
    const nameIn = h('input', { type: 'text', placeholder, maxLength: 30 });
    const add = () => {
      const n = nameIn.value.trim();
      if (!n) { nameIn.focus(); return; }
      const order = Math.max(0, ...S.data[col].map((z) => z.order || 0)) + 1;
      S.store.add(col, { name: n, emoji: emoji.value.trim() || defEmoji, order });
      nameIn.value = '';
      toast('Zona añadida');
    };
    nameIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
    const paint = () => {
      if (document.activeElement?.tagName === 'INPUT' && listEl.contains(document.activeElement)) return;
      listEl.replaceChildren(...byOrder(S.data[col]).map((z) => {
        const e = h('input', { type: 'text', value: z.emoji || '', maxLength: 4, 'aria-label': 'Emoji' });
        const n = h('input', { type: 'text', value: z.name || '', maxLength: 30, 'aria-label': 'Nombre' });
        const save = () => { if (n.value.trim()) S.store.update(col, z.id, { name: n.value.trim(), emoji: e.value.trim() || defEmoji }); };
        e.addEventListener('change', save);
        n.addEventListener('change', save);
        const count = countOf(z.id);
        return h('div', { class: 'zone-row' }, e, n,
          h('button', {
            class: 'icon-btn', 'aria-label': 'Borrar',
            onclick: () => { if (confirm(`¿Borrar «${z.name}»?` + (count ? ` ${countText(count)}` : ''))) S.store.del(col, z.id); },
          }, '🗑️'));
      }));
    };
    S.hooks[col] = paint;
    paint();
    body.append(listEl,
      h('div', { class: 'zone-row' }, emoji, nameIn, h('button', { class: 'icon-btn', 'aria-label': 'Añadir', onclick: add }, icon('plus'))),
      h('div', { class: 'tag' }, 'Cambia el nombre o el emoji directamente. Se actualiza en los dos móviles.'));
    if (focusAdd) setTimeout(() => nameIn.focus(), 80);
  }, () => { delete S.hooks[col]; });
}
const zonesSheet = (focusAdd) => manageSheet({
  title: 'Zonas de la casa', col: 'zonas', defEmoji: '🏠', placeholder: 'Nueva zona (Terraza, Garaje…)', focusAdd,
  countOf: (id) => S.data.tareas.filter((t) => t.zona === id).length,
  countText: (n) => `Sus ${n} tareas pasarán a «Sin zona».`,
});
const sectionsSheet = (focusAdd) => manageSheet({
  title: 'Zonas de la despensa', col: 'secciones', defEmoji: '📦', placeholder: 'Nueva zona (Trastero, Bodega…)', focusAdd,
  countOf: (id) => S.data.estante.filter((x) => x.seccion === id).length,
  countText: (n) => `Sus ${n} productos pasarán a «Sin zona».`,
});

/* ============================ COMPRAS ============================ */
function chromeCompras(box) {
  const U = S.ui;
  const list = U.shopList;
  box.append(seg([['comida', '🥕 Comida'], ['hogar', '🔧 Hogar y bricolaje']], list, (v) => { U.shopList = v; U.openUrg = null; refresh(); }));

  const bub = h('button', { type: 'button', class: 'bubble-btn', 'aria-label': 'Urgencia del nuevo artículo', title: 'Urgencia' }, bubble(U.newUrg, 'big'));
  bub.addEventListener('click', () => {
    U.newUrg = (U.newUrg + 3) % 4; // urgente → medio → poco → nada → urgente
    bub.replaceChildren(bubble(U.newUrg, 'big'));
    toast(URG.find((u) => u.v === U.newUrg).label);
  });
  const input = h('input', {
    type: 'text', autocomplete: 'off', enterKeyHint: 'done', maxLength: 80,
    placeholder: list === 'comida' ? 'Añadir comida… (leche, 2 melones)' : 'Añadir cosa del hogar… (tornillos, taladro)',
  });
  const form = h('form', { class: 'addbar', onsubmit: (e) => {
    e.preventDefault();
    const n = input.value.trim();
    if (!n) return;
    const dup = S.data.compras.find((c) => (c.lista || 'comida') === list && !c.done && norm(c.name) === norm(n));
    if (dup) { toast('Ya está en la lista'); input.value = ''; return; }
    S.store.add('compras', { name: n, lista: list, urg: U.newUrg, done: false, doneBy: null, doneAt: null, src: null });
    input.value = '';
    input.focus();
  } }, bub, input, h('button', { class: 'go', type: 'submit', 'aria-label': 'Añadir' }, icon('plus')));
  box.append(form);
}

const urgOf = (c) => (typeof c.urg === 'number' ? c.urg : 2);

function viewCompras(root) {
  const U = S.ui;
  const list = U.shopList;
  const items = S.data.compras.filter((c) => (c.lista || 'comida') === list);
  const pend = items.filter((c) => !c.done).sort((a, b) => (urgOf(b) - urgOf(a)) || ((a.createdAt || 0) - (b.createdAt || 0)));
  const bought = items.filter((c) => c.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));

  root.append(h('div', { class: 'legend' }, URG.map((u) => h('span', {}, bubble(u.v), u.short))));

  if (!items.length) {
    root.append(h('div', { class: 'empty' }, h('div', { class: 'big' }, list === 'comida' ? '🥑' : '🛠️'),
      h('b', {}, 'La lista está vacía'),
      list === 'comida' ? 'Añade lo que falta, o planifica el menú y los ingredientes aparecerán aquí solos.' : 'Tornillos, taladro, estanterías, cortinas de ducha…'));
    return;
  }
  if (pend.length) {
    root.append(h('section', { class: 'card' },
      h('div', { class: 'group-head' }, h('div', { class: 'group-title' }, 'Por comprar'), h('div', { class: 'group-count' }, pend.length)),
      pend.map(shopRow)));
  } else {
    root.append(h('div', { class: 'empty' }, h('div', { class: 'big' }, '🎉'), h('b', {}, '¡Todo comprado!')));
  }
  if (bought.length) {
    root.append(h('section', { class: 'card' },
      h('div', { class: 'group-head' },
        h('div', { class: 'group-title' }, `Comprado (${bought.length})`),
        h('button', { class: 'mini text', onclick: () => { if (confirm('¿Vaciar los artículos ya comprados?')) bought.forEach((c) => S.store.del('compras', c.id)); } }, 'Vaciar')),
      bought.map(shopRow)));
  }
}

function shopRow(c) {
  const open = S.ui.openUrg === c.id && !c.done;
  return h('div', { class: 'shop' + (c.done ? ' done' : '') },
    h('div', { class: 'row' },
      h('button', {
        class: 'check' + (c.done ? ' on' : ''), 'aria-label': `${c.done ? 'Desmarcar' : 'Marcar como comprado'}: ${c.name}`,
        onclick: () => S.store.update('compras', c.id, c.done
          ? { done: false, doneBy: null, doneAt: null }
          : { done: true, doneBy: S.name, doneAt: Date.now() }),
      }, icon('check', '')),
      h('div', { class: 'row-main', onclick: () => shopSheet(c) },
        h('div', { class: 'row-title' }, c.name),
        (!c.done || c.src || c.doneBy) && h('div', { class: 'row-meta' },
          !c.done && h('span', {}, URG.find((u) => u.v === urgOf(c)).label),
          c.src && h('span', {}, '🍽️ del menú'),
          c.done && c.doneBy && h('span', { class: 'by' }, `✓ ${c.doneBy}`))),
      !c.done && h('button', {
        class: 'bubble-btn', 'aria-label': `Urgencia de ${c.name}: ${URG.find((u) => u.v === urgOf(c)).label}. Cambiar`,
        onclick: () => { S.ui.openUrg = open ? null : c.id; renderView(); },
      }, bubble(urgOf(c)))),
    open && h('div', { class: 'urg-pick' }, URG.map((u) =>
      h('button', {
        class: 'urg-opt' + (urgOf(c) === u.v ? ' on' : ''),
        onclick: () => { S.ui.openUrg = null; S.store.update('compras', c.id, { urg: u.v }); renderView(); },
      }, bubble(u.v), u.label))));
}

function shopSheet(c) {
  openSheet('Editar artículo', (body, close) => {
    const name = h('input', { type: 'text', value: c.name, maxLength: 80 });
    let lista = c.lista || 'comida';
    let urg = urgOf(c);
    const lg = chipGroup([['comida', '🥕 Comida'], ['hogar', '🔧 Hogar']], lista, (v) => { lista = v; });
    const ug = chipGroup(URG.map((u) => [u.v, u.label, bubble(u.v)]), urg, (v) => { urg = v; });
    const read = () => ({ name: name.value.trim(), lista, urg });
    const before = read();
    body.append(
      field('Artículo', name), field('Lista', lg.el), field('Urgencia', ug.el),
      h('button', { class: 'btn primary', onclick: () => {
        const n = name.value.trim();
        if (!n) { bad(name); return; }
        const diff = changes(read(), before);
        if (Object.keys(diff).length) S.store.update('compras', c.id, { ...diff, ...(c.src && diff.name ? { orig: c.orig || c.name } : {}) });
        close();
      } }, 'Guardar'),
      h('button', { class: 'btn danger', onclick: () => { S.store.del('compras', c.id); close(); } }, 'Quitar de la lista'));
  });
}

/* ============================ MENÚ (por fechas) ============================ */
const mealsPerDay = () => {
  const n = S.data.ajustes.find((a) => a.id === 'main')?.comidasDia;
  return SLOTS_BY_N[n] ? n : 3;
};

function chromeMenu(box) {
  const U = S.ui;
  const sel = parseYmd(U.date);
  const mon = mondayOf(sel);
  const sun = addDays(mon, 6);
  const today = ymd(new Date());
  const move = (n) => { U.date = ymd(addDays(sel, n)); U.followToday = U.date === ymd(new Date()); U.openMeal = null; refresh(); };
  box.append(
    h('div', { class: 'week-nav' },
      h('button', { class: 'icon-btn', 'aria-label': 'Semana anterior', onclick: () => move(-7) }, '‹'),
      h('div', { class: 'label' }, `${fmtShort(mon)} – ${fmtShort(sun)}`,
        h('small', {}, mon.getFullYear() === sun.getFullYear() ? mon.getFullYear() : `${mon.getFullYear()}–${sun.getFullYear()}`)),
      U.date !== today
        ? h('button', { class: 'chip add', onclick: () => { U.date = today; U.followToday = true; U.openMeal = null; refresh(); } }, 'Hoy')
        : h('button', { class: 'icon-btn', 'aria-label': 'Semana siguiente', onclick: () => move(7) }, '›'),
      U.date !== today && h('button', { class: 'icon-btn', 'aria-label': 'Semana siguiente', onclick: () => move(7) }, '›')),
    h('div', { class: 'chips', style: 'justify-content:space-between' }, DAYS_SHORT.map((dn, i) => {
      const d = addDays(mon, i);
      const key = ymd(d);
      return h('button', {
        class: 'chip day' + (key === U.date ? ' on' : '') + (key === today ? ' today' : ''), 'aria-pressed': String(key === U.date),
        onclick: () => { U.date = key; U.followToday = key === today; U.openMeal = null; refresh(); },
      }, h('small', {}, dn), h('b', {}, d.getDate()));
    })));
}

function viewMenu(root) {
  const U = S.ui;
  const slots = SLOTS_BY_N[mealsPerDay()].map((id) => SLOTS[id]);
  const planned = slots.filter((s) => S.data.menu.find((m) => m.id === `${U.date}_${s.id}` && m.nombre)).length;
  const isToday = U.date === ymd(new Date());

  root.append(h('div', { class: 'group-head', style: 'padding:4px 2px' },
    h('div', { class: 'group-title' }, fmtLong(parseYmd(U.date)), isToday && h('span', { class: 'pill f-mensual' }, 'Hoy')),
    h('div', { class: 'group-count' }, `${planned}/${slots.length}`)));
  slots.forEach((s) => root.append(mealCard(U.date, s)));

  root.append(h('div', { class: 'tag', style: 'text-align:center;padding:2px 12px' },
    'Al guardar una comida, sus ingredientes se añaden solos a la lista de la compra (Comida).'));
  root.append(h('div', { class: 'field' }, h('label', {}, 'Comidas al día'),
    seg([[2, '2'], [3, '3'], [5, '5']], mealsPerDay(), (n) => {
      S.store.set('ajustes', 'main', { comidasDia: n });
      const a = S.data.ajustes.find((x) => x.id === 'main');
      if (a) a.comidasDia = n; else S.data.ajustes.push({ id: 'main', comidasDia: n });
      refresh();
    })));

  const mon = mondayOf(parseYmd(U.date));
  const weekKeys = Array.from({ length: 7 }, (_, i) => ymd(addDays(mon, i)));
  const weekMeals = S.data.menu.filter((m) => weekKeys.includes(String(m.id).slice(0, 10)));
  if (weekMeals.length) {
    root.append(h('button', {
      class: 'link-btn',
      onclick: () => {
        if (!confirm('¿Vaciar el menú de esta semana? También se quitarán de la compra los ingredientes pendientes que vinieron de él.')) return;
        removeMealItems(...weekMeals.map((m) => m.id));
        weekMeals.forEach((m) => S.store.del('menu', m.id));
      },
    }, 'Vaciar el menú de esta semana'));
  }
}

function mealCard(date, slot) {
  const key = `${date}_${slot.id}`;
  const m = S.data.menu.find((x) => x.id === key);
  const has = m && m.nombre;
  const open = S.ui.openMeal === key;
  if (!has) {
    return h('section', { class: 'card meal' },
      h('div', { class: 'meal-head', onclick: () => mealSheet(date, slot, m) },
        h('div', { class: 'meal-emoji' }, slot.emoji),
        h('div', { style: 'flex:1' }, h('div', { class: 'meal-slot' }, slot.label), h('div', { class: 'meal-add' }, '＋ Añadir comida'))));
  }
  const ing = m.ingredientes || [];
  const steps = m.pasos || [];
  return h('section', { class: 'card meal' },
    h('div', { class: 'meal-head', 'aria-expanded': String(open), onclick: () => { S.ui.openMeal = open ? null : key; renderView(); } },
      h('div', { class: 'meal-emoji' }, slot.emoji),
      h('div', { style: 'flex:1;min-width:0' },
        h('div', { class: 'meal-slot' }, slot.label),
        h('div', { class: 'meal-name' }, m.nombre),
        h('div', { class: 'tag' }, `${m.recetaId ? '📖 Receta · ' : ''}${ing.length} ingrediente(s) · ${steps.length} paso(s)`)),
      h('span', { class: 'tag' }, open ? '▲' : '▼')),
    open && h('div', { class: 'meal-body' },
      ing.length ? [h('h4', {}, 'Ingredientes'), h('ul', {}, ing.map((i) => h('li', {}, i)))] : null,
      steps.length ? [h('h4', {}, 'Pasos'), h('ol', {}, steps.map((p) => h('li', {}, p)))] : null,
      h('div', { class: 'meal-actions' },
        h('button', { class: 'btn ghost', onclick: () => mealSheet(date, slot, m) }, 'Editar'),
        h('button', { class: 'btn danger', onclick: () => {
          if (!confirm('¿Quitar esta comida? Sus ingredientes pendientes saldrán de la compra.')) return;
          removeMealItems(key);
          S.store.del('menu', key);
          S.ui.openMeal = null;
        } }, 'Quitar'))));
}

function mealSheet(date, slot, m) {
  openSheet(`${slot.emoji} ${slot.label} · ${fmtLong(parseYmd(date))}`, (body, close) => {
    let recetaId = m?.recetaId || null;
    const name = h('input', { type: 'text', value: m?.nombre || '', placeholder: 'Ej. Pasta con tomate', maxLength: 80, autocomplete: 'off' });
    const ing = h('textarea', { rows: 6, placeholder: 'Un ingrediente por línea\n200 g de pasta\n4 tomates\nalbahaca' });
    ing.value = (m?.ingredientes || []).join('\n');
    const steps = h('textarea', { rows: 6, placeholder: 'Un paso por línea\nHervir la pasta 10 min\nSofreír el tomate…' });
    steps.value = (m?.pasos || []).join('\n');
    const recInfo = h('div', { class: 'tag' }, recetaId ? '📖 Viene de una receta guardada' : '');
    const saveRec = chipGroup([['no', 'No'], ['si', 'Sí, guardarla']], 'no');
    const saveRecBox = field('¿Guardar también en Recetas?', saveRec.el);
    saveRecBox.hidden = !!recetaId;
    body.append(
      h('button', { class: 'btn ghost', onclick: () => recetaPicker(slot, (r) => {
        name.value = r.nombre || '';
        ing.value = (r.ingredientes || []).join('\n');
        steps.value = (r.pasos || []).join('\n');
        recetaId = r.id;
        recInfo.textContent = `📖 Receta: ${r.nombre}`;
        saveRecBox.hidden = true;
      }) }, '📖 Elegir de mis recetas'),
      recInfo,
      field('Nombre de la comida', name),
      field('Ingredientes', ing, 'Se añaden automáticamente a la lista de la compra de comida.'),
      field('Pasos a seguir', steps),
      saveRecBox,
      h('button', { class: 'btn primary', onclick: () => {
        const n = name.value.trim();
        if (!n) { bad(name); return; }
        const key = `${date}_${slot.id}`;
        const ingredientes = lines(ing.value);
        const pasos = lines(steps.value);
        let rid = recetaId;
        if (!rid && saveRec.get() === 'si') {
          rid = S.store.add('recetas', { nombre: n, tipo: tipoOfSlot(slot.id), ingredientes, pasos, notas: '', link: '', foto: null });
        }
        S.store.set('menu', key, { fecha: date, slot: slot.id, nombre: n, ingredientes, pasos, recetaId: rid || null });
        const added = syncIngredients(key, ingredientes);
        S.ui.openMeal = key;
        close();
        if (added) toast(`🛒 ${added} ingrediente(s) añadidos a la compra`);
      } }, 'Guardar y añadir a la compra'));
    if (!m) setTimeout(() => name.focus(), 60);
  });
}

/* ============================ RECETAS ============================ */
function chromeRecetas(box) {
  box.append(searchBox(S.ui.recSearch, '🔎 Buscar receta o ingrediente…', (v) => { S.ui.recSearch = v; renderView(); }));
}

function recetasFiltradas() {
  const q = norm(S.ui.recSearch);
  return [...S.data.recetas]
    .filter((r) => !q || norm(r.nombre).includes(q) || (r.ingredientes || []).some((i) => norm(i).includes(q)))
    .sort((a, b) => String(a.nombre).localeCompare(String(b.nombre)));
}

function viewRecetas(root) {
  const all = S.data.recetas;
  const list = recetasFiltradas();
  root.append(h('section', { class: 'hero blue' },
    h('div', { class: 'hero-row' },
      h('div', {}, h('div', { class: 'hero-kicker' }, 'Tu recetario'), h('div', { class: 'hero-big' }, `${all.length} receta${all.length === 1 ? '' : 's'}`)),
      h('div', { class: 'hero-pct' }, '📖'))));
  if (!all.length) {
    root.append(h('div', { class: 'empty' }, h('div', { class: 'big' }, '👩‍🍳'), h('b', {}, 'Aún no hay recetas'),
      'Pulsa + para guardar la primera. Luego podrás elegirla al montar el menú, sin volver a escribirla.'));
    return;
  }
  if (!list.length) { root.append(h('div', { class: 'empty' }, h('b', {}, 'Sin resultados'))); return; }
  list.forEach((r) => root.append(recetaCard(r, () => recetaDetail(r))));
}

function recetaCard(r, onClick) {
  const tipo = TIPOS.find(([v]) => v === (r.tipo || ''))?.[1];
  return h('section', { class: 'card receta', onclick: onClick },
    r.foto ? h('img', { class: 'thumb', src: r.foto, alt: '' }) : h('div', { class: 'thumb' }, '🍲'),
    h('div', { style: 'flex:1;min-width:0' },
      h('div', { class: 'row-title' }, r.nombre),
      h('div', { class: 'row-meta' },
        r.tipo && h('span', { class: 'pill f-mensual' }, tipo),
        h('span', {}, `${(r.ingredientes || []).length} ingredientes`))));
}

function recetaDetail(r) {
  openSheet(r.nombre, (body, close) => {
    const ing = r.ingredientes || [];
    const steps = r.pasos || [];
    body.append(
      r.foto && h('img', { class: 'photo', src: r.foto, alt: '' }),
      h('div', { class: 'detail-block' },
        ing.length ? [h('h4', {}, 'Ingredientes'), h('ul', {}, ing.map((i) => h('li', {}, i)))] : null,
        steps.length ? [h('h4', {}, 'Pasos'), h('ol', {}, steps.map((p) => h('li', {}, p)))] : null,
        r.notas ? [h('h4', {}, 'Notas'), h('div', {}, r.notas)] : null,
        isUrl(r.link) ? [h('h4', {}, 'Receta original'), h('a', { href: r.link, target: '_blank', rel: 'noopener noreferrer' }, r.link)] : null),
      h('button', { class: 'btn primary', onclick: () => {
        const n = syncIngredients(`receta_${r.id}`, ing);
        toast(n ? `🛒 ${n} ingrediente(s) añadidos a la compra` : 'Ya estaba todo en la lista');
      } }, '🛒 Añadir ingredientes a la compra'),
      h('div', { class: 'meal-actions' },
        h('button', { class: 'btn ghost', onclick: () => { close(); recetaForm(r); } }, 'Editar'),
        h('button', { class: 'btn danger', onclick: () => { if (confirm('¿Borrar esta receta? Los menús que ya la usan no cambian.')) { S.store.del('recetas', r.id); close(); } } }, 'Borrar')));
  });
}

async function compressImage(file, max = 640) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * scale));
  c.height = Math.max(1, Math.round(bmp.height * scale));
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  let out = c.toDataURL('image/jpeg', 0.68);
  if (out.length > 300000) out = c.toDataURL('image/jpeg', 0.5);
  return out;
}

function recetaForm(r) {
  openSheet(r ? 'Editar receta' : 'Nueva receta', (body, close) => {
    let foto = r?.foto || null;
    let tipo = r?.tipo || '';
    const name = h('input', { type: 'text', value: r?.nombre || '', placeholder: 'Ej. Lentejas de la abuela', maxLength: 80, autocomplete: 'off' });
    const ing = h('textarea', { rows: 7, placeholder: 'Un ingrediente por línea\n250 g de lentejas\n1 cebolla\n2 zanahorias' });
    ing.value = (r?.ingredientes || []).join('\n');
    const steps = h('textarea', { rows: 7, placeholder: 'Un paso por línea\nSofreír la cebolla\nAñadir las lentejas y el agua' });
    steps.value = (r?.pasos || []).join('\n');
    const notas = h('input', { type: 'text', value: r?.notas || '', placeholder: 'Opcional: trucos, raciones…', maxLength: 200 });
    const link = h('input', { type: 'url', value: r?.link || '', placeholder: 'https://… (opcional)', maxLength: 300 });
    const tg = chipGroup(TIPOS, tipo, (v) => { tipo = v; });
    const preview = h('img', { class: 'photo', alt: '', hidden: !foto, src: foto || '' });
    const file = h('input', { type: 'file', accept: 'image/*' });
    file.addEventListener('change', async () => {
      if (!file.files[0]) return;
      const saveBtn = body.querySelector('.btn.primary');
      saveBtn.disabled = true;
      try { foto = await compressImage(file.files[0]); preview.src = foto; preview.hidden = false; }
      catch { toast('No se pudo leer la imagen'); }
      saveBtn.disabled = false;
    });
    const read = () => ({ nombre: name.value.trim(), tipo, ingredientes: lines(ing.value), pasos: lines(steps.value), notas: notas.value.trim(), link: link.value.trim(), foto });
    const before = read();
    body.append(
      field('Nombre', name), field('Tipo', tg.el),
      field('Ingredientes', ing, 'Un ingrediente por línea.'),
      field('Pasos', steps, 'Un paso por línea.'),
      field('Notas', notas), field('Enlace', link),
      field('Foto', file, 'Opcional. Se reduce automáticamente para que ocupe poco.'), preview,
      h('button', { class: 'btn primary', onclick: () => {
        const n = name.value.trim();
        if (!n) { bad(name); return; }
        const data = read();
        if (r) { const diff = changes(data, before); if (Object.keys(diff).length) S.store.update('recetas', r.id, diff); } else S.store.add('recetas', data);
        close();
        toast('Receta guardada');
      } }, 'Guardar receta'),
      r && h('button', { class: 'btn danger', onclick: () => { if (confirm('¿Borrar esta receta?')) { S.store.del('recetas', r.id); close(); } } }, 'Borrar'));
    if (!r) setTimeout(() => name.focus(), 60);
  });
}

function recetaPicker(slot, onPick) {
  openSheet('Elegir receta', (body, close) => {
    const listEl = h('div', { class: 'card' });
    let q = '';
    const paint = () => {
      const tipo = tipoOfSlot(slot.id);
      const items = [...S.data.recetas]
        .filter((r) => !q || norm(r.nombre).includes(q))
        .sort((a, b) => ((b.tipo === tipo) - (a.tipo === tipo)) || String(a.nombre).localeCompare(String(b.nombre)));
      listEl.replaceChildren(...(items.length ? items.map((r) => h('div', { class: 'row', style: 'cursor:pointer', onclick: () => { onPick(r); close(); } },
        r.foto ? h('img', { class: 'thumb', style: 'width:44px;height:44px;font-size:20px', src: r.foto, alt: '' }) : h('div', { class: 'thumb', style: 'width:44px;height:44px;font-size:20px' }, '🍲'),
        h('div', { class: 'row-main' }, h('div', { class: 'row-title' }, r.nombre),
          h('div', { class: 'row-meta' }, `${(r.ingredientes || []).length} ingredientes`, r.tipo === tipo && h('span', { class: 'pill f-mensual' }, 'Sugerida'))))) :
        [h('div', { class: 'empty', style: 'padding:20px' }, S.data.recetas.length ? 'Sin resultados' : 'Aún no tienes recetas. Créalas en la pestaña Recetas.')]));
    };
    body.append(searchBox('', '🔎 Buscar…', (v) => { q = norm(v); paint(); }), listEl);
    paint();
  });
}

/* ============================ DESPENSA ============================ */
const CATEGORIAS = [['sobras', '🍲'], ['fruta', '🍎'], ['verdura', '🥦'], ['lácteos', '🥛'], ['carne', '🥩'], ['pescado', '🐟'], ['panadería', '🥖'],
  ['congelados', '🧊'], ['conservas', '🥫'], ['pasta', '🍝'], ['snacks', '🍪'], ['bebida', '🥤'], ['especias', '🌶️'], ['mascotas', '🐾'], ['otros', '📦']];
const catLabel = (c) => { const x = CATEGORIAS.find(([id]) => id === c); return x ? `${x[1]} ${cap(c)}` : 'Categoría'; };
const DRAFT = 'hogar_despensa_borrador';
const getDraft = () => { try { const d = JSON.parse(LS.get(DRAFT)); return Array.isArray(d) ? d.filter((p) => p && typeof p === 'object') : []; } catch { return []; } };
const setDraft = (d) => (d.length ? LS.set(DRAFT, JSON.stringify(d)) : LS.del(DRAFT));
const unitStep = (u) => (u === 'g' || u === 'ml' ? 100 : 1);
const round3 = (n) => Math.round(n * 1000) / 1000;
const qtyText = (p) => `${String(p.cantidad ?? 1).replace('.', ',')} ${p.unidad || 'uds'}`;

function newProduct(p = {}) {
  const secs = byOrder(S.data.secciones);
  const has = (id) => secs.some((s) => s.id === id);
  return {
    nombre: '', categoria: '', caduca: '', precio: null, cantidad: 1, unidad: 'uds', codigo: '', ...p,
    seccion: [p.seccion, S.ui.lastSec, 'estante', secs[0]?.id].find((x) => x && has(x)) || '',
  };
}

function dSheet(title, build, onClose) {
  return openSheet(title, (body, close) => { body.closest('.sheet').classList.add('desp-sheet'); build(body, close); }, () => { if (onClose) onClose(); scheduleRender(); }, { swipeDown: true }); // el aviso «Seguir revisando» depende del borrador
}

function optionSheet(title, options, value, onPick) {
  dSheet(title, (body, close) => body.append(h('div', { class: 'chips wrap opt-list' }, options.map(([v, label]) =>
    h('button', { type: 'button', class: 'chip' + (v === value ? ' on' : ''), 'aria-pressed': String(v === value), onclick: () => { close(); onPick(v); } }, label)))));
}

function dateSheet(value, onPick) {
  dSheet('Usar antes del', (body, close) => {
    const now = new Date();
    const pick = (v) => { close(); onPick(v); };
    const mp = monthPicker(value || ymd(now), pick);
    body.append(
      h('div', { class: 'chips wrap' }, [['Hoy', now], ['Mañana', addDays(now, 1)], ['En 3 días', addDays(now, 3)], ['En una semana', addDays(now, 7)], ['En un mes', addMonths(now, 1)]]
        .map(([label, d]) => h('button', { type: 'button', class: 'chip' + (ymd(d) === value ? ' on' : ''), onclick: () => pick(ymd(d)) }, label))),
      h('button', { type: 'button', class: 'pick-row', onclick: () => mp.toggle() }, icon('calendario'), h('span', {}, 'Elegir una fecha')),
      mp.el,
      h('button', { type: 'button', class: 'pick-row', onclick: () => pick('') }, icon('ban'), h('span', {}, 'Sin fecha')));
  });
}

function priceSheet(p, onPick) {
  dSheet(`Precio por ${p.nombre || 'producto'}`, (body, close) => {
    const input = h('input', { type: 'text', inputMode: 'decimal', placeholder: '0,00', value: p.precio == null ? '' : String(p.precio).replace('.', ','), maxLength: 10, autocomplete: 'off' });
    const save = () => {
      const raw = input.value.trim();
      const n = parseNum(raw);
      if (raw && !(n >= 0)) { bad(input); return; }
      close(); onPick(raw ? Math.round(n * 100) / 100 : null);
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
    body.append(input, h('button', { class: 'btn primary', onclick: save }, 'Guardar'));
    setTimeout(() => input.focus(), 60);
  });
}

async function readLabelDate(file) {
  const { default: T } = await import(TESSERACT);
  const worker = await T.createWorker('eng');
  try {
    const { data } = await worker.recognize(await compressImage(file, 1600));
    return parseFecha(data.text);
  } finally { await worker.terminate(); }
}

/* Tarjeta de un producto: la usan «Revisar y guardar» y la edición. Modifica `p` en el sitio. */
function productCard(p, onChange, onRemove) {
  const card = h('div', { class: 'prod-card' });
  const name = h('input', { type: 'text', value: p.nombre, placeholder: 'Nombre del producto', maxLength: 80, autocomplete: 'off' });
  name.addEventListener('input', () => { p.nombre = name.value; onChange(); });
  const set = (k, v) => { p[k] = v; onChange(); paint(); };
  const paint = () => {
    const sec = S.data.secciones.find((s) => s.id === p.seccion);
    const chip = (label, filled, fn, aria) => h('button', { type: 'button', class: 'chip' + (filled ? ' filled' : ''), 'aria-label': aria, onclick: fn }, label);
    const photo = h('input', { type: 'file', accept: 'image/*', hidden: true });
    photo.setAttribute('capture', 'environment');
    const scanBtn = h('button', { type: 'button', class: 'btn ghost small', onclick: () => photo.click() }, icon('camera'), h('span', {}, 'Leer fecha de la etiqueta'));
    photo.addEventListener('change', async () => {
      if (!photo.files[0]) return;
      scanBtn.disabled = true; scanBtn.lastChild.textContent = 'Leyendo…';
      try {
        const f = await readLabelDate(photo.files[0]);
        if (f) { set('caduca', f); toast(`Fecha leída: ${fmtLong(parseYmd(f))}. Compruébala.`); return; }
        toast('No encuentro una fecha. Acerca más la etiqueta o ponla a mano.');
      } catch { toast('No se pudo leer la foto (hace falta conexión la primera vez)'); }
      paint();
    });
    const qty = h('input', { type: 'number', class: 'qty', min: 0, step: 'any', inputMode: 'decimal', value: p.cantidad, 'aria-label': 'Cantidad' });
    qty.addEventListener('change', () => { const n = Number(qty.value); set('cantidad', n > 0 ? round3(n) : 1); });
    const move = (dir) => set('cantidad', Math.max(round3(p.cantidad + dir * unitStep(p.unidad)), Math.min(p.cantidad, 1)));
    card.replaceChildren();
    card.append(
      h('div', { class: 'prod-head' }, h('span', { class: 'jar mini-jar', 'aria-hidden': 'true' }), name,
        onRemove && h('button', { type: 'button', class: 'icon-btn', 'aria-label': `Descartar ${p.nombre}`, onclick: onRemove }, '✕')),
      p.codigo && h('div', { class: 'tag' }, `Código ${p.codigo}`),
      h('div', { class: 'chips wrap' },
        chip(catLabel(p.categoria), p.categoria, () => optionSheet('Categoría', CATEGORIAS.map(([c]) => [c, catLabel(c)]), p.categoria, (v) => set('categoria', v)), 'Categoría'),
        chip(sec ? `${sec.emoji} ${sec.name}` : 'Zona', sec, () => optionSheet('Guardar en', byOrder(S.data.secciones).map((s) => [s.id, `${s.emoji} ${s.name}`]), p.seccion, (v) => set('seccion', v)), 'Dónde se guarda'),
        chip(p.caduca ? `📅 ${dayMonth(p.caduca)}` : 'Añadir fecha', p.caduca, () => dateSheet(p.caduca, (v) => set('caduca', v)), 'Fecha de caducidad'),
        chip(p.precio != null ? eur(p.precio) : 'Precio', p.precio != null, () => priceSheet(p, (v) => set('precio', v)), 'Precio')),
      photo, scanBtn,
      h('div', { class: 'prod-qty' },
        h('div', { class: 'stepper' },
          h('button', { type: 'button', 'aria-label': 'Menos', onclick: () => move(-1) }, '−'), qty,
          h('button', { type: 'button', 'aria-label': 'Más', onclick: () => move(1) }, '+')),
        h('button', { type: 'button', class: 'chip unit', 'aria-label': `Unidad de medida: ${p.unidad}`, onclick: () => optionSheet('Se cuenta en', UNIDADES.map((u) => [u, u]), p.unidad, (v) => set('unidad', v)) }, p.unidad)));
  };
  paint();
  return { el: card, name };
}

const productData = (p) => ({
  nombre: String(p.nombre || '').trim(), categoria: p.categoria || null, seccion: p.seccion, caduca: p.caduca || null,
  precio: p.precio ?? null, cantidad: p.cantidad, unidad: p.unidad || 'uds', codigo: String(p.codigo || '').replace(/[^A-Za-z0-9_-]/g, '') || null,
});
const rememberProduct = (d) => { if (d.codigo) S.store.set('productos', d.codigo, { nombre: d.nombre, categoria: d.categoria }); };

function storeProduct(p) {
  const data = productData(p);
  const dup = data.codigo && S.data.estante.find((x) => x.codigo === data.codigo && x.seccion === data.seccion && (x.unidad || 'uds') === data.unidad);
  if (dup) {
    S.store.update('estante', dup.id, { nombre: data.nombre, categoria: data.categoria ?? dup.categoria ?? null, precio: data.precio ?? dup.precio ?? null, caduca: [data.caduca, dup.caduca].filter(Boolean).sort()[0] || null });
    S.store.inc('estante', dup.id, 'cantidad', data.cantidad);
  } else S.store.add('estante', { ...data, addedAt: Date.now() });
  rememberProduct(data);
  if (p.compra) S.store.update('compras', p.compra, { guardado: p.doneAt });
}

function needZone() {
  if (S.data.secciones.length) return false;
  toast('Primero crea una zona de la despensa'); sectionsSheet(true);
  return true;
}

function addSheet(preset = {}) {
  if (needZone()) return;
  dSheet('Añadir a Despensa', (body, close) => {
    const row = (ic, label, fn) => h('button', { type: 'button', class: 'pick-row', onclick: () => { close(); fn(); } }, icon(ic), h('span', {}, label));
    const pending = getDraft().length;
    body.append(
      pending > 0 && row('despensa', `Seguir revisando (${pending})`, reviewSheet),
      row('teclado', 'Escribirlo', () => writeSheet(preset)),
      row('barras', 'Escanear códigos', () => scanSheet(preset)),
      row('compras', 'Guardar la compra', () => fromShopping(preset)),
      h('div', { class: 'tag', style: 'text-align:center' }, 'Lo revisas todo antes de que vaya a la despensa.'));
  });
}

function fromShopping(preset) {
  const done = S.data.compras.filter((c) => c.done && (c.lista || 'comida') === 'comida' && c.guardado !== (c.doneAt || 0));
  const draft = getDraft();
  const fresh = done.filter((c) => !draft.some((p) => p.compra === c.id));
  setDraft(draft.concat(fresh.map((c) => newProduct({ ...parseProducto(c.name), seccion: preset.seccion, compra: c.id, doneAt: c.doneAt || 0 }))));
  if (getDraft().length) reviewSheet();
  else toast('No hay nada marcado como comprado en la lista de Comida');
}

function writeSheet(preset = {}) {
  dSheet('Escribirlo', (body, close) => {
    let cat = preset.categoria || '';
    const input = h('input', { type: 'text', placeholder: 'p. ej. 2 leche, 500g carne picada', maxLength: 80, autocomplete: 'off', enterKeyHint: 'enter' });
    const list = h('div', { class: 'chips wrap' });
    const review = h('button', { type: 'button', class: 'btn primary', onclick: () => { add(input.value); close(); reviewSheet(); } });
    const paint = () => {
      const draft = getDraft();
      list.replaceChildren(...draft.map((p, i) => h('button', { type: 'button', class: 'chip filled', 'aria-label': `Quitar ${p.nombre}`,
        onclick: () => { const d = getDraft(); d.splice(i, 1); setDraft(d); paint(); } }, `${p.nombre || 'Sin nombre'} · ${qtyText(p)} ✕`)));
      review.disabled = !draft.length && !input.value.trim();
      review.textContent = review.disabled ? 'Nada todavía' : `Revisar (${draft.length + (input.value.trim() ? 1 : 0)})`;
    };
    const add = (text) => {
      const items = lines(text).map((l) => newProduct({ ...parseProducto(l), categoria: cat, seccion: preset.seccion }));
      if (!items.length) return;
      setDraft(getDraft().concat(items));
      input.value = '';
      paint();
    };
    const cats = h('div', { class: 'chips', 'data-noswipe': '' }, CATEGORIAS.map(([c]) => h('button', { type: 'button', class: 'chip' + (c === cat ? ' on' : ''), 'aria-pressed': String(c === cat),
      onclick: (e) => {
        cat = cat === c ? '' : c;
        cats.querySelectorAll('.chip').forEach((b) => { const on = b === e.currentTarget && !!cat; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
      } }, catLabel(c))));
    input.addEventListener('input', paint);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(input.value); } });
    input.addEventListener('paste', (e) => {
      const text = e.clipboardData?.getData('text') || '';
      if (/\n/.test(text.trim())) { e.preventDefault(); add(text); }
    });
    body.append(input, cats, list,
      h('button', { type: 'button', class: 'btn ghost', onclick: () => { add(input.value); input.focus(); } }, 'Añadir otro'),
      review,
      h('div', { class: 'tag', style: 'text-align:center' }, 'Elige la categoría y pulsa Intro después de cada producto. Puedes pegar una lista entera.'));
    paint();
    setTimeout(() => input.focus(), 60);
  });
}

function reviewSheet() {
  const draft = getDraft();
  if (!draft.length) return;
  dSheet('Revisar y guardar', (body, close) => {
    const keep = () => setDraft(draft);
    let cards = [];
    const paint = () => {
      if (!draft.length) { close(); return; }
      cards = draft.map((p, i) => productCard(p, keep, () => { draft.splice(i, 1); keep(); paint(); }));
      body.replaceChildren();
      body.append(
        h('div', { class: 'resume' }, h('span', {}, 'Sigues donde lo dejaste.'),
          h('button', { type: 'button', class: 'mini text', onclick: () => { if (confirm('¿Descartar todo lo que estás revisando?')) { setDraft([]); close(); } } }, 'Descartar')),
        cards.map((c) => c.el),
        h('div', { class: 'save-bar two-btns' },
          h('button', { type: 'button', class: 'btn ghost', onclick: () => { close(); addSheet(); } }, 'Añadir más'),
          h('button', { type: 'button', class: 'btn primary', onclick: save }, `✓ Guardar ${draft.length}`)));
    };
    const save = () => {
      const missing = draft.findIndex((p) => !String(p.nombre).trim());
      if (missing >= 0) { bad(cards[missing].name); return; }
      draft.forEach(storeProduct);
      S.ui.lastSec = draft[draft.length - 1].seccion;
      toast(`${draft.length} ${plural(draft.length, 'producto guardado', 'productos guardados')}`);
      setDraft([]);
      close();
    };
    paint();
  });
}

function itemSheet(it) {
  dSheet('Editar producto', (body, close) => {
    const p = { ...it, nombre: it.nombre || '', categoria: it.categoria || '', caduca: it.caduca || '', precio: it.precio ?? null, cantidad: it.cantidad ?? 1, unidad: it.unidad || 'uds', codigo: it.codigo || '' };
    const before = productData(p);
    const card = productCard(p, () => {});
    body.append(card.el,
      h('button', { class: 'btn primary', onclick: () => {
        const data = productData(p);
        if (!data.nombre) { bad(card.name); return; }
        const diff = changes(data, before);
        if (Object.keys(diff).length) { S.store.update('estante', it.id, diff); rememberProduct(data); }
        close();
      } }, 'Guardar'),
      h('button', { class: 'btn ghost', onclick: () => addToList(it.nombre, 'comida') }, '🛒 Añadir a la compra'),
      h('button', { class: 'btn danger', onclick: () => { if (confirm('¿Quitar este producto de la despensa?')) { S.store.del('estante', it.id); close(); } } }, 'Quitar de la despensa'));
  });
}

function chromeEstante(box) {
  const U = S.ui;
  box.append(seg([['estante', 'Estante'], ['informe', 'Informe']], U.estTab || 'estante', (v) => { U.estTab = v; refresh(); }),
    U.estSearchOn && searchBox(U.estSearch, '🔎 Buscar producto…', (v) => { U.estSearch = v; renderView(); }));
}

function toggleSearch() {
  const U = S.ui;
  U.estSearchOn = !U.estSearchOn;
  U.estSearch = '';
  U.estTab = 'estante';
  refresh();
  if (U.estSearchOn) $('#subbar input[type=search]')?.focus();
}

const jars = (colors) => h('div', { class: 'shelf', 'aria-hidden': 'true' }, colors.map((c) => h('span', { class: 'jar' + (c ? '' : ' empty-jar'), style: c ? `--j:${c}` : null })));

function viewReport(root) {
  const all = S.data.estante;
  const card = (title, rows) => h('section', { class: 'card group' }, h('div', { class: 'group-head' }, h('div', { class: 'group-title' }, title)),
    rows.length ? rows : h('div', { class: 'tag', style: 'padding:6px 14px 14px' }, 'Nada que mostrar.'));
  const line = (a, b) => h('div', { class: 'row' }, h('div', { class: 'row-main' }, a), h('div', {}, b));
  const soon = all.filter((x) => x.caduca && daysLeft(x.caduca) <= 3).sort((a, b) => a.caduca.localeCompare(b.caduca));
  root.append(
    card('Resumen', [line('Productos', all.length), line('Caducados o a punto', soon.length), line('Valor apuntado', eur(sum(all.map((x) => x.precio || 0))))]),
    card('Usar primero', soon.map((x) => line(x.nombre, expiryBadge(x.caduca)))),
    card('Por categoría', CATEGORIAS.map(([c]) => [c, all.filter((x) => (x.categoria || 'otros') === c).length]).filter(([, n]) => n).map(([c, n]) => line(catLabel(c), n))));
}

function viewEstante(root) {
  const U = S.ui;
  if (U.estTab === 'informe') { viewReport(root); return; }
  const secs = byOrder(S.data.secciones);
  if (U.estSec !== 'todas' && !secs.some((s) => s.id === U.estSec)) U.estSec = 'todas';
  const cat = U.estCat || '';
  const q = norm(U.estSearch);
  const all = S.data.estante;
  const soon = all.filter((x) => x.caduca && daysLeft(x.caduca) <= 3);
  const pending = getDraft().length;
  const preset = U.estSec === 'todas' ? {} : { seccion: U.estSec };

  root.append(h('section', { class: 'pantry-hero' },
    h('div', { class: 'hero-kicker' }, new Date().toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '').toUpperCase()),
    jars(['#5f8f5a', '#c9a36a', '#4f7fb0', '#7fa352', '#d98a3d']),
    h('h2', {}, all.length ? `${all.length} ${plural(all.length, 'producto', 'productos')} en casa` : 'Tu estante está vacío'),
    h('p', {}, !all.length ? 'Añade lo que tienes en la nevera, el congelador y el armario. Despensa te muestra qué usar primero.'
      : soon.length ? `⚠️ ${soon.length} ${plural(soon.length, 'caduca', 'caducan')} pronto o ya ${plural(soon.length, 'ha caducado', 'han caducado')}.` : 'Todo en fecha ✓'),
    h('button', { class: 'btn primary', onclick: () => addSheet(preset) }, all.length ? '+ Añadir productos' : '+ Añade tus primeros productos'),
    h('button', { class: 'btn outline', onclick: () => scanSheet(preset) }, icon('barras'), h('span', {}, 'Escanear códigos de barras')),
    pending > 0 && h('button', { class: 'btn outline', onclick: reviewSheet }, `Seguir revisando (${pending})`)));

  root.append(h('h2', { class: 'zones-title' }, 'Zonas'),
    h('div', { class: 'zone-grid' },
      secs.map((s) => {
        const n = all.filter((x) => x.seccion === s.id).length;
        const on = U.estSec === s.id;
        return h('div', { class: 'zone-card' + (on ? ' on' : ''), 'aria-pressed': String(on), onclick: () => { U.estSec = on ? 'todas' : s.id; renderView(); } },
          jars(n ? ['#c9a36a', '#5f8f5a'] : ['']),
          h('b', {}, `${s.emoji} ${s.name}`),
          h('span', { class: 'tag' }, n ? `${n} ${plural(n, 'producto', 'productos')}` : 'Vacía'),
          h('span', { class: 'bar', 'aria-hidden': 'true' }, h('i', { style: `width:${all.length ? Math.round((n / all.length) * 100) : 0}%` })));
      }),
      h('button', { type: 'button', class: 'zone-card add', onclick: () => sectionsSheet(true) }, '+ Añadir zona')));

  if (!all.length) return;
  root.append(h('div', { class: 'chips', role: 'group', 'aria-label': 'Filtrar por categoría' }, [['', 'Todas'], ...CATEGORIAS.map(([c]) => [c, catLabel(c)])].map(([c, l]) =>
    h('button', { class: 'chip' + (cat === c ? ' on' : ''), 'aria-pressed': String(cat === c), onclick: () => { U.estCat = c; renderView(); } }, l))));

  const items = all.filter((x) => (!q || norm(x.nombre).includes(q)) && (!cat || (x.categoria || 'otros') === cat));
  const known = new Set(secs.map((s) => s.id));
  const groups = secs.map((s) => ({ id: s.id, title: s.name, emoji: s.emoji, items: items.filter((x) => x.seccion === s.id) }));
  const orphans = items.filter((x) => !known.has(x.seccion));
  if (orphans.length) groups.push({ id: null, title: 'Sin zona', emoji: '📦', items: orphans });
  const shown = groups.filter((g) => (U.estSec === 'todas' || g.id === U.estSec) && g.items.length);
  if (!shown.length) { root.append(h('div', { class: 'empty' }, h('b', {}, 'Sin resultados'))); return; }
  shown.forEach((g) => {
    const sorted = [...g.items].sort((a, b) => (a.caduca || '9999').localeCompare(b.caduca || '9999') || String(a.nombre).localeCompare(String(b.nombre)));
    root.append(h('section', { class: 'card group' },
      h('div', { class: 'group-head' },
        h('div', { class: 'group-title' }, h('span', { class: 'emoji' }, g.emoji), g.title),
        h('div', { class: 'group-count' }, g.items.length),
        g.id && h('button', { class: 'mini', 'aria-label': `Añadir en ${g.title}`, onclick: () => addSheet({ seccion: g.id }) }, icon('plus'))),
      sorted.map(estRow)));
  });
}

function expiryBadge(s) {
  const d = daysLeft(s);
  if (d < 0) return h('span', { class: 'pill bad' }, `Caducó hace ${-d} d`);
  if (d === 0) return h('span', { class: 'pill bad' }, 'Caduca hoy');
  if (d <= 3) return h('span', { class: 'pill warn' }, `Caduca en ${d} d`);
  return h('span', {}, `Caduca ${parseYmd(s).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: '2-digit' })}`);
}

function estRow(it) {
  const step = unitStep(it.unidad);
  return h('div', { class: 'row' },
    h('div', { class: 'row-main', onclick: () => itemSheet(it) },
      h('div', { class: 'row-title' }, it.nombre),
      h('div', { class: 'row-meta' }, it.categoria && h('span', {}, catLabel(it.categoria)), it.caduca && expiryBadge(it.caduca), it.precio != null && h('span', {}, eur(it.precio)))),
    h('div', { class: 'stepper' },
      h('button', { 'aria-label': `Quitar de ${it.nombre}`, onclick: () => {
        if ((it.cantidad ?? 1) <= step) finishedSheet(it);
        else S.store.inc('estante', it.id, 'cantidad', -step);
      } }, '−'),
      h('b', {}, it.unidad && it.unidad !== 'uds' ? qtyText(it) : it.cantidad ?? 1),
      h('button', { 'aria-label': `Añadir a ${it.nombre}`, onclick: () => S.store.inc('estante', it.id, 'cantidad', step) }, '+')));
}

function finishedSheet(it) {
  openSheet('Se ha acabado', (body, close) => {
    body.append(
      h('div', {}, `Ya no queda más «${it.nombre}».`),
      [['comida', '🥕 Quitar y apuntar en Comida'], ['hogar', '🔧 Quitar y apuntar en Hogar']].map(([lista, label]) =>
        h('button', { class: 'btn primary', onclick: () => { addToList(it.nombre, lista); S.store.del('estante', it.id); close(); } }, label)),
      h('button', { class: 'btn ghost', onclick: () => { S.store.del('estante', it.id); close(); } }, 'Solo quitarlo de la despensa'),
      h('button', { class: 'btn ghost', onclick: () => close() }, 'Cancelar'));
  });
}

/* ---------- Escáner de códigos de barras ---------- */
async function lookupProduct(code) {
  const own = S.data.productos.find((p) => p.id === code);
  if (own && own.nombre) return { nombre: own.nombre, categoria: own.categoria || '' };
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 6000);
    const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=product_name,brands,categories_tags`, { signal: ctrl.signal });
    clearTimeout(t);
    const j = await r.json();
    const p = j && j.status === 1 ? j.product : null;
    if (p && p.product_name) {
      const marca = String(p.brands || '').split(',')[0].trim();
      return { nombre: p.product_name + (marca ? ` (${marca})` : ''), categoria: categoriaDe(p.categories_tags) };
    }
  } catch { /* sin red o sin resultado */ }
  return null;
}

function scanSheet(preset = {}) {
  if (needZone()) return;
  let stream = null; let ctl = null; let timer = null; let closed = false;
  let paused = false; let last = ''; let lastAt = 0;
  const stop = () => {
    closed = true;
    clearInterval(timer);
    if (ctl) { try { ctl.stop(); } catch { /* nada */ } }
    if (stream) stream.getTracks().forEach((t) => t.stop());
    scheduleRender();
  };
  openSheet('📷 Escanear códigos', (body, close) => {
    body.closest('.sheet').classList.add('desp-sheet');
    const review = h('button', { type: 'button', class: 'btn primary', onclick: () => { close(); reviewSheet(); } });
    const paintReview = () => { const n = getDraft().length; review.disabled = !n; review.textContent = n ? `Revisar (${n})` : 'Nada todavía'; };
    paintReview();
    const video = h('video', { class: 'scan-video', playsinline: true, autoplay: true, muted: true });
    video.muted = true;
    const status = h('div', { class: 'tag', style: 'text-align:center', id: 'scanStatus', role: 'status' }, 'Iniciando cámara…');
    const manual = h('input', { type: 'text', inputMode: 'numeric', placeholder: 'o escribe el código (EAN)', maxLength: 30 });

    const onCode = async (raw) => {
      const code = String(raw || '').trim();
      const now = Date.now();
      if (!code || paused || (code === last && now - lastAt < 6000)) return;
      last = code; lastAt = now; paused = true;
      if (navigator.vibrate) navigator.vibrate(60);
      status.textContent = `Código ${code} · buscando producto…`;
      const info = await lookupProduct(code);
      if (closed) return;
      const draft = getDraft();
      const again = draft.find((p) => p.codigo === code);
      if (again) again.cantidad += unitStep(again.unidad);
      else {
        const prev = S.data.estante.find((x) => x.codigo === code);
        draft.push(newProduct({ codigo: code, nombre: info?.nombre || '', categoria: info?.categoria || prev?.categoria || '', seccion: preset.seccion || prev?.seccion }));
      }
      setDraft(draft);
      paintReview();
      paused = false;
      lastAt = Date.now(); // el mismo código no vuelve a saltar mientras sigues apuntando al producto
      status.textContent = info ? `✓ ${info.nombre}. Apunta al siguiente.`
        : `✓ Código ${code} apuntado. ${navigator.onLine ? 'No lo conozco' : 'Sin conexión'}: pon el nombre al revisar.`;
    };

    body.append(
      h('div', { class: 'scan-box' }, video, h('div', { class: 'scan-frame' }), h('div', { class: 'scan-line' })),
      status,
      review,
      h('div', { class: 'row-inline' }, manual, h('button', { class: 'btn small primary', style: 'width:auto;flex:none', onclick: () => { onCode(manual.value); manual.value = ''; } }, 'Buscar')),
      h('div', { class: 'tag' }, 'Los productos se buscan en Open Food Facts (base de datos libre). Lo que corrijas se recuerda para la próxima vez.'));

    (async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        status.textContent = 'Este navegador no permite usar la cámara. Escribe el código a mano.';
        return;
      }
      try {
        if ('BarcodeDetector' in window) {
          const supported = await BarcodeDetector.getSupportedFormats();
          const want = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39'].filter((f) => supported.includes(f));
          const det = new BarcodeDetector(want.length ? { formats: want } : undefined);
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false });
          if (closed) return stop();
          video.srcObject = stream;
          await video.play();
          timer = setInterval(async () => {
            if (paused || video.readyState < 2) return;
            try { const r = await det.detect(video); if (r[0]) onCode(r[0].rawValue); } catch { /* fotograma sin código */ }
          }, 300);
        } else {
          const mod = await import(ZXING);
          const reader = new mod.BrowserMultiFormatReader();
          ctl = await reader.decodeFromConstraints({ video: { facingMode: { ideal: 'environment' } }, audio: false }, video, (res) => { if (res) onCode(res.getText()); });
          if (closed) return stop();
        }
        status.textContent = 'Apunta al código de barras del producto';
      } catch (e) {
        status.textContent = e && e.name === 'NotAllowedError'
          ? 'Permiso de cámara denegado. Actívalo en los ajustes del navegador o escribe el código a mano.'
          : 'No se pudo iniciar la cámara. Puedes escribir el código a mano.';
      }
    })();
  }, stop);
}

/* ============================ GASTOS ============================ */
const fixedMonths = (g) => FIXED.find((f) => f.id === g.periodo)?.months || 1;
const monthly = (g) => (Number(g.importe) || 0) / fixedMonths(g);

const startOf = (g) => g.desde || ymd(g.createdAt ? new Date(g.createdAt) : new Date());
const activeIn = (g, key) => startOf(g).slice(0, 7) <= key && (!g.hasta || key <= g.hasta);
const monthsSince = (startYmd, now) => {
  const st = parseYmd(startYmd);
  if (st > now) return 0;
  return (now.getFullYear() - st.getFullYear()) * 12 + now.getMonth() - st.getMonth() + 1;
};
/* Total gastado hasta hoy: ocasionales con fecha ≤ hoy + fijos prorrateados por cada mes desde que empiezan a contar. */
function gastosAcumulado(now = new Date()) {
  const hoy = ymd(now);
  const ocas = sum(S.data.gastos.filter((g) => g.tipo === 'ocasional' && g.fecha && String(g.fecha) <= hoy).map((g) => Number(g.importe) || 0));
  const fijos = sum(S.data.gastos.filter((g) => g.tipo === 'fijo').map((g) => {
    return monthly(g) * monthsSince(startOf(g), g.hasta && g.hasta < monthKey(now) ? parseYmd(g.hasta + '-28') : now);
  }));
  return ocas + fijos;
}
function gastosMes(key) {
  const fijos = S.data.gastos.filter((g) => g.tipo === 'fijo' && activeIn(g, key));
  const ocas = S.data.gastos.filter((g) => g.tipo === 'ocasional' && String(g.fecha || '').slice(0, 7) === key);
  return sum(fijos.map(monthly)) + sum(ocas.map((g) => Number(g.importe) || 0));
}

function chromeGastos(box) {
  const U = S.ui;
  box.append(h('div', { class: 'month-nav' },
    h('button', { class: 'icon-btn', 'aria-label': 'Mes anterior', onclick: () => { U.month = shiftMonth(U.month, -1); refresh(); } }, '‹'),
    h('div', { class: 'label' }, monthLabel(U.month)),
    h('button', { class: 'icon-btn', 'aria-label': 'Mes siguiente', onclick: () => { U.month = shiftMonth(U.month, 1); refresh(); } }, '›')));
}

function viewGastos(root) {
  const U = S.ui;
  const all = S.data.gastos;
  const fijos = all.filter((g) => g.tipo === 'fijo' && activeIn(g, U.month)).sort((a, b) => String(a.concepto).localeCompare(String(b.concepto)));
  const ocas = all.filter((g) => g.tipo === 'ocasional' && String(g.fecha || '').slice(0, 7) === U.month)
    .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
  const fijoMes = sum(fijos.map(monthly));
  const ocasMes = sum(ocas.map((g) => Number(g.importe) || 0));
  const total = fijoMes + ocasMes;
  const pFijo = total ? (fijoMes / total) * 100 : 0;

  const byPerson = {};
  ocas.forEach((g) => { const p = g.pagadoPor || '—'; byPerson[p] = (byPerson[p] || 0) + (Number(g.importe) || 0); });

  root.append(h('section', { class: 'hero green' },
    h('div', { class: 'hero-kicker' }, `Total de ${monthLabel(U.month).toLowerCase()}`),
    h('div', { class: 'stat-total' }, eur(total)),
    h('div', { class: 'stack' }, h('i', { class: 's1', style: `width:${pFijo}%` }), h('i', { class: 's2', style: `width:${total ? 100 - pFijo : 0}%` })),
    h('div', { class: 'stat-line' }, h('span', {}, '● Fijos (prorrateados)'), h('b', {}, eur(fijoMes))),
    h('div', { class: 'stat-line' }, h('span', {}, '● Ocasionales'), h('b', {}, eur(ocasMes))),
    h('div', { class: 'stat-line', style: 'margin-top:8px;padding-top:8px;border-top:1px solid rgba(255,255,255,.25)' }, h('span', {}, 'Gastado en total hasta hoy'), h('b', {}, eur(gastosAcumulado()))),
    Object.keys(byPerson).length > 0 && h('div', { class: 'stat-line', style: 'margin-top:8px;opacity:.9;font-size:13px' },
      h('span', {}, 'Han pagado'), h('span', {}, Object.entries(byPerson).map(([p, v]) => `${p} ${eur(v)}`).join(' · ')))));

  root.append(h('section', { class: 'card' },
    h('div', { class: 'group-head' },
      h('div', { class: 'group-title' }, h('span', { class: 'emoji' }, '🔁'), 'Gastos fijos'),
      h('div', { class: 'group-count' }, `${eur(fijoMes)}/mes`),
      h('button', { class: 'mini', 'aria-label': 'Añadir gasto fijo', onclick: () => gastoSheet(null, 'fijo') }, icon('plus'))),
    fijos.length ? fijos.map((g) => h('div', { class: 'row' },
      h('div', { class: 'row-main', onclick: () => gastoSheet(g) },
        h('div', { class: 'row-title' }, g.concepto),
        h('div', { class: 'row-meta' }, h('span', { class: 'pill f-mensual' }, FIXED.find((f) => f.id === g.periodo)?.label || 'Mensual'))),
      h('div', { class: 'amount' }, eur(g.importe),
        fixedMonths(g) > 1 && h('small', {}, `≈ ${eur(monthly(g))}/mes`))))
      : h('div', { class: 'empty', style: 'padding:18px' }, 'Suscripciones, alquiler, luz, internet…'),
    fijos.length > 0 && h('div', { class: 'row tag' }, h('div', { class: 'row-main' }, 'Al año'), h('div', { class: 'amount' }, eur(fijoMes * 12)))));

  root.append(h('section', { class: 'card' },
    h('div', { class: 'group-head' },
      h('div', { class: 'group-title' }, h('span', { class: 'emoji' }, '🧾'), 'Gastos ocasionales'),
      h('div', { class: 'group-count' }, eur(ocasMes)),
      h('button', { class: 'mini', 'aria-label': 'Añadir gasto ocasional', onclick: () => gastoSheet(null, 'ocasional') }, icon('plus'))),
    ocas.length ? ocas.map((g) => {
      const dd = String(g.fecha).split('-')[2];
      return h('div', { class: 'row' },
        h('div', { class: 'date-chip' }, h('b', {}, Number(dd)), DAYS_SHORT[(new Date(g.fecha + 'T12:00').getDay() + 6) % 7]),
        h('div', { class: 'row-main', onclick: () => gastoSheet(g) },
          h('div', { class: 'row-title' }, g.concepto),
          g.pagadoPor && h('div', { class: 'row-meta' }, `Pagó ${g.pagadoPor}`)),
        h('div', { class: 'amount' }, eur(g.importe)));
    }) : h('div', { class: 'empty', style: 'padding:18px' }, 'Nada este mes. Añade compras, ocio, reparaciones…')));
}

function gastoSheet(g, tipoPreset) {
  const tipo0 = g ? g.tipo : (tipoPreset || 'ocasional');
  openSheet(g ? 'Editar gasto' : 'Nuevo gasto', (body, close) => {
    let tipo = tipo0;
    let periodo = g?.periodo || 'mensual';
    const concepto = h('input', { type: 'text', value: g?.concepto || '', placeholder: 'Ej. Netflix, Cena fuera…', maxLength: 60 });
    const importe = h('input', { type: 'text', inputMode: 'decimal', value: g ? String(g.importe).replace('.', ',') : '', placeholder: '0,00' });
    const fecha = h('input', { type: 'date', value: g?.fecha || ymd(new Date()) });
    const quien = h('input', { type: 'text', value: g?.pagadoPor || S.name, maxLength: 30 });
    const pg = chipGroup(FIXED.map((f) => [f.id, f.label]), periodo, (v) => { periodo = v; });
    const desde = h('input', { type: 'date', value: g?.desde || (g?.createdAt ? ymd(new Date(g.createdAt)) : ymd(new Date())) });
    const fixedBox = h('div', { style: 'display:flex;flex-direction:column;gap:14px' },
      field('Se paga…', pg.el, 'Los pagos anuales o trimestrales se reparten entre los meses para el total mensual.'),
      field('Cuenta desde', desde, 'Desde este mes se suma al total gastado hasta la fecha.'));
    const occBox = h('div', { style: 'display:flex;flex-direction:column;gap:14px' }, field('Fecha', fecha), field('Pagado por', quien));
    const paint = () => { fixedBox.hidden = tipo !== 'fijo'; occBox.hidden = tipo !== 'ocasional'; };
    const tg = chipGroup([['ocasional', '🧾 Ocasional'], ['fijo', '🔁 Fijo / suscripción']], tipo, (v) => { tipo = v; paint(); });
    paint();
    const read = () => {
      const base = { tipo, concepto: concepto.value.trim(), importe: parseNum(importe.value) };
      return tipo === 'fijo'
        ? { ...base, periodo, desde: desde.value || ymd(new Date()), fecha: null, pagadoPor: null }
        : { ...base, periodo: null, desde: null, fecha: fecha.value || ymd(new Date()), pagadoPor: quien.value.trim() || S.name };
    };
    const before = read();
    body.append(
      !g && field('Tipo de gasto', tg.el),
      field('Concepto', concepto),
      field('Importe (€)', importe),
      fixedBox, occBox,
      h('button', { class: 'btn primary', onclick: () => {
        const n = concepto.value.trim();
        const v = parseNum(importe.value);
        if (!n) { bad(concepto); return; }
        if (!Number.isFinite(v) || v <= 0) { bad(importe); return; }
        const data = read();
        const now = monthKey(new Date());
        if (g && tipo === 'fijo' && (v !== Number(g.importe) || periodo !== g.periodo) && !g.hasta && startOf(g).slice(0, 7) < now &&
          confirm('¿El cambio vale desde este mes?\nAceptar: los meses anteriores conservan el importe antiguo.\nCancelar: corregir también los anteriores.')) {
          S.store.update('gastos', g.id, { hasta: shiftMonth(now, -1) });
          S.store.add('gastos', { ...data, desde: ymd(new Date()) });
        } else if (g) { const diff = changes(data, before); if (Object.keys(diff).length) S.store.update('gastos', g.id, diff); }
        else S.store.add('gastos', data);
        if (tipo === 'ocasional') S.ui.month = data.fecha.slice(0, 7);
        close();
        refresh();
      } }, 'Guardar'),
      g && g.tipo === 'fijo' && !g.hasta && h('button', { class: 'btn ghost', onclick: () => {
        if (!confirm('¿Dar de baja? Se cuenta hasta este mes y se conserva el historial.')) return;
        S.store.update('gastos', g.id, { hasta: monthKey(new Date()) }); close();
      } }, '⏹️ Dar de baja'),
      g && h('button', { class: 'btn danger', onclick: () => { if (confirm('¿Borrar este gasto y todo su historial?')) { S.store.del('gastos', g.id); close(); } } }, 'Borrar'));
    if (!g) setTimeout(() => concepto.focus(), 60);
  });
}


/* ============================ INICIO (botones con contadores) ============================ */
const plural = (n, one, many) => (n === 1 ? one : many);
const eurTile = (n) => (Math.abs(n) >= 1000
  ? new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n)
  : eur(n));
const greeting = () => { const hr = new Date().getHours(); return hr < 6 ? 'Buenas noches' : hr < 13 ? 'Buenos días' : hr < 20 ? 'Buenas tardes' : 'Buenas noches'; };

function homeStats() {
  const tareas = S.data.tareas;
  const pendT = tareas.filter(isPendingNow).length;
  const hoy = ymd(new Date());
  const comidas = S.data.menu.filter((m) => m.nombre && String(m.fecha || m.id).slice(0, 10) >= hoy).length;
  const pendC = S.data.compras.filter((c) => !c.done);
  const listas = new Set(pendC.map((c) => c.lista || 'comida')).size;
  const est = S.data.estante;
  const soon = est.filter((x) => x.caduca && daysLeft(x.caduca) <= 3).length;
  return { tareas, pendT, comidas, pendC: pendC.length, listas, est, soon };
}

function tile({ id, cls, ic, label, num, unit, sub, money, add, addLabel }) {
  const go_ = () => go(id);
  return h('div', { class: `tile ${cls}`, 'data-tab': id, role: 'button', tabindex: 0, 'aria-label': `${label}: ${num} ${unit}${sub ? '. ' + sub : ''}`,
    onclick: go_ },
    h('div', { class: 'tile-top' },
      h('span', { class: 'tile-ic' }, icon(ic)),
      add && h('button', { class: 'tile-add', 'aria-label': addLabel, onclick: (e) => { e.stopPropagation(); add(); } }, icon('plus'))),
    h('div', { class: 'tile-txt' },
      h('div', { class: 'tile-label' }, label),
      h('div', { class: 'tile-big' + (money ? ' money' : '') }, h('b', {}, num), h('span', {}, unit)),
      sub && h('div', { class: 'tile-sub' }, sub)));
}

function viewInicio(root) {
  const st = homeStats();
  root.append(h('div', { class: 'greet' }, `${greeting()}${S.name ? ', ' + S.name : ''}.`));
  root.append(h('button', { class: 'btn ghost notes-btn', onclick: notesSheet }, `📝 Notas del hogar (${S.data.notas.length})`));
  root.append(h('div', { class: 'tiles' },
    tile({ id: 'tareas', cls: 't-green', ic: 'tareas', label: 'Tareas', num: st.pendT, unit: plural(st.pendT, 'pendiente', 'pendientes'),
      sub: !st.tareas.length ? 'Sin tareas todavía' : st.pendT === 0 ? '¡Todo hecho! 🎉' : `${st.tareas.filter(isDoneNow).length} hechas`,
      add: () => taskSheet(null), addLabel: 'Añadir tarea' }),
    tile({ id: 'compras', cls: 't-orange', ic: 'compras', label: 'Lista de compra', num: st.listas, unit: plural(st.listas, 'lista activa', 'listas activas'),
      sub: st.pendC ? `${st.pendC} ${plural(st.pendC, 'artículo', 'artículos')} por comprar` : 'Nada pendiente',
      add: () => { go('compras'); setTimeout(() => $('#subbar input[type=text]')?.focus(), 50); }, addLabel: 'Añadir a la compra' }),
    tile({ id: 'menu', cls: 't-teal', ic: 'menu', label: 'Planificador de comidas', num: st.comidas, unit: plural(st.comidas, 'comida', 'comidas'),
      sub: st.comidas ? 'planificadas desde hoy' : 'Nada planificado aún' }),
    tile({ id: 'recetas', cls: 't-blue', ic: 'recetas', label: 'Recetas', num: S.data.recetas.length, unit: plural(S.data.recetas.length, 'receta', 'recetas'),
      sub: S.data.recetas.length ? 'guardadas' : 'Guarda la primera',
      add: () => recetaForm(null), addLabel: 'Nueva receta' }),
    tile({ id: 'estante', cls: 't-amber', ic: 'estante', label: 'Despensa', num: st.est.length, unit: plural(st.est.length, 'producto', 'productos'),
      sub: st.soon ? `⚠️ ${st.soon} ${plural(st.soon, 'caduca', 'caducan')} pronto` : (st.est.length ? 'todo en fecha' : 'Está vacía'),
      add: () => addSheet(), addLabel: 'Añadir producto' }),
    tile({ id: 'gastos', cls: 't-red', ic: 'gastos', label: 'Gastos', num: eurTile(gastosAcumulado()), unit: 'en total', money: true,
      sub: `Este mes: ${eur(gastosMes(monthKey(new Date())))}`,
      add: () => gastoSheet(null), addLabel: 'Añadir gasto' })));
}

/* ============================ CALENDARIO ============================ */
function tasksDueOn(d) {
  return S.data.tareas.filter((t) => {
    if (scheduled(t)) {
      if (t.freq === 'diaria' && (t.cada || 1) === 1) return false;
      return t.modo === 'desde' ? ymd(dueAfter(t)) === ymd(d) : occursOn(t, d);
    }
    if (t.freq === 'unica' || t.freq === 'diaria') return false;
    if (t.modo === 'desde') {
      if (!t.doneDay) return false;
      const due = nextDue(t.freq, t.doneDay);
      return !!due && ymd(due) === ymd(d);
    }
    return periodKey(t.freq, d) !== periodKey(t.freq, addDays(d, -1));
  });
}
function openMenuOn(day) {
  S.ui.date = day; S.ui.followToday = day === ymd(new Date()); S.ui.openMeal = null;
  go('menu');
}

const EVENT_COLORS = [['#a78bfa', 'Violeta'], ['#2dd4bf', 'Turquesa'], ['#60a5fa', 'Azul'], ['#4ade80', 'Verde'], ['#fbbf24', 'Ámbar'], ['#fb7185', 'Coral']];
const HOUR = 56; // px por hora en la agenda (igual que en style.css)
const localTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Madrid';
const tzName = (tz) => tz.split('/').pop().replace(/_/g, ' ');
const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const myId = () => S.user?.uid || 'local';
const members = () => byOrder(S.data.miembros);
const whoNames = (ids) => (ids || []).map((id) => S.data.miembros.find((m) => m.id === id)?.name).filter(Boolean).join(' y ');

/* Inicio y fin del evento en la hora de este móvil. */
const eventSpan = (ev) => (ev.allDay
  ? { s: parseYmd(ev.start), e: addDays(parseYmd(ev.end), 1) }
  : { s: zonedDate(ev.start, ev.from, ev.tz || localTz()), e: zonedDate(ev.end, ev.to, ev.tz || localTz()) });
function eventsOn(day) {
  const d0 = parseYmd(day);
  const d1 = addDays(d0, 1);
  return S.data.eventos
    .map((ev) => ({ ev, ...eventSpan(ev) }))
    .filter((x) => x.s < d1 && (x.e > d0 || +x.s === +d0))
    .sort((a, b) => (b.ev.allDay - a.ev.allDay) || a.s - b.s);
}
const rangeText = (x) => (x.ev.allDay ? 'Todo el día'
  : ymd(x.s) === ymd(x.e) ? `${hm(x.s)} – ${hm(x.e)}` : `${fmtShort(x.s)} ${hm(x.s)} – ${fmtShort(x.e)} ${hm(x.e)}`);

function calMove(n) {
  const U = S.ui;
  const d = parseYmd(U.calDay);
  U.calDay = ymd(U.calView === 'mes' && U.calOpen ? addMonths(d, n) : addDays(d, 7 * n));
  refresh();
}
function calExpand(open) { S.ui.calOpen = open; refresh(); }

/* Deslizar: horizontal cambia de semana o mes; vertical despliega o recoge el mes. */
function swipeable(el, onX, onY) {
  el.addEventListener('pointerdown', (start) => {
    const end = (e) => { // en window: el dedo suele soltar fuera del calendario
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      if (e.type === 'pointercancel') return;
      const dx = e.clientX - start.clientX;
      const dy = e.clientY - start.clientY;
      const x = Math.abs(dx) > Math.abs(dy);
      if (Math.abs(x ? dx : dy) < 40) return;
      const eat = (c) => { c.stopPropagation(); c.preventDefault(); };
      window.addEventListener('click', eat, true); // el gesto no cuenta como toque
      setTimeout(() => window.removeEventListener('click', eat, true), 0);
      if (x) onX(dx < 0 ? 1 : -1); else if (onY) onY(dy > 0);
    };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  });
  return el;
}

function chromeCalendario(box) {
  const U = S.ui;
  const today = ymd(new Date());
  const sel = parseYmd(U.calDay);
  const agenda = U.calView === 'agenda';
  const month = U.calOpen && !agenda;
  const mon = mondayOf(sel);
  const unit = month ? 'Mes' : 'Semana';

  box.append(h('div', { class: 'cal-nav' },
    h('button', { class: 'chip', onclick: () => { U.calDay = today; refresh(); scrollToNow(); } }, 'Hoy'),
    h('span', { class: 'tag' }, String(sel.getFullYear())),
    h('button', { class: 'icon-btn', 'aria-label': `${unit} anterior`, onclick: () => calMove(-1) }, '‹'),
    h('button', { class: 'icon-btn', 'aria-label': `${unit} siguiente`, onclick: () => calMove(1) }, '›')));

  let first = mon;
  let count = 7;
  if (month) {
    const one = new Date(sel.getFullYear(), sel.getMonth(), 1);
    first = mondayOf(one);
    const last = new Date(sel.getFullYear(), sel.getMonth() + 1, 0);
    count = Math.round((addDays(mondayOf(last), 7) - first) / 864e5);
  }
  const days = Array.from({ length: count }, (_, i) => addDays(first, i));
  const grid = h('div', { class: 'cal' + (agenda ? ' agenda-head' : '') },
    agenda && h('div'),
    DAYS_SHORT.map((d) => h('div', { class: 'cal-h' }, d)),
    agenda && h('div'),
    days.map((d) => {
      const key = ymd(d);
      const evs = eventsOn(key);
      return h('button', {
        class: 'cal-cell' + (key === today ? ' today' : '') + (key === U.calDay ? ' sel' : '') + (month && d.getMonth() !== sel.getMonth() ? ' out' : ''),
        'aria-label': fmtLong(d) + (evs.length ? `, ${evs.length} evento(s)` : ''),
        'aria-pressed': String(key === U.calDay),
        onclick: () => { U.calDay = key; refresh(); },
      }, h('span', {}, d.getDate()),
      !agenda && h('span', { class: 'dots' }, evs.slice(0, 3).map((x) => h('i', { class: 'dot', style: `background:${x.ev.color}` }))));
    }));
  box.append(swipeable(h('div', { class: 'cal-swipe' }, grid,
    !agenda && h('button', {
      class: 'cal-handle', 'aria-label': month ? 'Ver solo la semana' : 'Ver el mes completo', 'aria-expanded': String(month),
      onclick: () => calExpand(!U.calOpen),
    })), calMove, agenda ? null : calExpand));
}

const eventRow = (x) => h('div', { class: 'row', onclick: () => eventSheet(x.ev) },
  h('i', { class: 'ev-mark', style: `background:${x.ev.color}` }),
  h('div', { class: 'row-main' }, h('div', { class: 'row-title' }, x.ev.title),
    h('div', { class: 'row-meta' }, h('span', {}, rangeText(x)), whoNames(x.ev.who) && h('span', { class: 'by' }, whoNames(x.ev.who))),
    x.ev.desc && h('div', { class: 'row-meta' }, x.ev.desc)));

function viewCalendario(root) {
  if (S.ui.calView === 'agenda') return viewAgenda(root);
  const sel = S.ui.calDay;
  const d = parseYmd(sel);
  const isToday = sel === ymd(new Date());
  const events = eventsOn(sel);
  const order = Object.keys(SLOTS);
  const meals = S.data.menu.filter((x) => x.nombre && String(x.id).startsWith(sel + '_'))
    .sort((a, b) => order.indexOf(a.slot) - order.indexOf(b.slot));
  const due = isToday ? S.data.tareas.filter(isPendingNow) : tasksDueOn(d);
  const gastos = S.data.gastos.filter((g) => g.tipo === 'ocasional' && g.fecha === sel);

  const head = (emoji, title, extra) => h('div', { class: 'group-head' },
    h('div', { class: 'group-title' }, h('span', { class: 'emoji' }, emoji), title), extra && h('div', { class: 'group-count' }, extra));

  root.append(h('div', { class: 'group-head', style: 'padding:6px 2px 0' },
    h('div', { class: 'group-title' }, fmtLong(d), isToday && h('span', { class: 'pill f-mensual' }, 'Hoy'))));

  root.append(events.length
    ? h('section', { class: 'card' }, head('📅', 'Eventos', events.length), events.map(eventRow))
    : h('div', { class: 'empty' }, 'Sin eventos programados'));

  if (meals.length) {
    root.append(h('section', { class: 'card' }, head('🍽️', 'Comidas'),
      meals.map((x) => h('div', { class: 'row', onclick: () => openMenuOn(sel) },
        h('div', { class: 'meal-emoji' }, (SLOTS[x.slot] || {}).emoji || '🍽️'),
        h('div', { class: 'row-main' }, h('div', { class: 'row-title' }, x.nombre), h('div', { class: 'row-meta' }, (SLOTS[x.slot] || {}).label || ''))))));
  }
  root.append(h('button', { class: 'btn ghost small', onclick: () => openMenuOn(sel) }, meals.length ? 'Ver o editar el menú de este día' : '🍽️ Planificar comidas'));

  if (due.length) {
    root.append(h('section', { class: 'card' }, head('✅', isToday ? 'Tareas pendientes hoy' : 'Tareas que vuelven a tocar', due.length),
      due.map((t) => { const z = zoneOf(t.zona); return h('div', { class: 'row', onclick: () => go('tareas') },
        h('div', { class: 'row-main' }, h('div', { class: 'row-title' }, t.name),
          h('div', { class: 'row-meta' }, z && h('span', {}, `${z.emoji} ${z.name}`), h('span', {}, scheduled(t) ? scheduleLabel(t) : FREQ_LABEL[t.freq])))); })));
  }
  if (gastos.length) {
    root.append(h('section', { class: 'card' }, head('🧾', 'Gastos del día', eur(sum(gastos.map((g) => Number(g.importe) || 0)))),
      gastos.map((g) => h('div', { class: 'row', onclick: () => gastoSheet(g) },
        h('div', { class: 'row-main' }, h('div', { class: 'row-title' }, g.concepto), g.pagadoPor && h('div', { class: 'row-meta' }, `Pagó ${g.pagadoPor}`)),
        h('div', { class: 'amount' }, eur(g.importe))))));
  }
}

/* Reparte en columnas los eventos que se pisan. */
function layoutColumns(items) {
  let group = []; let ends = []; let groupEnd = 0;
  const close = () => { group.forEach((x) => { x.cols = ends.length; }); group = []; ends = []; };
  items.sort((a, b) => a.a - b.a || b.b - a.b).forEach((x) => {
    if (x.a >= groupEnd) close();
    let c = ends.findIndex((end) => end <= x.a);
    if (c < 0) c = ends.length;
    ends[c] = x.b; x.col = c; group.push(x);
    groupEnd = Math.max(groupEnd, x.b);
  });
  close();
  return items;
}

function viewAgenda(root) {
  const mon = mondayOf(parseYmd(S.ui.calDay));
  const days = Array.from({ length: 7 }, (_, i) => addDays(mon, i));
  const today = ymd(new Date());
  const block = (x, cls, style) => h('button', {
    class: cls, style: `background:${x.ev.color};${style || ''}`,
    'aria-label': `${x.ev.title}, ${rangeText(x)}`, onclick: () => eventSheet(x.ev),
  }, x.ev.title);

  const allDay = days.map((d) => eventsOn(ymd(d)).filter((x) => x.ev.allDay));
  if (allDay.some((l) => l.length)) {
    root.append(h('div', { class: 'agenda all-day' }, h('div', { class: 'tag' }, 'Día'),
      allDay.map((l) => h('div', { class: 'ad-col' }, l.map((x) => block(x, 'ad-ev'))))));
  }
  const cols = days.map((d) => {
    const d1 = addDays(d, 1);
    const items = eventsOn(ymd(d)).filter((x) => !x.ev.allDay).map((x) => {
      const a = x.s <= d ? 0 : x.s.getHours() * 60 + x.s.getMinutes();
      const b = x.e >= d1 ? 1440 : x.e.getHours() * 60 + x.e.getMinutes();
      return { x, a, b: Math.min(1440, Math.max(b, a + 30)) };
    });
    return h('div', { class: 'ag-col', 'data-day': ymd(d) },
      layoutColumns(items).map((i) => block(i.x, 'ag-ev',
        `top:${i.a / 60 * HOUR}px;height:${(i.b - i.a) / 60 * HOUR - 2}px;left:${i.col / i.cols * 100}%;width:${100 / i.cols}%`)),
      ymd(d) === today && h('div', { class: 'now-line' }));
  });
  root.append(swipeable(h('div', { class: 'agenda hours' },
    h('div', { class: 'ag-hours' }, Array.from({ length: 24 }, (_, i) => h('div', {}, `${pad(i)}:00`))),
    cols), calMove));
  paintNow(root);
}
function paintNow(root = document) {
  const line = root.querySelector('.now-line');
  if (!line) return;
  const n = new Date();
  line.style.top = `${(n.getHours() + n.getMinutes() / 60) * HOUR}px`;
}
function scrollToNow() {
  requestAnimationFrame(() => $('.now-line')?.scrollIntoView({ block: 'center' }));
}

/* ---------- Crear o editar un evento ---------- */
function dateCard(label, value, onChange) {
  const text = h('b', {}, '');
  const input = h('input', { type: 'date', value, 'aria-label': label });
  const set = (v) => { input.value = v; text.textContent = fmtLong(parseYmd(v)) + ' de ' + v.slice(0, 4); };
  input.addEventListener('change', () => { if (input.value) { set(input.value); onChange(input.value); } else set(value); });
  input.addEventListener('click', () => { try { input.showPicker(); } catch { /* el navegador ya abre su selector */ } });
  set(value);
  return { el: h('div', { class: 'date-card' }, h('span', { class: 'tag' }, label), text, input), set, get: () => input.value };
}

function eventSheet(ev) {
  const now = new Date();
  const later = new Date(+now + 36e5);
  // Sin evento: hoy (o el día elegido) con la hora actual.
  const base = !ev && S.ui.calDay !== ymd(now) ? S.ui.calDay : ymd(now);
  const offset = Math.round((parseYmd(ymd(later)) - parseYmd(ymd(now))) / 864e5);
  const v = ev || { title: '', start: base, end: ymd(addDays(parseYmd(base), offset)), from: hm(now), to: hm(later), allDay: false, who: [myId()], color: EVENT_COLORS[0][0], desc: '', tz: localTz() };

  openSheet(ev ? 'Editar evento' : 'Nuevo evento', (body, close) => {
    const title = h('input', { type: 'text', value: v.title, placeholder: 'Título del evento', maxLength: 80, autocomplete: 'off' });
    const quick = [['Hoy', 0], ['Mañana', 1], ['Próxima semana', 7]].map(([label, n]) =>
      h('button', { type: 'button', class: 'chip', onclick: () => pickStart(ymd(addDays(new Date(), n))) }, label));
    const paintQuick = () => quick.forEach((b, i) => {
      const on = start.get() === ymd(addDays(new Date(), [0, 1, 7][i]));
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
    });
    let prev = v.start;
    const moved = (value) => { // al mover el inicio se conserva la duración
      const len = Math.round((parseYmd(end.get()) - parseYmd(prev)) / 864e5);
      end.set(ymd(addDays(parseYmd(value), Math.max(0, len))));
      prev = value; paintQuick();
    };
    const start = dateCard('Inicio', v.start, moved);
    const end = dateCard('Fin', v.end, () => {});
    const pickStart = (value) => { start.set(value); moved(value); };

    const from = h('input', { type: 'time', value: v.from || hm(now), 'aria-label': 'Hora de inicio' });
    const to = h('input', { type: 'time', value: v.to || hm(later), 'aria-label': 'Hora de fin' });
    const times = h('div', { class: 'field' }, h('label', {}, '🕒 Hora'), h('div', { class: 'row-inline' }, from, h('span', {}, '→'), to));
    const allDay = h('input', { type: 'checkbox', checked: v.allDay });
    allDay.addEventListener('change', () => { times.hidden = allDay.checked; });
    times.hidden = v.allDay;

    const who = new Set(v.who);
    const people = members().length ? members() : [{ id: myId(), name: S.name }];
    const whoChips = h('div', { class: 'chips wrap' }, people.map((m) => {
      const b = h('button', { type: 'button', class: 'chip' + (who.has(m.id) ? ' on' : ''), 'aria-pressed': String(who.has(m.id)) }, m.name);
      b.addEventListener('click', () => {
        if (who.has(m.id)) who.delete(m.id); else who.add(m.id);
        b.classList.toggle('on', who.has(m.id)); b.setAttribute('aria-pressed', who.has(m.id));
      });
      return b;
    }));

    const desc = h('textarea', { rows: 3, placeholder: 'Descripción (opcional)', maxLength: 500 });
    desc.value = v.desc || '';
    let color = v.color;
    const swatches = h('div', { class: 'swatches', role: 'group', 'aria-label': 'Color' }, EVENT_COLORS.map(([c, name]) =>
      h('button', { type: 'button', class: 'swatch' + (c === color ? ' on' : ''), style: `background:${c}`, 'aria-label': name, 'aria-pressed': String(c === color), onclick: (e) => {
        color = c;
        swatches.querySelectorAll('button').forEach((b) => { b.classList.toggle('on', b === e.currentTarget); b.setAttribute('aria-pressed', b === e.currentTarget); });
      } })));
    const zones = Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : [];
    const tz = h('select', { 'aria-label': 'Zona horaria' }, [...new Set([v.tz || localTz(), localTz(), ...zones])].map((z) => h('option', { value: z }, z)));
    tz.value = v.tz || localTz();
    const reveal = (el, label, open) => {
      el.hidden = !open;
      const b = h('button', { type: 'button', class: 'chip', 'aria-expanded': String(!!open), onclick: () => { el.hidden = !el.hidden; b.setAttribute('aria-expanded', !el.hidden); } }, label);
      return b;
    };
    const tzChip = reveal(tz, `🌍 ${tzName(tz.value)}`, false);
    tz.addEventListener('change', () => { tzChip.textContent = `🌍 ${tzName(tz.value)}`; });

    const read = () => ({ title: title.value.trim(), start: start.get(), end: end.get(), allDay: allDay.checked, from: allDay.checked ? null : from.value, to: allDay.checked ? null : to.value, who: [...who], color, desc: desc.value.trim(), tz: tz.value });
    const before = read();
    const save = () => {
      const data = read();
      if (!data.title) { bad(title); return; }
      if (!data.allDay && (!data.from || !data.to)) { toast('Indica la hora de inicio y de fin'); return; }
      if (data.end + (data.to || '') < data.start + (data.from || '')) { toast('El fin no puede ser anterior al inicio'); return; }
      if (!data.who.length) { toast('Asigna el evento a alguien'); return; }
      if (!ev || data.who.some((id) => !ev.who.includes(id))) Object.assign(data, { assignedAt: Date.now(), assignedBy: myId() });
      if (ev) { const diff = changes(data, before); if (Object.keys(diff).length) S.store.update('eventos', ev.id, diff); } else S.store.add('eventos', data);
      S.ui.calDay = data.start;
      close();
      refresh();
    };
    paintQuick();
    body.append(
      field('Título', title),
      h('div', { class: 'field' }, h('label', {}, '📅 Fecha'), h('div', { class: 'chips wrap' }, quick)),
      start.el, end.el, times,
      h('label', { class: 'date-card check-card' }, h('span', {}, '☀️ Todo el día'), allDay),
      h('div', { class: 'field' }, h('label', {}, '👥 Asignado a'), whoChips),
      h('div', { class: 'chips wrap' }, reveal(desc, '≡ Descripción', v.desc), reveal(swatches, '🎨 Color', false), tzChip),
      desc, swatches, tz,
      h('button', { class: 'btn primary sticky-save', onclick: save }, ev ? 'Guardar cambios' : 'Crear evento'),
      ev && h('button', { class: 'btn danger', onclick: () => { if (confirm('¿Borrar este evento?')) { S.store.del('eventos', ev.id); close(); } } }, 'Borrar evento'));
  }, undefined, { swipeDown: true, cancel: true });
}

/* ============================ AVISOS (Web Push) ============================ */
const urlB64 = (s) => {
  const b = (s + '='.repeat((4 - (s.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
};
async function deviceId(endpoint) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint));
  return Array.from(new Uint8Array(buf)).slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}
/* Lee del servidor el registro de este móvil (null si no hay respuesta en 8 s). */
function deviceDoc(id) {
  return new Promise((resolve) => {
    let stop;
    const end = (v) => { clearTimeout(timer); setTimeout(() => stop?.(), 0); resolve(v); };
    const timer = setTimeout(() => end(null), 8000);
    stop = S.store.sub('dispositivos', (rows, meta) => { if (!meta?.fromCache) end(rows.find((r) => r.id === id) || null); });
  });
}
/* Al abrir: rehace la suscripción si caducó o cambió la clave. */
async function pushRefresh() {
  const old = LS.get('hogar_devid');
  if (!pushReady || LS.get('hogar_push') !== '1' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') { LS.del('hogar_push'); toast('Los avisos se han desactivado: revisa el permiso de notificaciones'); return; }
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    const key = sub?.options?.applicationServerKey;
    if (key && String(new Uint8Array(key)) !== String(urlB64(vapidPublicKey))) { await sub.unsubscribe(); sub = null; }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64(vapidPublicKey) });
    let id = await deviceId(sub.endpoint);
    if ((await deviceDoc(id))?.caducada) { // el servicio de avisos la dio por muerta: pedir otra
      S.store.del('dispositivos', id);
      await sub.unsubscribe();
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64(vapidPublicKey) });
      id = await deviceId(sub.endpoint);
    }
    if (old && old !== id) S.store.del('dispositivos', old);
    S.store.set('dispositivos', id, { sub: sub.toJSON(), nombre: S.name, miembro: myId(), activo: true, caducada: false, tz: localTz() });
    LS.set('hogar_devid', id);
  } catch (e) { console.error(e); LS.del('hogar_push'); toast('Vuelve a activar los avisos en Ajustes'); }
}
/* Sin conexión el borrado no se confirma: no bloquear la salida más de 4 s. */
const leavePush = () => (LS.get('hogar_push') === '1'
  ? Promise.race([pushOff(), new Promise((r) => setTimeout(r, 4000))]) : null);
async function pushOn() {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('permiso');
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64(vapidPublicKey) });
  const id = await deviceId(sub.endpoint);
  const saved = await Promise.race([
    S.store.set('dispositivos', id, { sub: sub.toJSON(), nombre: S.name, miembro: myId(), activo: true, caducada: false, tz: localTz(), desdeAt: Date.now() }),
    new Promise((r) => setTimeout(() => r('pendiente'), 8000)),
  ]);
  if (saved === false) throw new Error('guardar');
  LS.set('hogar_push', '1'); LS.set('hogar_devid', id);
  return saved;
}
async function pushOff() {
  const id = LS.get('hogar_devid');
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) await sub.unsubscribe();
  } catch { /* nada */ }
  if (id) await S.store.del('dispositivos', id);
  LS.del('hogar_push'); LS.del('hogar_devid');
}

/* ============================ NOTIFICACIONES ============================ */
const myPrefs = () => notifPrefs(S.data.notif.find((n) => n.id === myId()), Number(LS.get('hogar_push_hora') || NaN) || undefined);
const savePrefs = (p) => {
  const data = { manana: p.manana, tarde: p.tarde, servicios: p.servicios, pronto: p.pronto, tipos: p.tipos };
  S.store.set('notif', myId(), data);
};
function toggle(on, label, onChange, disabled) {
  const b = h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-checked': String(!!on), 'aria-label': label, disabled }, h('i'));
  b.addEventListener('click', async () => {
    const next = b.getAttribute('aria-checked') !== 'true';
    b.setAttribute('aria-checked', String(next));
    if ((await onChange(next)) === false) b.setAttribute('aria-checked', String(!next));
  });
  return b;
}

function timeDialog(value, onOk) {
  openSheet('Introducir hora', (body, close) => {
    const [hh, mm] = value.split(':');
    const part = (v, label, max) => {
      const i = h('input', { type: 'text', inputMode: 'numeric', maxLength: 2, value: v, 'aria-label': label });
      i.addEventListener('focus', () => i.select());
      i.addEventListener('keydown', (e) => { if (e.key === 'Enter') ok(); });
      return { i, el: h('div', { class: 'time-part' }, i, h('span', { class: 'tag' }, label)), get: () => (/^\d{1,2}$/.test(i.value) && Number(i.value) <= max ? pad(Number(i.value)) : null) };
    };
    const hour = part(hh, 'Hora', 23);
    const min = part(mm, 'Minuto', 59);
    const ok = () => {
      const a = hour.get();
      const b = min.get();
      if (a == null) return bad(hour.i);
      if (b == null) return bad(min.i);
      close(); onOk(`${a}:${b}`);
    };
    const native = h('input', { type: 'time', value, class: 'hidden-time', tabIndex: -1, 'aria-hidden': 'true' });
    native.addEventListener('change', () => { if (native.value) [hour.i.value, min.i.value] = native.value.split(':'); });
    body.append(
      h('div', { class: 'time-row' }, hour.el, h('b', {}, ':'), min.el),
      h('div', { class: 'time-actions' },
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Abrir reloj', onclick: () => { try { native.showPicker(); } catch { native.click(); } } }, '🕒'),
        native,
        h('button', { type: 'button', class: 'text-btn', onclick: () => close() }, 'Cancelar'),
        h('button', { type: 'button', class: 'text-btn', onclick: ok }, 'ACEPTAR')));
    setTimeout(() => hour.i.focus(), 60);
  }, undefined, { center: true });
}

const REMINDERS = [
  ['manana', '☀️', 'Resumen matutino', 'Tareas pendientes y eventos de hoy.'],
  ['tarde', '🌙', 'Resumen vespertino', 'Tareas que siguen sin hacer.'],
  ['servicios', '⚡', 'Recordatorios de servicios', 'El día que toca pagar un gasto fijo.'],
  ['pronto', '🫙', 'Recordatorio de usar pronto', 'Un aviso los días en que conviene usar algún alimento de la despensa.'],
];
const TIPOS_AVISO = [
  ['asignada', 'Tarea asignada', 'Cuando te asignan una tarea'],
  ['completada', 'Tarea completada', 'Cuando se completa una tarea que creaste'],
  ['hogar', 'Tarea del hogar completada', 'Cuando un miembro del hogar completa una tarea'],
  ['comentarios', 'Comentarios de tarea', 'Cuando alguien comenta en tu tarea'],
  ['notas', 'Nuevas notas', 'Cuando un miembro del hogar añade una nota'],
  ['compras', 'Novedades de las listas de compras', 'Cuando alguien añade un artículo a una lista'],
  ['eventos', 'Eventos asignados', 'Cuando alguien te asigna un evento'],
];

async function setPush(on) {
  try {
    if (on) { toast((await pushOn()) === 'pendiente' ? 'Sin confirmar: los avisos se activarán al recuperar la conexión' : '🔔 Avisos activados en este móvil'); }
    else { await pushOff(); toast('Avisos desactivados en este móvil'); }
    return true;
  } catch (e) {
    toast(e && e.message === 'permiso' ? 'Permiso denegado: actívalo en los ajustes del navegador'
      : e && e.message === 'guardar' ? 'No se han activado: no se pudo guardar este móvil en la nube' : 'No se pudieron cambiar los avisos');
    return false;
  }
}
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
function pushRow() {
  const on = LS.get('hogar_push') === '1';
  return h('div', { class: 'switch-row' },
    h('div', { class: 'row-main' }, h('b', {}, 'Notificaciones push'), h('div', { class: 'tag' },
      !pushSupported() ? 'Este navegador no admite avisos. En iPhone, instala la app en la pantalla de inicio.'
        : !pushReady ? 'Hace falta la nube y la clave VAPID (ver la guía).' : 'Recibir notificaciones en este móvil')),
    toggle(on, 'Notificaciones push', setPush, !pushSupported() || (!pushReady && !on)));
}

function typesSheet() {
  openSheet('Ajustes de notificaciones', (body) => {
    const p = myPrefs();
    body.append(
      TIPOS_AVISO.map(([k, title, desc]) => h('div', { class: 'switch-row' },
        h('div', { class: 'row-main' }, h('b', {}, title), h('div', { class: 'tag' }, desc)),
        toggle(p.tipos[k], title, (on) => { p.tipos[k] = on; savePrefs(p); }))),
      h('hr', { class: 'sep' }),
      pushRow());
  }, undefined, { swipeDown: true });
}

function notifSheet() {
  openSheet('Notificaciones', (body) => {
    const p = myPrefs();
    const test = h('button', { class: 'btn ghost small' }, 'Probar cómo se ve un aviso');
    test.addEventListener('click', async () => {
      try {
        if (Notification.permission !== 'granted' && (await Notification.requestPermission()) !== 'granted') { toast('Permiso denegado'); return; }
        const reg = await navigator.serviceWorker.ready;
        await reg.showNotification('🏡 Nuestro hogar', { body: 'Así se ve un aviso', icon: './icons/icon-192.png', tag: 'prueba' });
      } catch { toast('No se pudo mostrar el aviso de prueba'); }
    });
    body.classList.add('notif');
    body.append(
      LS.get('hogar_push') !== '1' && h('div', { class: 'notif-card' }, pushRow()),
      REMINDERS.map(([k, emoji, title, desc]) => {
        const time = h('button', { type: 'button', class: 'time-btn', 'aria-label': `Hora de ${title}: ${p[k].hora}` }, p[k].hora);
        time.addEventListener('click', () => timeDialog(p[k].hora, (v) => {
          p[k].hora = v; time.textContent = v; time.setAttribute('aria-label', `Hora de ${title}: ${v}`); savePrefs(p);
        }));
        return h('section', { class: 'notif-card' },
          h('div', { class: 'switch-row' }, h('span', { class: 'emoji' }, emoji),
            h('div', { class: 'row-main' }, h('b', {}, title), h('div', { class: 'tag' }, desc)),
            toggle(p[k].on, title, (on) => { p[k].on = on; savePrefs(p); })),
          time);
      }),
      h('div', { class: 'notif-card types', onclick: typesSheet },
        h('span', { class: 'emoji' }, '🎚️'),
        h('div', { class: 'row-main' }, h('b', {}, 'Tipos de notificación'), h('div', { class: 'tag' }, 'Elige qué novedades de tu hogar recibes')),
        h('span', {}, '›')),
      test,
      h('div', { class: 'tag' }, 'Los avisos pueden llegar unos minutos tarde: los envía un servicio gratuito.'));
  });
}

/* ============================ NOTAS ============================ */
function notesSheet() {
  openSheet('📝 Notas del hogar', (body) => {
    const input = h('textarea', { rows: 3, placeholder: 'Escribe una nota…', maxLength: 500 });
    const listEl = h('div', { class: 'card' });
    const paint = () => listEl.replaceChildren(...[...S.data.notas].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).map((n) => h('div', { class: 'row' },
      h('div', { class: 'row-main', style: 'cursor:auto' }, h('div', { style: 'white-space:pre-wrap;overflow-wrap:anywhere' }, n.text), h('div', { class: 'row-meta' }, whoNames([n.by]))),
      h('button', { class: 'icon-btn', 'aria-label': 'Borrar nota', onclick: () => { if (confirm('¿Borrar esta nota?')) S.store.del('notas', n.id); } }, '🗑️'))));
    S.hooks.notas = paint;
    paint();
    body.append(input, h('button', { class: 'btn primary', onclick: () => {
      const text = input.value.trim();
      if (!text) return bad(input);
      S.store.add('notas', { text });
      input.value = '';
    } }, 'Añadir nota'), listEl);
  }, () => { delete S.hooks.notas; });
}

/* ============================ AJUSTES ============================ */
function inviteUrl() { return `${location.origin}${location.pathname}#h=${S.code}`; }

async function shareInvite() {
  const url = inviteUrl();
  if (navigator.share) {
    try { await navigator.share({ title: 'Nuestro hogar', text: 'Únete a nuestro hogar en la app 🏡', url }); return; }
    catch (e) { if (e && e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url); toast('Enlace copiado'); }
  catch { prompt('Copia este enlace y envíaselo:', url); }
}

function settingsSheet() {
  openSheet('Ajustes', (body, close) => {
    const name = h('input', { type: 'text', value: S.name, maxLength: 20 });
    name.addEventListener('change', () => {
      const n = name.value.trim();
      if (n) { S.name = n; LS.set('hogar_name', n); saveMember(); toast('Nombre guardado'); }
    });
    const cloud = S.store && S.store.mode === 'nube';
    const section = (title) => h('h3', { class: 'set-head' }, title);
    body.append(
      section('Tu cuenta'),
      field('Tu nombre (aparece en lo que marcas)', name),
      h('div', {},
        h('div', { class: 'kv' }, h('span', {}, 'Sincronización'), h('b', {}, cloud ? '☁️ En la nube' : '📱 Solo este móvil')),
        S.user && h('div', { class: 'kv' }, h('span', {}, 'Cuenta de Google'), h('b', { style: 'word-break:break-all;text-align:right' }, S.user.email)),
        h('div', { class: 'kv' }, h('span', {}, 'Código del hogar'), h('code', {}, S.code))),
      h('button', { class: 'btn primary', onclick: shareInvite }, '💌 Invitar a mi pareja (enviar enlace)'),
      section('Avisos'),
      h('button', { class: 'btn ghost', onclick: notifSheet }, '🔔 Notificaciones'),
      section('Casa'),
      h('button', { class: 'btn ghost', onclick: () => { close(); zonesSheet(); } }, '🏠 Zonas de la casa (tareas)'),
      h('button', { class: 'btn ghost', onclick: () => { close(); sectionsSheet(); } }, '🧊 Zonas de la despensa'),
      section('Datos'),
      h('button', { class: 'btn ghost', onclick: () => {
        const { dispositivos, ...data } = S.data;
        const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
        h('a', { href: url, download: `hogar-copia-${ymd(new Date())}.json` }).click();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
      } }, '💾 Descargar copia de seguridad'),
      h('div', { class: 'tag' },
        'Instalar en el móvil: en iPhone (Safari) pulsa Compartir → «Añadir a pantalla de inicio». En Android (Chrome) menú ⋮ → «Instalar aplicación».'),
      S.user && h('button', { class: 'btn ghost', onclick: async () => {
        if (!confirm('¿Cerrar la sesión de Google en este móvil? Tus datos siguen en la nube; al volver a entrar con la misma cuenta lo verás todo.')) return;
        try { await leavePush(); await signOutUser(); } catch { /* nada */ }
        location.reload();
      } }, '🚪 Cerrar sesión de Google'),
      h('button', { class: 'btn danger', onclick: async () => {
        if (!confirm('¿Salir de este hogar en este móvil? Los datos siguen guardados en la nube; podrás volver a entrar con el enlace de invitación.')) return;
        await leavePush(); LS.del('hogar_code'); location.hash = ''; location.reload();
      } }, 'Salir de este hogar'));
  });
}

/* ============================ ESTADO DE CONEXIÓN ============================ */
function onStatus(s) {
  if (s.col && s.state === 'ok') ST.cols[s.col] = s;
  if (s.write) ST.writeError = s.msg;
  else { // cada colección recuerda su error: que otra responda bien no lo borra
    if (s.state === 'error') ST.errors[s.col || '_'] = s.msg || 'error';
    else if (s.state === 'ok') { delete ST.errors[s.col]; delete ST.errors._; }
    ST.error = Object.values(ST.errors)[0] || null;
  }
  paintStatus();
}

function friendlyError(msg) {
  const m = String(msg);
  if (/permission-denied/i.test(m)) return 'Firestore no deja guardar: revisa que has publicado las reglas (paso 2 de la guía) y que has entrado con una de las cuentas de Google permitidas en ellas.';
  if (/not-found/i.test(m)) return 'Ese elemento ya se había borrado en el otro móvil.';
  if (/quota|corrupt/i.test(m)) return 'El almacenamiento de este móvil está lleno o dañado.';
  if (/requires-login/i.test(m)) return 'Hay que volver a entrar con tu cuenta de Google (Ajustes → Cerrar sesión).';
  if (/operation-not-allowed|admin-restricted/i.test(m)) return 'Falta activar el acceso con Google en Firebase → Authentication (paso 3 de la guía).';
  if (/api-key|invalid-api|API key/i.test(m)) return 'La configuración de Firebase en config.js no es correcta.';
  if (/network|unavailable|failed to fetch|import/i.test(m)) return 'No hay conexión con la nube ahora mismo.';
  return 'Problema con la nube: ' + m;
}

function paintStatus() {
  const dot = $('#sync');
  const banner = $('#banner');
  const cols = Object.values(ST.cols);
  const pending = cols.some((c) => c.pending);
  const online = navigator.onLine !== false;
  let cls = 'sync', title = '';
  banner.hidden = true;
  banner.className = 'banner';
  banner.replaceChildren();

  if (!S.store) { dot.className = 'sync'; return; }
  if (ST.writeError) {
    dot.className = 'sync bad'; dot.title = 'Un cambio no se ha guardado';
    banner.className = 'banner bad'; banner.hidden = false;
    banner.append(`Un cambio no se ha guardado. ${friendlyError(ST.writeError)} `,
      h('button', { onclick: () => { ST.writeError = null; paintStatus(); } }, 'Entendido'));
    return;
  }
  if (S.store.mode === 'local') {
    if (cloudReady) {
      cls += ' bad'; title = 'Sin conexión con la nube';
      banner.className = 'banner bad'; banner.hidden = false;
      banner.append(`${ST.error ? friendlyError(ST.error) : 'No se pudo conectar con la nube.'} Mientras, usas un modo local temporal que no se sincroniza. `,
        h('button', { onclick: () => location.reload() }, 'Reintentar'));
    } else {
      title = 'Modo local: solo este móvil';
      banner.hidden = false;
      banner.append('📱 Modo local: los datos solo están en este móvil. Para compartir con tu pareja, sigue la guía para conectar Firebase (gratis).');
    }
  } else if (ST.error) {
    cls += ' bad'; title = 'Error de sincronización';
    banner.className = 'banner bad'; banner.hidden = false;
    banner.append(friendlyError(ST.error));
  } else if (!online) {
    title = 'Sin conexión: se sincronizará al volver';
  } else if (pending || (cols.length && cols.every((c) => c.cache))) {
    cls += ' wait'; title = 'Sincronizando…';
  } else {
    cls += ' ok'; title = 'Sincronizado';
  }
  dot.className = cls;
  dot.title = title;
  dot.setAttribute('aria-label', title);
}
window.addEventListener('online', paintStatus);
window.addEventListener('offline', paintStatus);

/* ============================ ARRANQUE Y RENDER ============================ */
const TABS = {
  inicio: { title: 'Inicio', chrome: () => {}, view: viewInicio },
  calendario: { title: 'Calendario', chrome: chromeCalendario, view: viewCalendario },
  tareas: { title: 'Tareas', chrome: chromeTareas, view: viewTareas },
  compras: { title: 'Compras', chrome: chromeCompras, view: viewCompras },
  menu: { title: 'Menú semanal', chrome: chromeMenu, view: viewMenu },
  recetas: { title: 'Recetas', chrome: chromeRecetas, view: viewRecetas },
  estante: { title: 'Despensa', chrome: chromeEstante, view: viewEstante },
  gastos: { title: 'Gastos', chrome: chromeGastos, view: viewGastos },
};
const isSection = (tab) => tab !== 'inicio' && tab !== 'calendario';

function buildNav() {
  const nav = $('#tabs');
  nav.replaceChildren(
    ...[['inicio', 'Inicio'], ['calendario', 'Calendario'], ['ajustes', 'Ajustes']].map(([id, label]) =>
      h('button', { 'data-tab': id, onclick: () => (id === 'ajustes' ? settingsSheet() : go(id)) }, icon(id), h('span', {}, label))));
}

function setTab(tab) {
  S.tab = tab;
  S.ui.openUrg = null;
  window.scrollTo(0, 0);
  refresh();
}
function go(tab) {
  if (tab === S.tab) { window.scrollTo(0, 0); return; }
  try { history.pushState({ tab }, ''); } catch { /* nada */ }
  setTab(tab);
}
window.addEventListener('popstate', (e) => {
  if (!S.ready) return;
  const top = $('#sheet-root').lastElementChild;
  if (top) { // «atrás» cierra la ventana abierta
    top.querySelector('.sheet-head .icon-btn').click();
    if ($('#sheet-root').children.length) history.pushState({ tab: S.tab, sheet: true }, '');
    return;
  }
  const t = e.state && e.state.tab;
  if (t === S.tab) { history.back(); return; } // entrada sobrante de una ventana ya cerrada
  setTab(TABS[t] ? t : 'inicio');
});

function refresh() { renderChrome(); renderView(); }

/* Botones de acción (añadir, escanear): van en la cabecera, nunca flotando sobre el contenido. */
function paintActions() {
  const box = $('#actions');
  box.replaceChildren();
  const btn = (ic, label, fn, text) => {
    const el = h('button', { class: 'act' + (text ? ' pill' : ''), 'aria-label': label, onclick: fn }, icon(ic));
    if (text) el.append(h('span', {}, text));
    return el;
  };
  if (S.tab === 'calendario') {
    const view = (id, label, ic) => h('button', {
      class: S.ui.calView === id ? 'on' : '', 'aria-label': label, 'aria-pressed': String(S.ui.calView === id),
      onclick: () => { S.ui.calView = id; LS.set('hogar_calview', id); refresh(); if (id === 'agenda') scrollToNow(); },
    }, icon(ic));
    box.append(h('div', { class: 'view-switch' }, view('mes', 'Vista calendario', 'calendario'), view('agenda', 'Vista agenda', 'agenda')),
      btn('plus', 'Añadir evento', () => eventSheet(null)));
  }
  if (S.tab === 'tareas') box.append(btn('plus', 'Añadir tarea', () => taskSheet(null)));
  if (S.tab === 'recetas') box.append(btn('plus', 'Nueva receta', () => recetaForm(null)));
  if (S.tab === 'estante') box.append(btn('buscar', 'Buscar producto', toggleSearch));
  box.hidden = !box.children.length;
}

function renderChrome() {
  const sub = $('#subbar');
  sub.replaceChildren();
  const home = S.tab === 'inicio';
  const now = new Date();
  $('#title').textContent = home ? cap(now.toLocaleDateString('es-ES', { weekday: 'long' }))
    : S.tab === 'calendario' ? parseYmd(S.ui.calDay).toLocaleDateString('es-ES', { month: 'long' }) : TABS[S.tab].title;
  const subEl = $('#subtitle');
  subEl.hidden = !home;
  if (home) subEl.textContent = now.toLocaleDateString('es-ES', { day: 'numeric', month: 'long' });
  $('#btnBack').hidden = !isSection(S.tab);
  document.body.dataset.tab = S.tab;
  const active = isSection(S.tab) ? 'inicio' : S.tab;
  document.querySelectorAll('#tabs button').forEach((b) => { b.classList.toggle('on', b.dataset.tab === active); b.setAttribute('aria-current', b.dataset.tab === active ? 'page' : 'false'); });
  document.title = `${TABS[S.tab].title} · Nuestro hogar`;
  TABS[S.tab].chrome(sub);
  sub.hidden = !sub.children.length;
  paintActions();
}

function renderView() {
  if (!S.ready) return;
  const next = h('div', { class: 'view' });
  TABS[S.tab].view(next);
  const sel = 'button, [tabindex]';
  const at = [...$('#view').querySelectorAll(sel)].indexOf(document.activeElement);
  $('#view').replaceChildren(next);
  if (at >= 0) $('#view').querySelectorAll(sel)[at]?.focus({ preventScroll: true });
}

let rafId = 0;
function scheduleRender() {
  if (rafId) return;
  rafId = requestAnimationFrame(() => { rafId = 0; if (S.tab === 'calendario') renderChrome(); renderView(); });
}

function maybeSeed() {
  if (!S.srv.ajustes) return;
  const main = S.data.ajustes.find((a) => a.id === 'main');
  if (LS.get('hogar_join')) {
    if (!S.srv.zonas) return;
    LS.del('hogar_join');
    if (!main && !S.data.zonas.length && !confirm('No hay ningún hogar con datos para este código. ¿Crear uno nuevo con él?\nCancelar: volver a escribirlo.')) {
      LS.del('hogar_code'); location.reload(); return;
    }
  }
  if (S.srv.zonas && !S.seeding.zonas && !(main && main.seeded) && !S.data.zonas.length) {
    S.seeding.zonas = true;
    DEFAULT_ZONES.forEach((z) => S.store.set('zonas', z.id, { name: z.name, emoji: z.emoji, order: z.order }));
    S.store.set('ajustes', 'main', { seeded: true, comidasDia: main?.comidasDia || 3 });
  }
  const armario = S.srv.secciones && S.data.secciones.find((z) => z.id === 'estante' && z.name === 'Estante');
  if (armario) S.store.update('secciones', armario.id, { name: 'Armario' }); // nombre de fábrica antiguo
  if (S.srv.secciones && !S.seeding.secciones && !(main && main.seededEstante) && !S.data.secciones.length) {
    S.seeding.secciones = true;
    DEFAULT_SECTIONS.forEach((z) => S.store.set('secciones', z.id, { name: z.name, emoji: z.emoji, order: z.order }));
    S.store.set('ajustes', 'main', { seededEstante: true });
  }
}

/* Avance automático de la fecha: al cambiar de día (o al volver a abrir la app) todo se actualiza. */
function tick() {
  const now = new Date();
  const k = ymd(now);
  if (k === S.today) return;
  const prev = S.today;
  S.today = k;
  if (S.ui.followToday) S.ui.date = k;
  if (S.ui.month === prev.slice(0, 7)) S.ui.month = monthKey(now);
  if (S.ui.calDay === prev) S.ui.calDay = k;
  refresh();
}

/* Cada persona se apunta a sí misma para poder asignarle eventos. */
const saveMember = () => S.store.set('miembros', myId(), { name: S.name });

async function start() {
  document.body.classList.remove('onboarding');
  $('#view').replaceChildren();
  buildNav();
  $('#btnBack').onclick = () => go('inicio');
  try { history.replaceState({ tab: 'inicio' }, ''); } catch { /* nada */ }

  S.store = await openStore(S.code, onStatus);
  const add = S.store.add;
  S.store.add = (col, data) => add(col, { by: myId(), ...data });
  S.ready = true;
  paintStatus();
  refresh();

  COLS.forEach((col) => S.store.sub(col, (rows, meta) => {
    S.data[col] = rows;
    if (!meta || !meta.fromCache) S.srv[col] = true;
    if (S.hooks[col]) S.hooks[col]();
    maybeSeed();
    if (col === 'secciones' && S.tab === 'estante' && !document.activeElement?.closest('#subbar')) renderChrome();
    scheduleRender();
  }));

  pushRefresh();
  setInterval(() => { tick(); paintNow(); }, 30000);
  saveMember();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
  window.addEventListener('focus', tick);
}

/* ---------- Entrada con Google ---------- */
const firstName = (u) => String((u && u.name) || '').trim().split(/\s+/)[0].slice(0, 20);

function loginError(e) {
  const c = String((e && (e.code || e.message)) || e);
  if (/popup-closed-by-user|cancelled-popup-request/i.test(c)) return 'Has cerrado la ventana de Google sin entrar. Vuelve a pulsar el botón cuando quieras.';
  if (/popup-blocked/i.test(c)) return 'El navegador ha bloqueado la ventana de Google. Permite las ventanas emergentes para esta web y vuelve a pulsar.';
  if (/unauthorized-domain/i.test(c)) return 'Esta dirección web no está autorizada en Firebase: Authentication → Configuración → Dominios autorizados (paso 7 de la guía).';
  if (/operation-not-allowed|admin-restricted/i.test(c)) return 'Falta activar el acceso con Google en Firebase → Authentication (paso 3 de la guía).';
  if (/network|failed to fetch|import/i.test(c)) return 'No hay conexión. Comprueba internet y vuelve a intentarlo.';
  return 'No se pudo entrar: ' + c;
}

function loginScreen(onDone, firstError) {
  document.body.classList.add('onboarding');
  const err = h('div', { class: 'banner', hidden: !firstError, style: 'margin:0' }, firstError || '');
  const btn = h('button', { class: 'btn primary google', onclick: async () => {
    btn.disabled = true; err.hidden = true;
    try {
      S.user = await signInGoogle();
      if (S.user) return onDone();
    } catch (e) {
      console.error(e);
      err.textContent = loginError(e); err.hidden = false;
    }
    btn.disabled = false;
  } }, h('span', { class: 'g-mark' }, 'G'), 'Entrar con Google');
  $('#view').replaceChildren(h('div', { class: 'welcome' },
    h('div', { class: 'logo-big' }, '🏡'),
    h('h2', {}, 'Nuestro hogar'),
    h('p', {}, 'Entra con tu cuenta de Google para abrir vuestro hogar compartido.'),
    h('div', { class: 'card' }, btn, err,
      h('div', { class: 'tag' }, 'Google solo confirma quién eres (nombre y correo). La app no accede a tus contactos, correos ni archivos.'))));
}

/* ---------- Bienvenida ---------- */
function onboarding(inviteCode) {
  document.body.classList.add('onboarding');
  const root = $('#view');
  const name = h('input', { type: 'text', placeholder: 'Tu nombre', maxLength: 20, autocomplete: 'given-name', value: LS.get('hogar_name') || firstName(S.user) });
  const codeIn = h('input', { type: 'text', placeholder: 'Código del hogar de tu pareja', autocapitalize: 'none', autocomplete: 'off' });
  const codeBox = h('div', { hidden: true }, codeIn);
  const joinBtn = h('button', { class: 'btn primary', hidden: true, id: 'joinBtn', onclick: () => finish(codeIn.value) }, 'Unirme');

  const finish = (code, isNew) => {
    const n = name.value.trim();
    if (!n) { bad(name); return; }
    const c = String(code || '').trim().toLowerCase();
    if (!/^[a-z0-9]{12,40}$/.test(c)) { bad(codeIn); codeBox.hidden = false; joinBtn.hidden = false; toast('El código debe tener 12 o más letras/números'); return; }
    S.name = n; S.code = c;
    LS.set('hogar_name', n); LS.set('hogar_code', c);
    if (!isNew) LS.set('hogar_join', '1');
    start();
  };

  root.replaceChildren(h('div', { class: 'welcome' },
    h('div', { class: 'logo-big' }, '🏡'),
    h('h2', {}, 'Nuestro hogar'),
    h('p', {}, inviteCode ? 'Te han invitado a un hogar compartido. Solo dinos cómo te llamas.' : 'Tareas, compras, menú, recetas, despensa y gastos, compartidos entre vosotros.'),
    h('div', { class: 'card' },
      field('¿Cómo te llamas?', name),
      inviteCode
        ? h('button', { class: 'btn primary', onclick: () => finish(inviteCode) }, 'Entrar al hogar')
        : [
          h('button', { class: 'btn primary', onclick: () => finish(randomCode(), true) }, 'Crear nuestro hogar'),
          h('button', { class: 'btn ghost', onclick: () => { codeBox.hidden = !codeBox.hidden; joinBtn.hidden = codeBox.hidden; if (!codeBox.hidden) codeIn.focus(); } }, 'Ya tengo un código / enlace'),
          codeBox, joinBtn,
        ])));
  codeIn.addEventListener('input', () => {
    const m = codeIn.value.match(/[#&?]h=([A-Za-z0-9]+)/); // admite pegar el enlace completo
    if (m) codeIn.value = m[1];
  });
}

async function boot() {
  try { if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {}); } catch { /* nada */ }

  const m = location.hash.match(/[#&]h=([A-Za-z0-9]{12,40})/);
  let invite = m ? m[1].toLowerCase() : null;
  if (invite) history.replaceState(null, '', location.pathname + location.search);
  try { // si Google redirige la página, el enlace de invitación no se pierde
    if (invite) sessionStorage.setItem('hogar_inv', invite); else invite = sessionStorage.getItem('hogar_inv') || null;
  } catch { /* nada */ }

  if (cloudReady) {
    let fail = '';
    try { S.user = await authState(); } catch (e) { console.error(e); fail = loginError(e); }
    if (!S.user) return loginScreen(() => afterLogin(invite), fail);
  }
  return afterLogin(invite);
}

function afterLogin(invite) {
  try { sessionStorage.removeItem('hogar_inv'); } catch { /* nada */ }
  S.name = LS.get('hogar_name') || '';
  S.code = LS.get('hogar_code') || '';

  if (invite && S.code && invite !== S.code) {
    if (confirm('Este enlace es de otro hogar. ¿Quieres cambiar a ese hogar en este móvil?')) { S.code = ''; LS.del('hogar_code'); }
    else return start();
  }
  if (invite && S.code === invite) return start();
  if (!S.name || !S.code) return onboarding(invite);
  return start();
}

boot();
