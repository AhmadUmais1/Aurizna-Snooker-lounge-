// A phone keeps its own copy of the records and a queue of changes not saved yet. A change that no longer
// fits is never thrown away silently: it goes on the review list, which every owner phone sees.
import { apply, change, type Change } from './sync.ts';
import { fromRecords, type Rec, type Records } from './records.ts';
import { uid, rs } from './engine.ts';
import type { State } from './types.ts';

export interface Database {
  /** Saves one change as a single step. Null when another phone changed the same records first. */
  save(change: Change): Promise<Rec[] | null>;
}
export interface Phone { records: Records; queue: Change[] }

export function view(p: Phone): State {
  let s = fromRecords(p.records);
  for (const c of p.queue) s = apply(s, c) ?? s;
  return s;
}
export function receive(p: Phone, records: Rec[]) {
  for (const x of records) x.data === null ? p.records.delete(x.key) : p.records.set(x.key, x.data);
}
/** Says in words what a dropped change contained, with any money in it. */
export function describe(c: Change) {
  const parts: string[] = [];
  for (const { path, from, to } of c.ops) {
    const list = path[path.length - 2], x = to as any;
    if (path[2] === 'sessions') parts.push(from ? 'a change to a running game' : 'a new game');
    if (!x) continue;
    if (list === 'bills' && x.status === 'paid') parts.push(`bill ${x.no}: ${rs(x.received)} ${x.method}`);
    else if (list === 'bills' && !from) parts.push(`bill ${x.no}: ${rs(x.final)}`);
    else if (list === 'sales') parts.push(`canteen sale ${rs(x.total)} ${x.method}`);
    else if (list === 'expenses') parts.push(`expense ${rs(x.amount)}`);
    else if (list === 'withdrawals') parts.push(`withdrawal ${rs(x.amount)}`);
    else if (list === 'credit' && x.amount < 0) parts.push(`credit received ${rs(-x.amount)}`);
    else if (list === 'closings') parts.push(`day closing, counted ${rs(x.counted)}`);
  }
  return [...new Set(parts)].join(', ') || 'a change to settings';
}
/** Sends the queue, oldest first. `saved` is called after each so the phone can store what happened. */
export async function flush(db: Database, p: Phone, by: () => string, saved: (writes: Rec[], clashed: boolean) => void) {
  while (p.queue.length) {
    const c = p.queue[0], writes = await db.save(c);
    if (writes) receive(p, writes);
    p.queue.shift();
    if (!writes && !c.ops.some(o => o.path[0] === 'review')) {
      const before = view(p), after = structuredClone(before);
      after.review = [{ id: uid(), ts: Date.now(), by: by(), text: describe(c) }, ...(after.review ?? [])];
      p.queue.push(change(before, after));
    }
    saved(writes ?? [], !writes);
  }
}
