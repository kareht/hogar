// Capa de datos: Firestore (nube, sincronizado entre móviles) o modo local (solo este móvil).
import { firebaseConfig } from './config.js';

const SDK = 'https://www.gstatic.com/firebasejs/12.11.0/';

export const cloudReady = !!(
  firebaseConfig &&
  firebaseConfig.apiKey &&
  firebaseConfig.projectId &&
  !/^(PEGA|TU[-_])/i.test(firebaseConfig.apiKey)
);

const clean = (o) => JSON.parse(JSON.stringify(o)); // quita "undefined" (Firestore no lo admite)

/**
 * Abre el almacén de datos del hogar.
 * onStatus({col, state:'ok'|'error', pending, cache, msg})
 * Devuelve { mode, sub(col, cb), set(col,id,data), add(col,data), del(col,id) }
 */
export async function openStore(code, onStatus) {
  if (cloudReady) {
    try {
      return await cloudStore(code, onStatus);
    } catch (e) {
      console.error('Firebase no disponible', e);
      onStatus({ state: 'error', msg: String((e && (e.code || e.message)) || e) });
    }
  }
  return localStore(onStatus);
}

/* ---------------- CUENTA DE GOOGLE (Firebase Authentication) ---------------- */
let fbPromise = null;
function loadFirebase() {
  if (!fbPromise) {
    fbPromise = (async () => {
      const [{ initializeApp }, authMod, fs] = await Promise.all([
        import(SDK + 'firebase-app.js'),
        import(SDK + 'firebase-auth.js'),
        import(SDK + 'firebase-firestore.js'),
      ]);
      const app = initializeApp(firebaseConfig);
      return { app, auth: authMod.getAuth(app), authMod, fs };
    })();
    fbPromise.catch(() => { fbPromise = null; }); // permite reintentar si falló la red
  }
  return fbPromise;
}
const userInfo = (u) => (u ? { uid: u.uid, email: u.email || '', name: u.displayName || '', photo: u.photoURL || '' } : null);

/** Usuario con sesión iniciada (o null). Solo en modo nube. */
export async function authState() {
  if (!cloudReady) return null;
  const { auth, authMod } = await loadFirebase();
  await authMod.getRedirectResult(auth).catch(() => null); // por si se volvió de una redirección de Google
  await auth.authStateReady();
  return userInfo(auth.currentUser);
}

/** Abre la ventana de Google para elegir cuenta. Devuelve el usuario. */
export async function signInGoogle() {
  const { auth, authMod } = await loadFirebase();
  const provider = new authMod.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const r = await authMod.signInWithPopup(auth, provider);
    return userInfo(r.user);
  } catch (e) {
    // Algunos navegadores no admiten ventanas emergentes: probamos con redirección.
    if (e && /operation-not-supported|web-storage-unsupported/i.test(e.code || '')) {
      await authMod.signInWithRedirect(auth, provider);
      return null;
    }
    throw e;
  }
}

export async function signOutUser() {
  if (!cloudReady) return;
  const { auth } = await loadFirebase();
  await auth.signOut();
}

/* ---------------- NUBE (Firebase) ---------------- */
async function cloudStore(code, onStatus) {
  const { auth, fs, app } = await loadFirebase();

  let db;
  try {
    // Caché en el móvil: la app funciona sin conexión y sincroniza al volver.
    db = fs.initializeFirestore(app, {
      localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }),
    });
  } catch (e) {
    console.warn('Sin caché persistente', e);
    db = fs.getFirestore(app);
  }

  await auth.authStateReady();
  if (!auth.currentUser) throw Object.assign(new Error('Falta iniciar sesión con Google'), { code: 'auth/requires-login' });

  const colRef = (col) => fs.collection(db, 'hogares', code, col);
  const docRef = (col, id) => fs.doc(db, 'hogares', code, col, id);
  const fail = (e, write = true, col) => {
    console.error(e);
    onStatus({ write, col: write ? undefined : col, state: 'error', msg: String((e && (e.code || e.message)) || e) });
  };

  return {
    mode: 'nube',
    sub(col, cb) {
      return fs.onSnapshot(
        colRef(col),
        { includeMetadataChanges: true },
        (snap) => {
          const meta = { fromCache: snap.metadata.fromCache, pending: snap.metadata.hasPendingWrites };
          cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })), meta);
          onStatus({ col, state: 'ok', pending: meta.pending, cache: meta.fromCache });
        },
        (err) => fail(err, false, col)
      );
    },
    set(col, id, data) {
      return fs.setDoc(docRef(col, id), clean(data), { merge: true }).then(() => true, (e) => { fail(e); return false; });
    },
    update(col, id, data) {
      return fs.updateDoc(docRef(col, id), clean(data)).catch((e) => fail(e));
    },
    push(col, id, key, value, extra) { // añade a una lista sin pisar lo que añada el otro móvil
      return fs.updateDoc(docRef(col, id), { ...clean(extra), [key]: fs.arrayUnion(clean(value)) }).catch((e) => fail(e));
    },
    inc(col, id, key, n) {
      return fs.updateDoc(docRef(col, id), { [key]: fs.increment(n) }).catch((e) => fail(e));
    },
    add(col, data) {
      const ref = fs.doc(colRef(col));
      fs.setDoc(ref, clean({ ...data, createdAt: Date.now() })).catch((e) => fail(e));
      return ref.id;
    },
    del(col, id) {
      return fs.deleteDoc(docRef(col, id)).catch((e) => fail(e));
    },
  };
}

/* ---------------- LOCAL (solo este móvil) ---------------- */
function localStore(onStatus) {
  const KEY = 'hogar:local:';
  const subs = {};
  const read = (col) => {
    try { return JSON.parse(localStorage.getItem(KEY + col)) || {}; } catch { return {}; }
  };
  const rows = (col) => Object.entries(read(col)).map(([id, v]) => ({ id, ...v }));
  const emit = (col) => (subs[col] || []).forEach((cb) => cb(rows(col), { fromCache: false, pending: false }));
  const bc = 'BroadcastChannel' in globalThis ? new BroadcastChannel('hogar-local') : null;
  if (bc) bc.onmessage = (e) => emit(e.data);
  const changed = (col) => { emit(col); if (bc) bc.postMessage(col); };
  // Si no se puede leer o escribir, avisa y no sobrescribe.
  const mutate = (col, fn) => {
    try {
      const all = JSON.parse(localStorage.getItem(KEY + col)) || {};
      fn(all);
      localStorage.setItem(KEY + col, JSON.stringify(all));
      changed(col);
    } catch (e) {
      console.error(e);
      onStatus({ write: true, state: 'error', msg: e.name === 'SyntaxError' ? 'corrupt' : String(e.name) });
    }
    return Promise.resolve();
  };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  return {
    mode: 'local',
    sub(col, cb) {
      (subs[col] ||= []).push(cb);
      queueMicrotask(() => {
        cb(rows(col), { fromCache: false, pending: false });
        onStatus({ col, state: 'ok', pending: false, cache: false });
      });
      return () => { subs[col] = subs[col].filter((f) => f !== cb); };
    },
    set(col, id, data) {
      return mutate(col, (all) => { all[id] = { ...(all[id] || {}), ...clean(data) }; });
    },
    update(col, id, data) {
      return mutate(col, (all) => { if (all[id]) Object.assign(all[id], clean(data)); });
    },
    push(col, id, key, value, extra) {
      return mutate(col, (all) => { if (all[id]) Object.assign(all[id], clean(extra), { [key]: [...(all[id][key] || []), clean(value)] }); });
    },
    inc(col, id, key, n) {
      return mutate(col, (all) => { if (all[id]) all[id][key] = (all[id][key] || 0) + n; });
    },
    add(col, data) {
      const id = uid();
      mutate(col, (all) => { all[id] = clean({ ...data, createdAt: Date.now() }); });
      return id;
    },
    del(col, id) {
      return mutate(col, (all) => { delete all[id]; });
    },
  };
}
