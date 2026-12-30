// A phone keeps a copy of the records and a queue of its own changes that are not saved yet.
// Only records newer than `cursor` are downloaded. A change that no longer fits is never thrown
// away silently: it goes on the review list for the owner.
import { apply, type Change } from './sync.ts';
import { fromRecords, type Rec, type Records } from './records.ts';
import type { State } from './types.ts';

export interface Database {
  /** Records saved after `cursor`, and the new cursor. */
  since(cursor: number): Promise<{ records: Rec[]; cursor: number }>;
  /** Saves one change as a single step: 'clash' when another phone changed the same records first. */
  save(change: Change): Promise<'ok' | 'clash'>;
}
export interface Phone { records: Records; cursor: number; queue: Change[]; review: Change[] }

export function view(p: Phone): State {
  let s = fromRecords(p.records);
  for (const c of p.queue) s = apply(s, c) ?? s;
  return s;
}
export async function sync(db: Database, p: Phone) {
  const pull = async () => {
    const r = await db.since(p.cursor);
    for (const x of r.records) x.data === null ? p.records.delete(x.key) : p.records.set(x.key, x.data);
    p.cursor = r.cursor;
  };
  while (p.queue.length) {
    const c = p.queue[0];
    if (await db.save(c) === 'clash') p.review.push(c);
    await pull(); // before dropping it from the queue, so the screen never loses the change for a moment
    p.queue.shift();
  }
  await pull();
}
