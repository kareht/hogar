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
    const pend = (data.tareas || []).filter((t) => !t.silenciada && !isDone(t, wc) && (!t.asignada?.length || !me || t.asignada.includes(me)));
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
