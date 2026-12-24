// Lógica pura (sin DOM): la usan la app y el script de avisos diarios (GitHub Actions).

export const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const monthKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
export const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export function parseYmd(s) {
  const [y, m, d] = String(s).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export function addMonths(d, n) {
  const x = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const last = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate();
  x.setDate(Math.min(d.getDate(), last));
  return x;
}
export const mondayOf = (d) => addDays(startOfDay(d), -((d.getDay() + 6) % 7));

/** Clave del periodo en curso (modo "fecha fija"). */
export function periodKey(freq, d = new Date()) {
  switch (freq) {
    case 'diaria': return ymd(d);
    case 'semanal': return 'S' + ymd(mondayOf(d));
    case 'quincenal': return `Q${monthKey(d)}-${d.getDate() <= 15 ? 1 : 2}`;
    case 'mensual': return 'M' + monthKey(d);
    case 'anual': return 'A' + d.getFullYear();
    default: return 'once';
  }
}

/** Modo "desde que la hago": primer día en que vuelve a tocar. */
export function nextDue(freq, doneDay) {
  const d0 = parseYmd(doneDay);
  switch (freq) {
    case 'diaria': return addDays(d0, 1);
    case 'semanal': return addDays(d0, 7);
    case 'quincenal': return addDays(d0, 15);
    case 'mensual': return addMonths(d0, 1);
    case 'anual': return addMonths(d0, 12);
    default: return null;
  }
}

/** Modo "fecha fija": próximo reinicio del calendario. */
export function nextReset(freq, now = new Date()) {
  const t = startOfDay(now);
  switch (freq) {
    case 'diaria': return addDays(t, 1);
    case 'semanal': return addDays(mondayOf(t), 7);
    case 'quincenal': return t.getDate() <= 15 ? new Date(t.getFullYear(), t.getMonth(), 16) : new Date(t.getFullYear(), t.getMonth() + 1, 1);
    case 'mensual': return new Date(t.getFullYear(), t.getMonth() + 1, 1);
    case 'anual': return new Date(t.getFullYear() + 1, 0, 1);
    default: return null;
  }
}

/** ¿Está hecha ahora mismo? modo 'fijo' (por defecto) o 'desde'. */
export function isDone(t, now) {
  now = now instanceof Date ? now : new Date();
  if (!t || !t.doneKey) return false;
  if (t.freq === 'unica') return true;
  if (scheduled(t)) {
    if (!t.doneDay) return false;
    if (t.modo === 'desde') return ymd(now) < ymd(dueAfter(t));
    const last = findOccurrence(t, now, -1);
    return t.doneDay >= (last ? ymd(last) : t.inicio);
  }
  if (t.modo === 'desde' && t.doneDay) {
    const due = nextDue(t.freq, t.doneDay);
    return !!due && startOfDay(now) < due;
  }
  return t.doneKey === periodKey(t.freq, now);
}

/** Fecha en la que una tarea hecha vuelve a estar pendiente (o null). */
export function returnDate(t, now = new Date()) {
  if (!t || t.freq === 'unica') return null;
  if (t.modo === 'desde' && t.doneDay) return nextDue(t.freq, t.doneDay);
  return nextReset(t.freq, now);
}

/** Hora "de pared" de una zona horaria, como Date local (getHours() etc. dan la hora de esa zona). */
export function wallClock(tz, date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const g = (t) => Number(parts.find((p) => p.type === t).value);
  return new Date(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'));
}

/** Fecha y hora escritas en la zona horaria tz, como Date de este móvil. */
export function zonedDate(day, time, tz) {
  const [y, m, d] = String(day).split('-').map(Number);
  const [hh, mm] = String(time || '00:00').split(':').map(Number);
  const utc = Date.UTC(y, m - 1, d, hh, mm);
  let w;
  try { w = wallClock(tz, new Date(utc)); } catch { return new Date(y, m - 1, d, hh, mm); }
  return new Date(utc - (Date.UTC(w.getFullYear(), w.getMonth(), w.getDate(), w.getHours(), w.getMinutes()) - utc));
}

/* ---------- Notificaciones ---------- */
export const NOTIF_DEF = {
  manana: { on: true, hora: '08:00' }, tarde: { on: true, hora: '20:00' },
  servicios: { on: true, hora: '10:00' }, pronto: { on: true, hora: '08:00' },
  tipos: { asignada: true, completada: true, hogar: true, comentarios: true, notas: true, compras: true, eventos: true },
};
export function notifPrefs(saved, oldHora) {
  const out = {};
  for (const [k, v] of Object.entries(NOTIF_DEF)) out[k] = { ...v, ...(saved?.[k] || {}) };
  if (!saved?.tarde && Number.isFinite(oldHora)) out.tarde.hora = `${pad(oldHora)}:00`; // hora elegida en la versión anterior
  return out;
}
/** Día al que corresponde el recordatorio si toca ahora (hasta 6 h después de su hora, por si GitHub se retrasa), o null. */
export function dueSlot(hora, wc) {
  const [h, m] = String(hora).split(':').map(Number);
  let at = new Date(wc.getFullYear(), wc.getMonth(), wc.getDate(), h, m);
  if (at > wc) at = new Date(wc.getFullYear(), wc.getMonth(), wc.getDate() - 1, h, m);
  return wc - at <= 6 * 36e5 ? ymd(at) : null;
}
/** ¿Se cobra este gasto fijo ese día? */
export function paysOn(g, day) {
  if (g.tipo !== 'fijo' || !g.desde || day < g.desde || (g.hasta && day.slice(0, 7) > g.hasta)) return false;
  const a = parseYmd(g.desde);
  const b = parseYmd(day);
  const n = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth();
  const every = { mensual: 1, trimestral: 3, semestral: 6, anual: 12 }[g.periodo] || 1;
  return n % every === 0 && ymd(addMonths(a, n)) === day;
}
const list = (a) => a.slice(0, 3).join(', ') + (a.length > 3 ? ` y ${a.length - 3} más` : '');

/**
 * Mensajes que tocan para un móvil. data: colecciones del hogar (pueden venir filtradas).
 * Devuelve { msgs:[{title,body,tag}], patch } con lo que hay que guardar en el dispositivo.
 */
export function notificaciones(dev, prefs, data, now = new Date()) {
  const out = { msgs: [], patch: {} };
  if (!dev || dev.activo === false || dev.caducada || !dev.sub) return out;
  let wc;
  try { wc = wallClock(dev.tz || 'Europe/Madrid', now); } catch { wc = wallClock('Europe/Madrid', now); }
  const me = dev.miembro;
  const push = (tag, title, body) => out.msgs.push({ tag, title, body });

  const sent = { ...(dev.sent || {}) };
  for (const k of ['manana', 'tarde', 'servicios', 'pronto']) {
    const day = prefs[k].on && dueSlot(prefs[k].hora, wc);
    if (!day || sent[k] === day) continue;
    const pend = (data.tareas || []).filter((t) => !t.silenciada && isPending(t, wc) && (!t.asignada?.length || !me || t.asignada.includes(me)));
    if (k === 'manana' || k === 'tarde') {
      const parts = [];
      if (pend.length) parts.push(`${pend.length} tarea(s): ${list(pend.map((t) => t.name))}`);
      const ev = k === 'manana' ? (data.eventos || []).filter((e) => e.start <= day && e.end >= day && (!me || e.who?.includes(me))) : [];
      if (ev.length) parts.push(`Hoy: ${list(ev.map((e) => e.title))}`);
      if (parts.length) push(k, k === 'manana' ? '☀️ Resumen de la mañana' : '🌙 Resumen de la tarde', parts.join(' · '));
    } else if (k === 'servicios') {
      const pay = (data.gastos || []).filter((g) => paysOn(g, day));
      if (pay.length) push(k, '⚡ Hoy se pagan', list(pay.map((g) => g.concepto)));
    } else {
      const limit = ymd(addDays(parseYmd(day), 3));
      const soon = (data.estante || []).filter((x) => x.caduca && x.caduca <= limit);
      if (soon.length) push(k, '🫙 Conviene usar pronto', list(soon.map((x) => x.nombre)));
    }
    sent[k] = day; // se comprueba una vez: evita releer todo cada 5 minutos
  }
  out.patch.sent = sent;

  // Novedades hechas por otra persona en las últimas 24 h.
  if (!me) return out;
  if (!dev.desdeAt) { out.patch.desdeAt = now.getTime(); return out; }
  const since = Math.max(dev.desdeAt, now.getTime() - 864e5);
  const seen = new Set(dev.notified || []);
  const who = (id) => (data.miembros || []).find((m) => m.id === id)?.name || 'Tu pareja';
  const type = (tipo, items, keyOf, atOf, byOf, title, textOf) => {
    if (!prefs.tipos[tipo]) return;
    const fresh = items.filter((x) => atOf(x) > since && byOf(x) && byOf(x) !== me && !seen.has(keyOf(x)));
    if (!fresh.length) return;
    fresh.forEach((x) => seen.add(keyOf(x)));
    push(tipo, title, `${who(byOf(fresh[0]))}: ${list(fresh.map(textOf))}`);
  };
  const tareas = data.tareas || [];
  type('asignada', tareas.filter((t) => t.asignada?.includes(me)), (t) => `a:${t.id}:${t.assignedAt}`, (t) => t.assignedAt, (t) => t.assignedBy, '📌 Te han asignado una tarea', (t) => t.name);
  const done = (tipo, items, title) => type(tipo, items, (t) => `d:${t.id}:${t.doneAt}`, (t) => t.doneAt, (t) => t.doneById, title, (t) => t.name);
  done('completada', tareas.filter((t) => t.by === me), '✅ Completada una tarea tuya');
  done('hogar', tareas, '🏡 Tarea completada');
  type('comentarios', tareas.filter((t) => t.by === me || t.asignada?.includes(me) || t.comments?.some((c) => c.by === me)),
    (t) => `c:${t.id}:${t.commentedAt}`, (t) => t.commentedAt, (t) => t.comments?.at(-1)?.by, '💬 Comentario en una tarea', (t) => `${t.name}: ${t.comments.at(-1).text}`);
  type('notas', data.notas || [], (n) => `n:${n.id}`, (n) => n.createdAt, (n) => n.by, '📝 Nueva nota', (n) => n.text);
  type('compras', data.compras || [], (c) => `s:${c.id}`, (c) => c.createdAt, (c) => c.by, '🛒 Nuevo en la compra', (c) => c.name);
  type('eventos', (data.eventos || []).filter((e) => e.who?.includes(me)), (e) => `e:${e.id}:${e.assignedAt}`, (e) => e.assignedAt, (e) => e.assignedBy, '📅 Te han asignado un evento', (e) => e.title);
  out.patch.notified = [...seen].slice(-300);
  return out;
}

/** Solo los campos que se han cambiado en el formulario: así no se pisa lo que haya tocado el otro móvil. */
export const changes = (now, before) => Object.fromEntries(Object.entries(now).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(before[k])));

/* ---------- Horarios de tareas (cada N días/semanas/meses/años) ----------
 * Solo para tareas con `inicio`; las antiguas siguen con las funciones de arriba. */
const dayNo = (d) => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
const lastDay = (d) => new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
export const scheduled = (t) => !!t?.inicio && t.freq !== 'unica';

function matches(t, d) {
  const wd = (d.getDay() + 6) % 7; // 0 = lunes
  if (t.freq === 'semanal') return (t.dias?.length ? t.dias : [(parseYmd(t.inicio).getDay() + 6) % 7]).includes(wd);
  if (t.freq === 'mensual') {
    const m = t.mensual || {};
    if (m.modo === 'semana') return wd === m.dow && (m.semana === 5 ? d.getDate() + 7 > lastDay(d) : Math.ceil(d.getDate() / 7) === m.semana);
    return d.getDate() === Math.min(m.dia || parseYmd(t.inicio).getDate(), lastDay(d));
  }
  if (t.freq === 'anual') {
    const a = parseYmd(t.anual || t.inicio);
    return d.getMonth() === a.getMonth() && d.getDate() === Math.min(a.getDate(), lastDay(d));
  }
  return true;
}
const periodNo = (freq, d) => (freq === 'semanal' ? Math.floor(dayNo(mondayOf(d)) / 7)
  : freq === 'mensual' ? d.getFullYear() * 12 + d.getMonth() : freq === 'anual' ? d.getFullYear() : dayNo(d));
const firsts = new Map(); // primera vez de cada horario: se calcula una sola vez
function firstOf(t) {
  const key = JSON.stringify([t.freq, t.inicio, t.dias, t.mensual, t.anual]);
  if (!firsts.has(key)) {
    let d = parseYmd(t.inicio);
    for (let i = 0; i < 800 && !matches(t, d); i++) d = addDays(d, 1);
    firsts.set(key, d);
  }
  return firsts.get(key);
}
/** ¿Toca ese día según el calendario? */
export function occursOn(t, d) {
  if (ymd(d) < t.inicio || !matches(t, d)) return false;
  return (periodNo(t.freq, d) - periodNo(t.freq, firstOf(t))) % (t.cada || 1) === 0;
}
/** Último (step -1) o siguiente (step 1) día que toca, contando desde `from` incluido. */
export function findOccurrence(t, from, step) {
  let d = startOfDay(from);
  if (step > 0 && ymd(d) < t.inicio) d = parseYmd(t.inicio);
  const max = (t.cada || 1) * ({ semanal: 7, mensual: 31, anual: 366 }[t.freq] || 1) + 800;
  for (let i = 0; i < max && (step > 0 || ymd(d) >= t.inicio); i++, d = addDays(d, step)) if (occursOn(t, d)) return d;
  return null;
}
/** Modo «después de hacerla»: día en que vuelve a tocar. */
export function dueAfter(t) {
  if (!t.doneDay) return parseYmd(t.inicio);
  const d = parseYmd(t.doneDay);
  const n = t.cada || 1;
  if (t.freq === 'semanal') return addDays(d, 7 * n);
  if (t.freq === 'mensual') return addMonths(d, n);
  if (t.freq === 'anual') return addMonths(d, 12 * n);
  return addDays(d, n);
}
/** ¿Hay que hacerla ya? (ni hecha, ni todavía sin tocar) */
export function isPending(t, now = new Date()) {
  if (isDone(t, now)) return false;
  const today = ymd(now);
  if (!scheduled(t)) return !t.inicio || today >= t.inicio;
  if (t.modo === 'desde') return today >= ymd(dueAfter(t));
  const last = findOccurrence(t, now, -1);
  if (!last || (t.doneDay && t.doneDay >= ymd(last))) return false;
  return t.perdidos !== false || ymd(last) === today; // sin «días perdidos» solo cuenta el mismo día
}
const DAY_SHORT = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
export function everyLabel(freq, n = 1) {
  const [one, many] = { diaria: ['día', 'días'], semanal: ['semana', 'semanas'], mensual: ['mes', 'meses'], anual: ['año', 'años'] }[freq] || ['día', 'días'];
  return n === 1 ? `Cada ${one}` : `Cada ${n} ${many}`;
}
export const scheduleLabel = (t) => everyLabel(t.freq, t.cada || 1) +
  (t.freq === 'semanal' && t.modo !== 'desde' && t.dias?.length ? ` · ${[...t.dias].sort().map((i) => DAY_SHORT[i]).join(', ')}` : '');

/* ---------- Despensa ---------- */
export const UNIDADES = ['uds', 'paq', 'g', 'kg', 'ml', 'l', 'oz', 'lb'];

export function parseProducto(texto) {
  const t = String(texto || '').trim().replace(/\s+/g, ' ');
  const m = t.match(/^(\d+(?:[.,]\d+)?)\s*(?:(kg|gr|g|ml|lb|l|oz|unidades|unidad|uds|ud|paquetes|paquete|paq)\b\.?)?\s+(?:de )?(.+)$/i);
  if (!m || !(Number(m[1].replace(',', '.')) > 0)) return { nombre: t, cantidad: 1, unidad: 'uds' };
  const u = (m[2] || 'uds').toLowerCase();
  const unidad = u.startsWith('paq') ? 'paq' : u === 'gr' ? 'g' : u.startsWith('ud') || u.startsWith('unidad') ? 'uds' : u;
  return { nombre: m[3], cantidad: Number(m[1].replace(',', '.')), unidad };
}

// Categoría a partir de las etiquetas de Open Food Facts. El orden importa (p. ej. un zumo es bebida, no fruta).
const REGLAS_CAT = [
  ['mascotas', /pet-food|cat-food|dog-food/], ['congelados', /frozen/], ['conservas', /canned/], ['pasta', /pastas|noodles/],
  ['especias', /spices|condiments-and-spices/], ['snacks', /snacks|chocolates|biscuits|candies|crisps/], ['pescado', /fish|seafood/],
  ['carne', /meat|poultr|sausage|hams/], ['lácteos', /dair|milks|yogurts|cheeses/], ['panadería', /bread|bakery|pastries/],
  ['bebida', /beverage|drink|juice|waters|sodas|wines|beers/], ['fruta', /fruits/], ['verdura', /vegetables/],
];
export function categoriaDe(tags) {
  const t = (tags || []).join(' ').replace(/plant-based-foods-and-beverages/g, '');
  return REGLAS_CAT.find(([, r]) => r.test(t))?.[0] || 'otros';
}

// Fecha de caducidad en el texto leído de una etiqueta; si hay varias (envasado y caducidad), la más tardía.
const MESES_ET = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MONTHS_ET = { jan: 1, apr: 4, aug: 8, dec: 12 };
export function parseFecha(texto, hoy = new Date()) {
  const t = String(texto || '').toLowerCase();
  const found = [];
  const add = (y, m, d) => {
    const year = y < 100 ? 2000 + y : y;
    const day = d ?? new Date(year, m, 0).getDate();
    const f = new Date(year, m - 1, day);
    if (f.getMonth() !== m - 1 || f.getDate() !== day) return;
    if (Math.abs(year - hoy.getFullYear()) <= 10 && f >= addDays(hoy, -365)) found.push(ymd(f));
  };
  let resto = t.replace(/\b(20\d\d)-(\d\d)-(\d\d)\b/g, (_, y, m, d) => { add(+y, +m, +d); return ' '; });
  resto = resto.replace(/\b(\d{1,2})\s*[/.\- ]\s*(\d{1,2})\s*[/.\- ]\s*(20\d\d|\d\d)\b/g, (_, d, m, y) => { add(+y, +m, +d); return ' '; });
  resto = resto.replace(/\b(?:(\d{1,2})[\s/.\-]*)?(ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic|jan|apr|aug|dec)[a-z]*[\s/.\-]*(20\d\d|\d\d)\b/g,
    (_, d, mes, y) => { add(+y, MONTHS_ET[mes] || MESES_ET.indexOf(mes) + 1, d ? +d : undefined); return ' '; });
  resto.replace(/\b(0?[1-9]|1[0-2])\s*[/.\-]\s*(20\d\d)\b/g, (_, m, y) => { add(+y, +m); return ' '; });
  return found.sort().pop() || null;
}
