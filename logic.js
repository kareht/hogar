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

/**
 * Decide si hay que avisar a un dispositivo ahora y con qué texto.
 * dev: { activo, sub, tz, hora, lastSent }  ·  devuelve {day,title,body,tag} o null
 */
export function avisoParaDispositivo(dev, tareas, now = new Date()) {
  if (!dev || dev.activo === false || !dev.sub) return null;
  let wc;
  try { wc = wallClock(dev.tz || 'Europe/Madrid', now); } catch { wc = wallClock('Europe/Madrid', now); }
  const hora = Number.isFinite(dev.hora) ? dev.hora : 20;
  const hoy = ymd(wc);
  if (wc.getHours() < hora || dev.lastSent === hoy) return null;
  const pend = tareas.filter((t) => !t.silenciada && !isDone(t, wc));
  if (!pend.length) return null;
  const nombres = pend.map((t) => t.name);
  const resto = nombres.length > 3 ? ` y ${nombres.length - 3} más` : '';
  return {
    day: hoy,
    title: pend.length === 1 ? '🏡 1 tarea sin hacer' : `🏡 ${pend.length} tareas sin hacer`,
    body: nombres.slice(0, 3).join(', ') + resto,
    tag: 'tareas-diarias',
  };
}
