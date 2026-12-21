// Pega aquí la configuración de tu app web de Firebase (paso 4 de la GUIA).
// Mientras tenga los valores de ejemplo, la app funciona en "modo local" (sin sincronizar).
// Estos valores NO son secretos: la seguridad la dan las reglas de Firestore (firestore.rules).
export const firebaseConfig = {
 apiKey: "AIzaSyAPtRpts26qeyvHn08XDZ2p-JD9sQLvf8w",
  authDomain: "hogardelauraydani.firebaseapp.com",
  projectId: "hogardelauraydani",
  storageBucket: "hogardelauraydani.firebasestorage.app",
  messagingSenderId: "1067640624483",
  appId: "1:1067640624483:web:569f1872d35199445a2f56",
};

// Opcional (paso 7 de la GUIA): clave PÚBLICA VAPID para los avisos diarios en el móvil.
// Se genera con generar-claves.html. Déjala como está si no quieres avisos.
export const vapidPublicKey = "BJAG-zxTK_Zjb1Era1RO2Dt2y4OCg1Lq-IYjbZ0nQeJF8nM6_IMuf3EIrHXfL55eX9CSVIeGGIviKca5go2n7O4";
