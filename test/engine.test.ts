import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../lib/engine.ts';
import * as R from '../lib/reminders.ts';

const setup = () => { const s = E.seed(); const b = s.branches[0]; b.items.forEach(i => i.stock = 50); return { s, b, other: s.branches[1], owner: s.users[0], emp: s.users[1] }; };
const go = (b: any, names = ['Ahmad', 'Ali'], o: any = {}) => E.startGame(b, { tid: 't1', gid: 'b15', dbl: false, mode: 'single', bestOf: 5, finalSize: 3, names, ...o }, 0);
const lose = (b: any, i: 0 | 1, n = 1) => { let r: any[] = []; for (let k = 0; k < n; k++) r = E.frameLost(b, 't1', i, 'x', k + 1); return r; };
const id = (b: any, n: string) => b.players.find((p: any) => p.name === n).id;

test('single game: each pays own lost frames', () => {
  const { b } = setup(); go(b); lose(b, 0, 3); lose(b, 1);
  assert.deepEqual(E.settle(b, 't1', 'x').map(x => x.final), [450, 150]);
});
test('owner example: 10 and 2, final of 4, Ahmad loses', () => {
  const { b } = setup(); go(b); lose(b, 0, 10); lose(b, 1, 2); E.callFinal(b, 't1', 4);
  const bills = lose(b, 0);
  assert.equal(bills.length, 1); assert.equal(bills[0].qty, 15);
  assert.equal(E.advanceOf(b, id(b, 'Ali'), 'b15', false), 2);
});
test('same final, Ali loses: Ahmad 6, Ali 7', () => {
  const { b } = setup(); go(b); lose(b, 0, 10); lose(b, 1, 2); E.callFinal(b, 't1', 4);
  assert.deepEqual(lose(b, 1).map(x => x.qty), [6, 7]);
});
test('3-3 final at the start: loser pays 4, winner 3 in advance', () => {
  const { b } = setup(); go(b, ['Ahmad', 'Ali'], { mode: 'final' });
  assert.equal(lose(b, 0)[0].qty, 4); assert.equal(E.advanceOf(b, id(b, 'Ali'), 'b15', false), 3);
});
for (const [w, adv] of [[0, 2], [1, 1], [2, 0]]) test(`best of 5 ending 3-${w}: loser pays 5, winner ${adv} advance`, () => {
  const { b } = setup(); go(b, ['Ahmad', 'Ali'], { mode: 'session' });
  lose(b, 1, w); const bills = lose(b, 0, 3);
  assert.deepEqual(bills.map(x => x.qty), [5]);
  assert.equal(E.advanceOf(b, id(b, 'Ali'), 'b15', false), adv);
  assert.equal(b.sessions.t1, undefined);
});
test('doubles costs twice, and each partner owns half of advance', () => {
  const { b } = setup(); go(b, ['Aa', 'Bb', 'Cc', 'Dd'], { dbl: true, mode: 'final', finalSize: 1 });
  assert.equal(lose(b, 0)[0].final, 600);
  assert.equal(E.advanceOf(b, id(b, 'Cc'), 'b15', true), 1); assert.equal(E.advanceOf(b, id(b, 'Dd'), 'b15', true), 1);
});
test('century by minute, split between players', () => {
  const { b } = setup(); E.startGame(b, { tid: 't2', gid: 'cen', dbl: false, mode: 'single', bestOf: 0, finalSize: 0, names: ['Aa', 'Bb', 'Cc'] }, 0);
  const bills = E.endCentury(b, 't2', [0, 1, 2], 'x', 46 * E.MIN);
  assert.equal(E.sum(bills, x => x.final), 368);
});
test('money covers new bill first, then old credit; shortfall goes on credit', () => {
  const { b, owner } = setup(); go(b); lose(b, 0, 8);
  const [bill] = E.settle(b, 't1', 'x');
  b.credit.push({ id: 'o', ts: 0, by: 'x', pid: bill.payer, amount: 500, note: 'old' });
  E.pay(b, bill.id, 1500, 'cash', owner, 10);
  const c = E.counter(b);
  assert.equal(E.creditOf(b, bill.payer), 200); assert.deepEqual([c.snooker, c.old, c.expected], [1200, 300, 1500]);
  assert.throws(() => E.pay(b, bill.id, 1, 'cash', owner), /already paid/);
});
test('employee cannot pass the credit limit', () => {
  const { b, emp } = setup(); go(b); lose(b, 0, 20);
  const [bill] = E.settle(b, 't1', 'x');
  assert.throws(() => E.pay(b, bill.id, 0, 'cash', emp), /Credit limit/);
});
test('advance frames reduce a bill and are used up', () => {
  const { b } = setup(); go(b, ['Ahmad', 'Ali'], { mode: 'final', finalSize: 2 }); lose(b, 0);
  go(b); lose(b, 1, 3); const [bill] = E.settle(b, 't1', 'x');
  E.useAdvance(b, bill.id, 2, 'x'); assert.equal(bill.final, 150); assert.equal(E.advanceOf(b, bill.payer, 'b15', false), 0);
});
test('promo: applied once, bad codes refused, monthly limit kept', () => {
  const { b, owner, emp } = setup(); E.savePromo(b, { code: 'ahmad2134', percent: 10, monthly: 1, expires: 0, owner: '', active: true }, owner);
  go(b); lose(b, 0, 2); const [x] = E.settle(b, 't1', 'x');
  assert.throws(() => E.applyPromo(b, x.id, 'NOPE', emp), /does not exist/);
  E.applyPromo(b, x.id, 'AHMAD2134', emp, 5); assert.equal(x.final, 270); E.pay(b, x.id, 270, 'cash', emp, 6);
  go(b); lose(b, 0); const [y] = E.settle(b, 't1', 'x');
  assert.throws(() => E.applyPromo(b, y.id, 'AHMAD2134', emp, 7), /this month/);
});
test('withdrawal and closing carry the change to the next day', () => {
  const { b, owner, emp } = setup(); b.opening = 2000;
  E.sell(b, { i0: 10 }, 'cash', owner, 1);
  assert.throws(() => E.withdraw(b, 100, '', emp), /owner/);
  assert.throws(() => E.withdraw(b, 9999, '', owner, 2), /Only/);
  E.withdraw(b, 500, 'mid day', owner, 2); assert.equal(E.counter(b).expected, 2100);
  E.closeDay(b, 2000, 1500, owner, 3);
  assert.equal(b.closings[0].expected, 2100); assert.equal(E.counter(b).expected, 500);
});
test('codes go after a day unless something depends on them', () => {
  const { b, owner } = setup(); go(b); lose(b, 0); E.settle(b, 't1', 'x');
  E.closeDay(b, 0, 0, owner, 3 * E.DAY);
  assert.deepEqual(b.players.map(p => p.name), ['Ahmad']); // unpaid bill
});
test('correction lowers a paid bill and refunds cash', () => {
  const { b, owner, emp } = setup(); go(b); lose(b, 0, 2); const [x] = E.settle(b, 't1', 'x'); E.pay(b, x.id, 300, 'cash', emp, 1);
  E.askCorrection(b, x.id, 'one frame only', emp, 2); E.answerCorrection(b, b.corrections[0].id, true, 150, owner, 3);
  assert.equal(E.counter(b).expected, 150); assert.equal(E.stats(b, 0).sales, 150);
});
test('an expense cannot take more cash than the counter holds', () => {
  const { b, owner } = setup();
  assert.throws(() => E.addExpense(b, 'Rent', '', 500, true, owner), /not that much/);
  E.addExpense(b, 'Rent', '', 500, false, owner);
});
test('branches keep their own players', () => {
  const { b, other } = setup(); go(b); assert.equal(other.players.length, 0);
});

const at = (y: number, m: number, d: number, h = 9) => new Date(y, m - 1, d, h).getTime();
test('monthly reminder clamps short months and returns to the 31st', () => {
  const first = at(2027, 1, 31);
  assert.equal(R.occurrence(first, 'monthly', 1), at(2027, 2, 28));
  assert.equal(R.occurrence(first, 'monthly', 2), at(2027, 3, 31));
});
test('done moves a repeating reminder on and removes a one-time one', () => {
  const { s } = setup();
  R.saveReminder(s, { title: 'AC service', note: '', branchId: 'both', first: at(2027, 1, 1), repeat: '3months' }, 0);
  R.saveReminder(s, { title: 'Call painter', note: '', branchId: 'both', first: at(2027, 1, 1), repeat: 'once' }, 0);
  const [a, c] = s.reminders;
  R.snooze(s, a.id, at(2027, 1, 2)); assert.equal(R.alertAt(a), at(2027, 1, 2)); assert.ok(R.isDue(a, at(2027, 1, 1, 10)));
  R.markDone(s, a.id, at(2027, 1, 2)); R.markDone(s, c.id, at(2027, 1, 2));
  assert.equal(s.reminders.length, 1); assert.equal(s.reminders[0].due, at(2027, 4, 1)); assert.equal(s.done.length, 2);
  assert.equal(R.upcoming(s.reminders[0], at(2027, 1, 2)).length, 6);
});
test('a reminder in the past is refused', () => {
  const { s } = setup();
  assert.throws(() => R.saveReminder(s, { title: 'AC', note: '', branchId: 'both', first: 1, repeat: 'once' }, 100), /future/);
});

test('bad names, sizes and dates are refused', () => {
  const s = E.seed(), b = s.branches[0];
  for (const bad of ['', 'A', '12345', '@@@', 'x'.repeat(31)]) assert.throws(() => E.findOrAdd(b, bad));
  for (const good of ['Ali', 'Ali 2', "M. O'Neil", 'علی']) assert.equal(E.findOrAdd(b, good).name, good);
  assert.throws(() => E.startGame(b, { tid: 't1', gid: 'b6', dbl: false, mode: 'session', bestOf: 101, finalSize: 1, names: ['Ali', 'Umar'] }));
  assert.throws(() => E.savePromo(b, { code: 'OLD', percent: 5, monthly: 0, expires: 1000, owner: '', active: true }, s.users[0]));
});

test('the day ends only when closed, however late', () => {
  const b = E.seed().branches[0], owner = E.seed().users[0];
  b.items[0].stock = 50;
  const at = (d: number, h: number) => new Date(2026, 11, d, h).getTime(), date = (d: number) => at(d, 0);
  const sell = (t: number) => E.sell(b, { [b.items[0].id]: 1 }, 'cash', owner, t);
  sell(at(10, 14)); sell(at(11, 1));
  assert.equal(E.today(b, at(11, 1)), date(10));
  assert.equal(E.stats(b, date(10), date(11)).canteen, 2 * b.items[0].price);
  assert.equal(E.forgotten(b, at(11, 1)), undefined);
  assert.equal(E.forgotten(b, at(11, 15)), at(10, 14));
  E.closeDay(b, E.counter(b).expected, 0, owner, at(11, 2));
  assert.equal(E.today(b, at(11, 3)), date(11));
  sell(at(11, 13)); E.closeDay(b, E.counter(b).expected, 0, owner, at(11, 23));
  sell(at(12, 13));
  assert.equal(E.stats(b, date(11), date(12)).canteen, b.items[0].price);
  assert.equal(E.stats(b, date(12), date(13)).canteen, b.items[0].price);
  assert.equal(E.today(b, at(12, 14)), date(12));
});
