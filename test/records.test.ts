import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../lib/engine.ts';
import { change, same } from '../lib/sync.ts';
import { commit, fromRecords, toRecords, touched, type Records } from '../lib/records.ts';
import { sync, view, type Database, type Phone } from '../lib/outbox.ts';
import type { Branch, State, User } from '../lib/types.ts';

/** Stand-in for Firebase: reads only the touched records, and counts what travels. */
function database(start: State) {
  const rows = new Map<string, { data: any; u: number }>(); let clock = 1;
  for (const [k, d] of toRecords(start)) rows.set(k, { data: structuredClone(d), u: 1 });
  const traffic = { down: 0, up: 0 };
  const db: Database = {
    async since(cursor) {
      const records = [...rows].filter(([k, r]) => r.u > cursor && !k.startsWith('applied|')).map(([key, r]) => ({ key, data: structuredClone(r.data) }));
      traffic.down += records.length ? JSON.stringify(records).length : 0;
      return { records, cursor: clock };
    },
    async save(c) {
      const read: Records = new Map();
      for (const k of touched(c)) { const r = rows.get(k); if (r && r.data !== null) read.set(k, r.data); }
      const writes = commit(c, read);
      if (!writes) return 'clash';
      clock++;
      for (const w of writes) rows.set(w.key, { data: structuredClone(w.data), u: clock });
      traffic.up += JSON.stringify(writes).length;
      return 'ok';
    },
  };
  return { db, traffic, rows, state: () => fromRecords(new Map([...rows].filter(([k, r]) => r.data !== null && !k.startsWith('applied|')).map(([k, r]) => [k, r.data]))) };
}
const seeded = () => { const s = E.seed(); for (const b of s.branches) b.items.forEach(i => i.stock = 100000); return s; };
const newPhone = (): Phone => ({ records: new Map(), cursor: 0, queue: [], review: [] });
function act(p: Phone, fn: (s: State, b: Branch, u: User) => void, branch = 0) {
  const before = view(p), after = structuredClone(before);
  fn(after, after.branches[branch], after.users.find(u => u.role === 'owner')!);
  p.queue.push(change(before, after));
}
const start = (tid: string, names: string[]) => (_: State, b: Branch) => E.startGame(b, { tid, gid: 'b6', dbl: false, mode: 'single', bestOf: 3, finalSize: 1, names });

test('records rebuild the same state', () => {
  const s = seeded(); E.startGame(s.branches[0], { tid: 't1', gid: 'b6', dbl: false, mode: 'single', bestOf: 3, finalSize: 1, names: ['Ali', 'Umar'] });
  const back = fromRecords(toRecords(s));
  assert.ok(same(toRecords(back), toRecords(s)) && back.branches[0].tables.map(t => t.name).join() === s.branches[0].tables.map(t => t.name).join());
});
test('a payment that no longer fits goes to review instead of vanishing', async () => {
  const d = database(seeded()), a = newPhone(), b = newPhone(); await sync(d.db, a);
  act(a, start('t1', ['Ali', 'Umar'])); await sync(d.db, a); await sync(d.db, b);
  act(b, (_, br, u) => { const [bill] = E.frameLost(br, 't1', 0, 'x').concat(E.settle(br, 't1', 'x')); E.pay(br, bill.id, bill.final, 'cash', u); });
  act(a, (_, br) => { E.frameLost(br, 't1', 1, 'x'); });
  await sync(d.db, a); await sync(d.db, b);
  assert.equal(b.review.length, 1);
});
test('a busy day: 150 games on 6 phones', async () => {
  const d = database(seeded()), phones = Array.from({ length: 6 }, newPhone);
  for (const p of phones) await sync(d.db, p);
  d.traffic.down = d.traffic.up = 0;
  for (let g = 0; g < 150; g++) {
    const p = phones[g % 6], br = g % 2, tid = view(p).branches[br].tables[g % 5].id;
    const all = async () => { for (const x of phones) await sync(d.db, x); };
    act(p, start(tid, [`Player ${g % 40}a`, `Player ${g % 40}b`]), br); await all();
    for (let f = 0; f < 3; f++) { act(p, (_, b) => { E.frameLost(b, tid, (f % 2) as 0 | 1, 'x'); }, br); await all(); }
    act(p, (_, b, u) => { for (const bill of E.settle(b, tid, 'x')) E.pay(b, bill.id, bill.final, 'cash', u); }, br); await all();
    if (g % 2) { act(p, (_, b, u) => E.sell(b, { [b.items[0].id]: 1 }, 'cash', u), br); await all(); }
  }
  const s = d.state();
  assert.equal(phones.reduce((t, p) => t + p.review.length, 0), 0);
  assert.equal(E.sum(s.branches, b => b.played.length), 150);
  assert.equal(E.sum(s.branches, b => b.sales.length), 75);
  assert.ok(phones.every(p => same(toRecords(view(p)), toRecords(s))), 'all six phones match');
  console.log(`# per phone per day: downloads ${(d.traffic.down / 6e6).toFixed(2)} MB, all uploads together ${(d.traffic.up / 1e6).toFixed(2)} MB, records ${d.rows.size}`);
});
