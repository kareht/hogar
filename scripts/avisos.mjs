// Envía los avisos diarios de "tareas sin hacer". Lo ejecuta GitHub Actions cada hora (gratis).
// Lee Firestore con la cuenta de servicio y envía Web Push a los móviles suscritos.
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import webpush from 'web-push';
import { avisoParaDispositivo } from '../logic.js';

const { FIREBASE_SERVICE_ACCOUNT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;

if (!FIREBASE_SERVICE_ACCOUNT || !VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
  console.log('Avisos no configurados (faltan secretos de GitHub). No hay nada que hacer.');
  process.exit(0);
}

initializeApp({ credential: cert(JSON.parse(FIREBASE_SERVICE_ACCOUNT)) });
const db = getFirestore();
webpush.setVapidDetails(VAPID_SUBJECT || 'mailto:hogar@example.com', VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

const now = new Date();
let enviados = 0;
let revisados = 0;

// Los documentos de hogar solo existen como contenedores de subcolecciones: listDocuments() los devuelve igualmente.
const hogares = await db.collection('hogares').listDocuments();
for (const hogar of hogares) {
  const [tareasSnap, devSnap] = await Promise.all([hogar.collection('tareas').get(), hogar.collection('dispositivos').get()]);
  if (devSnap.empty) continue;
  const tareas = tareasSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

  for (const doc of devSnap.docs) {
    revisados++;
    const msg = avisoParaDispositivo(doc.data(), tareas, now);
    if (!msg) continue;
    try {
      await webpush.sendNotification(
        doc.data().sub,
        JSON.stringify({ title: msg.title, body: msg.body, tag: msg.tag }),
        { TTL: 12 * 3600, urgency: 'normal' },
      );
      await doc.ref.update({ lastSent: msg.day });
      enviados++;
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) {
        console.log(`Suscripción caducada, se elimina (${doc.id})`);
        await doc.ref.delete();
      } else {
        console.error(`Fallo enviando a ${doc.id}:`, e.statusCode || '', e.body || e.message);
      }
    }
  }
}
console.log(`Dispositivos revisados: ${revisados} · avisos enviados: ${enviados}`);
