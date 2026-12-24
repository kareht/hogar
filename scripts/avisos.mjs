// Envía recordatorios y novedades. Lo ejecuta GitHub Actions cada 5 minutos (gratis en repositorio público).
// Lee Firestore con la cuenta de servicio y envía Web Push a los móviles suscritos.
import { isDeepStrictEqual } from 'node:util';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import webpush from 'web-push';
import { notificaciones, notifPrefs, dueSlot, wallClock } from '../logic.js';

const { FIREBASE_SERVICE_ACCOUNT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;

if (!FIREBASE_SERVICE_ACCOUNT || !VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
  console.log('Avisos no configurados (faltan secretos de GitHub).');
  // Sin ningún secreto es normal; con solo algunos es un error.
  process.exit(FIREBASE_SERVICE_ACCOUNT || VAPID_PUBLIC_KEY || VAPID_PRIVATE_KEY ? 1 : 0);
}

let account;
try { account = JSON.parse(FIREBASE_SERVICE_ACCOUNT); } catch {
  console.error('FIREBASE_SERVICE_ACCOUNT no es un JSON válido'); // sin imprimir su contenido
  process.exit(1);
}
initializeApp({ credential: cert(account) });
const db = getFirestore();
webpush.setVapidDetails(VAPID_SUBJECT || 'mailto:hogar@example.com', VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

const now = new Date();
const since = now.getTime() - 864e5;
let enviados = 0;
let revisados = 0;

const docs = async (q) => (await q.get()).docs.map((d) => ({ id: d.id, ...d.data() }));

const hogares = await db.collection('hogares').listDocuments();
for (const hogar of hogares) {
  const devSnap = await hogar.collection('dispositivos').get();
  if (devSnap.empty) continue;
  const col = (name) => hogar.collection(name);
  const saved = await docs(col('notif'));
  const devs = devSnap.docs.filter((d) => !d.data().caducada).map((doc) => {
    const dev = doc.data();
    return { doc, dev, prefs: notifPrefs(saved.find((p) => p.id === dev.miembro), dev.hora) };
  });
  // Para no agotar la cuota gratuita: colecciones enteras solo si toca algún recordatorio; si no, solo lo reciente.
  const due = new Set();
  for (const { dev, prefs } of devs) {
    let wc;
    try { wc = wallClock(dev.tz || 'Europe/Madrid', now); } catch { wc = wallClock('Europe/Madrid', now); }
    for (const k of ['manana', 'tarde', 'servicios', 'pronto']) {
      const day = prefs[k].on && dueSlot(prefs[k].hora, wc);
      if (day && dev.sent?.[k] !== day) due.add(k);
    }
  }
  const summary = due.has('manana') || due.has('tarde');
  const recent = async (name, ...fields) => {
    const all = await Promise.all(fields.map((f) => docs(col(name).where(f, '>', since))));
    return [...new Map(all.flat().map((x) => [x.id, x])).values()];
  };
  const data = {
    tareas: summary ? await docs(col('tareas')) : await recent('tareas', 'assignedAt', 'doneAt', 'commentedAt'),
    eventos: due.has('manana') ? await docs(col('eventos')) : await recent('eventos', 'assignedAt'),
    gastos: due.has('servicios') ? await docs(col('gastos')) : [],
    estante: due.has('pronto') ? await docs(col('estante')) : [],
    compras: await recent('compras', 'createdAt'),
    notas: await recent('notas', 'createdAt'),
    miembros: await docs(col('miembros')),
  };

  for (const { doc, dev, prefs } of devs) {
    revisados++;
    const { msgs, patch } = notificaciones(dev, prefs, data, now);
    try {
      for (const m of msgs) {
        await webpush.sendNotification(dev.sub, JSON.stringify(m), { TTL: 12 * 3600, urgency: 'normal' });
        enviados++;
      }
      // Solo se escribe si algo cambió (ahorra cuota).
      if (Object.entries(patch).some(([k, v]) => !isDeepStrictEqual(v, dev[k]))) await doc.ref.update(patch);
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) {
        console.log(`Suscripción caducada, se marca (${doc.id})`);
        await doc.ref.update({ caducada: true }); // la app la renueva al abrirse
      } else {
        process.exitCode = 1;
        console.error(`Fallo enviando a ${doc.id}:`, e.statusCode || '', e.body || e.message);
      }
    }
  }
}
console.log(`Dispositivos revisados: ${revisados} · avisos enviados: ${enviados}`);
