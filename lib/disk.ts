// The phone's own storage (IndexedDB). Records are written one by one, so saving stays quick as history grows.
import type { Rec, Records } from './records.ts';
import type { Change } from './sync.ts';

export interface Meta { connected: boolean; cursor: number; from: number; queue: Change[] }
let db: Promise<IDBDatabase> | null = null;
const open = () => db ??= new Promise((ok, no) => {
  const r = indexedDB.open('aurizna', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('records'); r.result.createObjectStore('meta'); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const done = (t: IDBTransaction) => new Promise<void>((ok, no) => { t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error); });
const result = <T,>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

export async function load(): Promise<{ records: Records; meta?: Meta }> {
  const t = (await open()).transaction(['records', 'meta']), store = t.objectStore('records');
  const [keys, values, meta] = await Promise.all([result(store.getAllKeys()), result(store.getAll()), result(t.objectStore('meta').get('meta'))]);
  return { records: new Map(keys.map((k, i) => [k as string, values[i]])), meta };
}
/** Records and the queue are written in one step, so they never disagree. */
export async function write(records: Rec[], meta: Meta, replace = false) {
  const t = (await open()).transaction(['records', 'meta'], 'readwrite'), store = t.objectStore('records');
  if (replace) store.clear();
  for (const r of records) r.data === null ? store.delete(r.key) : store.put(r.data, r.key);
  t.objectStore('meta').put(meta, 'meta');
  await done(t);
}
