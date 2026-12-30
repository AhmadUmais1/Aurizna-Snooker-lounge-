// Firebase. These values are meant to ship inside the app; the sign-in and firestore.rules protect the records.
import { deleteApp, initializeApp } from 'firebase/app';
import { indexedDBLocalPersistence, inMemoryPersistence, initializeAuth, sendPasswordResetEmail, signInWithEmailAndPassword, signOut, type Auth } from 'firebase/auth';
import { collection, doc, getDoc, getDocsFromServer, getFirestore, onSnapshot, orderBy, query, runTransaction, serverTimestamp, setDoc, Timestamp, where, writeBatch, type Firestore, type QueryDocumentSnapshot } from 'firebase/firestore';
import { always, commit, touched, type Rec, type Records } from './records.ts';
import type { Change } from './sync.ts';

const CONFIG = {
  apiKey: 'AIzaSyCvQR79BEdlh-lJvMb8cK7kX-dURbWDoXA',
  authDomain: 'aurizna-snooker-lounge.firebaseapp.com',
  projectId: 'aurizna-snooker-lounge',
  storageBucket: 'aurizna-snooker-lounge.firebasestorage.app',
  messagingSenderId: '224119900317',
  appId: '1:224119900317:web:20ec8cae075d0580c76c74',
};
const RECENT = 40 * 864e5;
export class CloudError extends Error {}
export class Offline extends Error {}

let made: { auth: Auth; db: Firestore } | null = null;
function fire() {
  if (made) return made;
  const app = initializeApp(CONFIG);
  return made = { auth: initializeAuth(app, { persistence: indexedDBLocalPersistence }), db: getFirestore(app) };
}
const MESSAGES: Record<string, string> = {
  'auth/invalid-credential': 'Wrong email or password', 'auth/invalid-email': 'That is not an email address',
  'auth/too-many-requests': 'Too many tries. Wait a few minutes.', 'permission-denied': 'The database refused. Check the security rules.',
  'resource-exhausted': 'The free daily limit of the database is used up',
};
export function explain(e: unknown): Error {
  const code = (e as { code?: string }).code ?? '';
  if (code === 'unavailable' || code === 'auth/network-request-failed' || code === 'deadline-exceeded') return new Offline('No internet');
  return new CloudError(MESSAGES[code] ?? `The database did not answer (${code || (e as Error).message})`);
}
const guard = async <T,>(f: () => Promise<T>) => { try { return await f(); } catch (e) { throw explain(e); } };

const ref = (key: string) => key.startsWith('applied|') ? doc(fire().db, 'applied', key.split('|')[2]) : doc(fire().db, 'records', encodeURIComponent(key));
/** `d` is text because the database does not accept lists inside lists. A deleted record stays as an empty one. */
const body = (r: Rec) => ({ c: r.key.split('|')[0], d: r.data === null ? null : JSON.stringify(r.data), k: always(r.key, r.data), u: serverTimestamp() });
const parse = (docs: QueryDocumentSnapshot[]) => {
  const records: Rec[] = []; let cursor = 0;
  for (const x of docs) {
    const v = x.data({ serverTimestamps: 'estimate' });
    records.push({ key: decodeURIComponent(x.id), data: v.d === null ? null : JSON.parse(v.d) });
    cursor = Math.max(cursor, v.u.toMillis());
  }
  return { records, cursor };
};

/** Signs this phone in. The first account to do so owns the database. Says whether it has records yet. */
export const signInCloud = (email: string, password: string) => guard(async () => {
  const { auth, db } = fire();
  const { user } = await signInWithEmailAndPassword(auth, email, password);
  const owner = doc(db, 'club', 'owner');
  try { await setDoc(owner, { uid: user.uid }); } catch { /* already claimed; reading below fails for any other account */ }
  if ((await getDoc(owner)).data()?.uid !== user.uid) throw { code: 'permission-denied' };
  return { empty: !(await getDoc(doc(db, 'club', 'ready'))).exists() };
});
/** Proves someone knows the database login, without changing how this phone is connected. */
export const checkOwner = (email: string, password: string) => guard(async () => {
  const app = initializeApp(CONFIG, 'check-' + Date.now());
  try {
    const auth = initializeAuth(app, { persistence: inMemoryPersistence });
    const { user } = await signInWithEmailAndPassword(auth, email, password);
    if ((await getDoc(doc(getFirestore(app), 'club', 'owner'))).data()?.uid !== user.uid) throw { code: 'permission-denied' };
  } finally { await deleteApp(app); }
});
export const resetPassword = (email: string) => guard(() => sendPasswordResetEmail(fire().auth, email));
export const signOutCloud = () => signOut(fire().auth).catch(() => {});

export const upload = (records: Records) => guard(async () => {
  const all = [...records], { db } = fire();
  for (let i = 0; i < all.length; i += 400) {
    const batch = writeBatch(db);
    for (const [key, data] of all.slice(i, i + 400)) batch.set(ref(key), body({ key, data }));
    await batch.commit();
  }
  const ready = doc(db, 'club', 'ready');
  await setDoc(ready, { at: serverTimestamp() });
  // The database's own clock, so a wrong phone clock cannot hide later changes.
  return ((await getDoc(ready)).data()!.at as Timestamp).toMillis();
});
/** First download: everything still open, plus history saved since `from`. */
export const download = () => guard(async () => {
  const c = collection(fire().db, 'records'), from = Date.now() - RECENT;
  const [open, recent] = await Promise.all([getDocsFromServer(query(c, where('k', '==', true))), getDocsFromServer(query(c, where('u', '>=', Timestamp.fromMillis(from))))]);
  return { ...parse([...open.docs, ...recent.docs]), from };
});
/** History saved between two times, asked for only when an older report is opened. */
export const older = (from: number, to: number) => guard(async () => {
  const c = collection(fire().db, 'records');
  return parse((await getDocsFromServer(query(c, where('u', '>=', Timestamp.fromMillis(from)), where('u', '<', Timestamp.fromMillis(to)), orderBy('u')))).docs).records;
});
/** After that only records saved since `cursor` are sent, as they happen. */
export function watch(cursor: number, on: (records: Rec[], cursor: number) => void, failed: (e: Error) => void) {
  const { auth, db } = fire();
  let stop = () => {}, over = false;
  auth.authStateReady().then(() => {
    if (over) return;
    if (!auth.currentUser) return failed(new CloudError('Signed out of the database. Connect this phone again.'));
    stop = onSnapshot(query(collection(db, 'records'), where('u', '>=', Timestamp.fromMillis(Math.max(0, cursor - 60000)))), s => { if (!s.metadata.fromCache) { const r = parse(s.docChanges().map(x => x.doc)); on(r.records, r.cursor); } }, e => failed(explain(e)));
  });
  return () => { over = true; stop(); };
}
export const save = (change: Change) => guard(() => runTransaction(fire().db, async tx => {
  const keys = touched(change), snaps = await Promise.all(keys.map(k => tx.get(ref(k))));
  const read: Records = new Map();
  snaps.forEach((s, i) => { const v = s.data(); if (v && v.d !== null) read.set(keys[i], keys[i].startsWith('applied|') ? {} : JSON.parse(v.d)); });
  const writes = commit(change, read);
  for (const w of writes ?? []) tx.set(ref(w.key), body(w));
  return writes && writes.filter(w => !w.key.startsWith('applied|'));
}, { maxAttempts: 8 }));
