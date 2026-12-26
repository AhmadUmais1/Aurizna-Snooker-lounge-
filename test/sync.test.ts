import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../lib/engine.ts';
import { apply, change, same, sync, view, type Link, type Remote } from '../lib/sync.ts';
import type { Branch, State, User } from '../lib/types.ts';

const run = (s: State, fn: (s: State, b: Branch, u: User) => void) => { const n = structuredClone(s); fn(n, n.branches[0], n.users[0]); return n; };
/** A stand-in for the database, with the same "only if nobody saved since" rule. */
function server(start: State) {
  let state = structuredClone(start), version = 1;
  const remote: Remote = {
    async pull(have) { return have === version ? { status: 'same' } : { status: 'ok', version, state: structuredClone(state) }; },
    async push(base, next) { if (base !== version) return { status: 'stale', version, state: structuredClone(state) }; state = structuredClone(next); return { status: 'ok', version: ++version }; },
  };
  return { remote, get state() { return state; } };
}
function phone(start: State, remote: Remote) {
  let link: Link = { code: 'x', version: 1, base: structuredClone(start), queue: [] };
  return {
    get state() { return view(link).state; },
    do(fn: Parameters<typeof run>[1]) { const before = view(link).state, c = change(before, run(before, fn)); link = { ...link, queue: [...link.queue, c] }; },
    sync: () => sync(remote, () => link, l => { link = l; }),
    restart() { link = JSON.parse(JSON.stringify(link)); },
  };
}
const pair = () => { const s = E.seed(), db = server(s); return { db, a: phone(s, db.remote), b: phone(s, db.remote) }; };
const start = (names: string[], tid = 't1') => (_: State, b: Branch) => E.startGame(b, { tid, gid: 'b6', dbl: false, mode: 'single', bestOf: 3, finalSize: 1, names });
const lose = (_: State, b: Branch) => { E.frameLost(b, 't1', 0, 'Owner'); };

test('a game and its frames show on the other phone', async () => {
  const { a, b } = pair();
  a.do(start(['Ali', 'Ahmad'])); for (let i = 0; i < 4; i++) a.do(lose);
  await a.sync(); await b.sync();
  assert.equal(b.state.branches[0].sessions.t1.frames.length, 4);
});
test('a changed employee PIN reaches the other phone', async () => {
  const { a, b } = pair();
  a.do(s => { s.users[1].pin = '9999'; }); await a.sync(); await b.sync();
  assert.equal(b.state.users[1].pin, '9999');
});
test('separate work on both phones is all kept, with unique bill and code numbers', async () => {
  const { a, b, db } = pair();
  for (const [p, t, names] of [[a, 't1', ['Ali', 'Ahmad']], [b, 't2', ['Hamza', 'Bilal']]] as const) {
    p.do(start([...names], t));
    p.do((_, br) => { E.frameLost(br, t, 0, 'Owner'); });
    p.do((_, br, u) => { const [bill] = E.settle(br, t, 'Owner'); E.pay(br, bill.id, 0, 'cash', u); });
  }
  await a.sync(); assert.equal(await b.sync(), 0); await a.sync();
  const br = db.state.branches[0];
  assert.equal(br.bills.length, 2); assert.equal(br.credit.length, 2);
  assert.equal(new Set(br.bills.map(x => x.no)).size, 2);
  assert.equal(new Set(br.players.map(p => p.code.split('-')[1])).size, 4);
  assert.ok(br.credit.every(c => br.bills.some(x => c.note === `Bill ${x.no}` && x.payer === c.pid)));
  assert.ok(same(a.state, b.state));
});
test('a save whose reply is lost is not applied twice', async () => {
  const s = run(E.seed(), (_, b) => { b.items[0].stock = 5; }), db = server(s);
  let lost = true;
  const a = phone(s, { pull: db.remote.pull, push: async (v, st) => { const r = await db.remote.push(v, st); if (lost) { lost = false; throw new Error('No internet'); } return r; } });
  a.do((_, br, u) => E.sell(br, { i0: 2 }, 'cash', u));
  await assert.rejects(a.sync()); assert.equal(await a.sync(), 0);
  assert.equal(db.state.branches[0].items[0].stock, 3); assert.equal(db.state.branches[0].sales.length, 1);
  assert.equal(a.state.branches[0].items[0].stock, 3);
});
test('paying the same bill on both phones takes the money once', async () => {
  const { a, b, db } = pair();
  a.do(start(['Ali', 'Ahmad'])); a.do(lose); a.do((_, br) => { E.settle(br, 't1', 'Owner'); });
  await a.sync(); await b.sync();
  const pay = (_: State, br: Branch, u: User) => E.pay(br, br.bills[0].id, 40, 'cash', u);
  a.do(pay); b.do(pay);
  await a.sync(); assert.equal(await b.sync(), 1);
  assert.equal(db.state.branches[0].credit.length, 1);
  assert.equal(E.creditOf(b.state.branches[0], b.state.branches[0].bills[0].payer), 60);
});
test('canteen stock adds up and never goes below zero', async () => {
  const s = run(E.seed(), (_, b) => { b.items[0].stock = 3; }), db = server(s), a = phone(s, db.remote), b = phone(s, db.remote);
  const sell = (n: number) => (_: State, br: Branch, u: User) => E.sell(br, { i0: n }, 'cash', u);
  a.do(sell(1)); b.do(sell(1)); await a.sync(); await b.sync();
  assert.equal(db.state.branches[0].items[0].stock, 1);
  await a.sync();
  a.do(sell(1)); b.do(sell(1)); await a.sync(); assert.equal(await b.sync(), 1);
  assert.equal(db.state.branches[0].items[0].stock, 0);
});
test('changes made without internet survive an app restart and are sent later', async () => {
  const { a, b } = pair();
  a.do(start(['Ali', 'Ahmad'])); a.do(lose); a.restart();
  b.do(s => { s.users[1].pin = '5555'; }); await b.sync();
  await a.sync(); await b.sync();
  assert.ok(same(a.state, b.state));
  assert.equal(b.state.branches[0].sessions.t1.frames.length, 1);
  assert.equal(a.state.users[1].pin, '5555');
});
test('a change made while saving is not lost', async () => {
  const s = E.seed(), db = server(s);
  let p: ReturnType<typeof phone>, once = true;
  p = phone(s, { pull: db.remote.pull, push: async (v, st) => { const r = await db.remote.push(v, st); if (once) { once = false; p.do(x => { x.users[1].name = 'Umar'; }); } return r; } });
  p.do(x => { x.users[1].pin = '2222'; }); await p.sync();
  assert.equal(db.state.users[1].pin, '2222'); assert.equal(db.state.users[1].name, 'Umar');
});
test('a change keeps newest-first lists in order', () => {
  const s = E.seed();
  const n = run(s, x => { x.log.unshift({ id: 'a', ts: 1, by: 'o', branchId: 'b', text: 'one' }); });
  const m = run(n, x => { x.log.unshift({ id: 'b', ts: 2, by: 'o', branchId: 'b', text: 'two' }); });
  assert.ok(same(apply(n, change(n, m))!.log, m.log));
});
test('editing one record on a single phone is sent', async () => {
  const { a, b, db } = pair();
  a.do(start(['Ali', 'Ahmad'])); a.do(lose); a.do((_, br) => { E.settle(br, 't1', 'Owner'); }); await a.sync();
  a.do((_, br, u) => E.pay(br, br.bills[0].id, 100, 'cash', u)); assert.equal(await a.sync(), 0); await b.sync();
  assert.equal(db.state.branches[0].bills[0].status, 'paid'); assert.equal(b.state.branches[0].bills[0].status, 'paid');
});
