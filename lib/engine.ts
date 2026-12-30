// Billing rules. Plain functions with no UI, so they can be tested and later run on a server.
import { PERMS } from './types.ts';
import type { Bill, Branch, Session, State, Table, GameType, Who, User, Perm, Promo } from './types.ts';

export const DAY = 864e5, MIN = 6e4;
export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
export const rs = (n: number) => (n < 0 ? '- ' : '') + 'Rs. ' + Math.abs(Math.round(n)).toLocaleString('en-US');
export const sum = <T,>(a: T[], f: (x: T) => number) => a.reduce((t, x) => t + f(x), 0);
export class Refused extends Error {}
export function need(ok: unknown, msg: string): asserts ok { if (!ok) throw new Refused(msg); }
const whole = (n: number, msg = 'Enter a whole amount') => need(Number.isInteger(n) && n >= 0, msg);

export const can = (u: User, p: Perm) => u.role === 'owner' || !!u.perms[p];
export const rateOf = (t: Table, g: GameType, dbl: boolean) => (t.games[g.id]?.rate || g.rate) * (dbl && g.by === 'frame' ? 2 : 1);
export const gamesOn = (b: Branch, t: Table) => b.games.filter(g => !g.off && !t.games[g.id]?.off);
export const player = (b: Branch, id: string) => b.players.find(p => p.id === id);
export const label = (b: Branch, w: Who) => { const p = player(b, w.id); return p ? `${p.name} (${p.code})` : w.name; };
export const side = (b: Branch, s: { teams: Who[][] }, i: number) => s.teams[i].map(w => label(b, w)).join(' & ');

/** Names of people, items, games and branches: 2 to 30 characters with at least one letter or a number plus letter. */
export function validName(text: string, what = 'name') {
  const q = text.trim().replace(/\s+/g, ' ');
  need(q, `Enter the ${what}`);
  need(q.length >= 2 && q.length <= 30, `The ${what} must be 2 to 30 characters`);
  need(/\p{L}/u.test(q) && /^[\p{L}\p{M}\p{N} .'&-]+$/u.test(q), `Use letters and numbers in the ${what}`);
  return q;
}

/** Returns the player for a typed name or code, creating a new one when needed. */
export function findOrAdd(b: Branch, text: string, now = Date.now()): Who {
  const q = text.trim(); need(q, 'Enter every player name');
  const low = q.toLowerCase();
  let p = b.players.find(x => x.code.toLowerCase() === low || `${x.name} (${x.code})`.toLowerCase() === low);
  if (!p) {
    const same = b.players.filter(x => x.name.toLowerCase() === low);
    need(same.length < 2, `There are ${same.length} players called ${q}. Type the code.`);
    p = same[0];
  }
  if (!p) {
    validName(q, 'player name');
    p = { id: uid(), name: q, code: `${q.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'PLAYER'}-${++b.codeNo}`, saved: false, seen: now };
    b.players.push(p);
  }
  p.seen = now;
  return { id: p.id, name: p.name };
}

export interface Start { tid: string; gid: string; dbl: boolean; mode: Session['mode']; bestOf: number; finalSize: number; names: string[] }
export function startGame(b: Branch, o: Start, now = Date.now()) {
  const t = b.tables.find(x => x.id === o.tid), g = b.games.find(x => x.id === o.gid);
  need(t && g && !g.off && !t.games[o.gid]?.off, 'This game is not allowed on this table');
  need(!b.sessions[o.tid], 'This table already has a running game');
  const century = g.by === 'minute', dbl = !century && o.dbl;
  const count = century ? o.names.length : dbl ? 4 : 2;
  need(!century || count >= 2, 'Century needs at least 2 players');
  need(o.names.length >= count && o.names.slice(0, count).every(n => n.trim()), 'Enter every player name');
  const who = o.names.slice(0, count).map(n => findOrAdd(b, n, now));
  need(new Set(who.map(w => w.id)).size === who.length, 'The same player is entered twice');
  const busy = Object.values(b.sessions).flatMap(s => s.teams.flat().map(w => w.id));
  const clash = who.find(w => busy.includes(w.id));
  need(!clash, `${clash?.name} is already playing on another table`);
  const mode = century ? 'single' : o.mode;
  if (mode === 'session') need(Number.isInteger(o.bestOf) && o.bestOf >= 3 && o.bestOf % 2 === 1 && o.bestOf <= 99, 'Best of must be an odd number from 3 to 99');
  if (mode === 'final') need(Number.isInteger(o.finalSize) && o.finalSize >= 1 && o.finalSize <= 99, 'Final size must be 1 to 99');
  const teams = century ? who.map(w => [w]) : dbl ? [who.slice(0, 2), who.slice(2)] : [[who[0]], [who[1]]];
  b.sessions[o.tid] = { tid: o.tid, gid: g.id, gname: g.name, by: g.by, dbl, rate: rateOf(t, g, dbl), min: g.min, mode, bestOf: o.bestOf, finalSize: mode === 'final' ? o.finalSize : 0, teams, tally: [0, 0], frames: [], start: now, frameStart: now };
}

export const minutes = (a: number, z: number) => Math.max(1, Math.ceil((z - a) / MIN));
export const centuryAmount = (s: Session, now = Date.now()) => Math.max(s.min, minutes(s.start, now) * s.rate);
export const runningAmount = (s: Session, now = Date.now()) => s.by === 'minute' ? centuryAmount(s, now) : s.frames.length * s.rate;
/** What each side would owe if side `l` loses a final of size k. Negative means advance frames. */
export const finalResult = (tally: [number, number], k: number, l: 0 | 1): [number, number] =>
  l === 0 ? [tally[0] + k + 1, tally[1] - k] : [tally[0] - k, tally[1] + k + 1];

export function callFinal(b: Branch, tid: string, k: number) {
  const s = b.sessions[tid];
  need(s && s.by === 'frame' && s.mode === 'single', 'A final can be called only in a single game');
  need(Number.isInteger(k) && k >= 1 && k <= 99, 'Final size must be 1 to 99');
  s.mode = 'final'; s.finalSize = k;
}

function addBill(b: Branch, s: Session, who: Who[], qty: number, amount: number, end: number, by: string) {
  const bill: Bill = { id: uid(), no: ++b.billNo, tid: s.tid, tname: b.tables.find(t => t.id === s.tid)!.name, gid: s.gid, gname: s.gname, by: s.by, dbl: s.dbl, rate: s.rate, qty, amount: Math.round(amount), who, payer: who[0].id, start: s.start, end, advUsed: 0, discount: 0, reason: '', promo: '', final: Math.round(amount), status: 'unpaid', received: 0, onCredit: 0, oldPaid: 0, oldBalance: 0, by_: by };
  b.bills.push(bill);
  return bill;
}
function close(b: Branch, s: Session, result: string, by: string, now: number, cancelled = false) {
  const shortest = s.frames.length ? Math.min(...s.frames.map(f => f.end - f.start)) : now - s.start;
  b.played.push({ id: uid(), ts: now, by, tname: b.tables.find(t => t.id === s.tid)!.name, gname: s.gname + (s.dbl ? ' double' : ''), teams: s.teams, frames: s.frames.length, start: s.start, times: s.frames, shortest, result, cancelled });
  delete b.sessions[s.tid];
}

/** Each side pays for its own tally. A negative tally becomes advance frames. */
export function settle(b: Branch, tid: string, by: string, now = Date.now()) {
  const s = b.sessions[tid]; need(s && s.by === 'frame', 'No frame game on this table');
  const bills: Bill[] = [], out: string[] = [];
  const end = s.frames.length ? s.frames[s.frames.length - 1].end : now;
  ([0, 1] as const).forEach(i => {
    const t = s.tally[i];
    if (t > 0) bills.push(addBill(b, s, s.teams[i], t, t * s.rate, end, by));
    if (t < 0) s.teams[i].forEach(w => b.advance.push({ id: uid(), ts: now, by, pid: w.id, gid: s.gid, dbl: s.dbl, n: -t, note: 'Won against ' + side(b, s, 1 - i) }));
    out.push(`${side(b, s, i)} ${t > 0 ? `pays ${t}` : t < 0 ? `gets ${-t} in advance` : 'pays nothing'}`);
  });
  close(b, s, out.join(', '), by, now);
  return bills;
}

/** Records who lost the running frame. Returns bills if that ended the game. */
export function frameLost(b: Branch, tid: string, loser: 0 | 1, by: string, now = Date.now()): Bill[] {
  const s = b.sessions[tid]; need(s && s.by === 'frame', 'No frame game on this table');
  s.frames.push({ start: s.frameStart, end: now, loser, final: s.mode === 'final' ? s.finalSize : 0 });
  s.frameStart = now;
  if (s.mode === 'final') { s.tally = finalResult(s.tally, s.finalSize, loser); return settle(b, tid, by, now); }
  s.tally[loser]++;
  if (s.mode === 'session' && s.tally[loser] === (s.bestOf + 1) / 2) {
    const unplayed = s.bestOf - s.frames.length, w = (1 - loser) as 0 | 1;
    s.tally[loser] = s.bestOf; s.tally[w] = -unplayed;
    return settle(b, tid, by, now);
  }
  return [];
}
export function undoFrame(b: Branch, tid: string) {
  const s = b.sessions[tid]; need(s?.frames.length, 'Nothing to undo');
  const f = s.frames.pop()!; s.tally[f.loser]--; s.frameStart = f.start;
}
/** `payers` are player indexes. One payer takes it all, several split it. */
export function endCentury(b: Branch, tid: string, payers: number[], by: string, now = Date.now()) {
  const s = b.sessions[tid]; need(s && s.by === 'minute', 'No century on this table');
  need(payers.length, 'Choose who pays');
  const amount = centuryAmount(s, now), mins = minutes(s.start, now);
  let rest = amount;
  const bills = payers.map((i, j) => {
    const part = j === payers.length - 1 ? rest : Math.floor(amount / payers.length); rest -= part;
    return addBill(b, s, s.teams[i], mins, part, now, by);
  });
  close(b, s, `${payers.map(i => side(b, s, i)).join(', ')} paid for ${mins} min`, by, now);
  return bills;
}
export function cancelGame(b: Branch, tid: string, reason: string, by: string, now = Date.now()) {
  const s = b.sessions[tid]; need(s, 'No game on this table'); need(reason.trim(), 'Write why it is cancelled');
  close(b, s, 'Cancelled: ' + reason.trim(), by, now, true);
}

export const creditOf = (b: Branch, pid: string) => sum(b.credit.filter(c => c.pid === pid), c => c.amount);
export const advanceOf = (b: Branch, pid: string, gid: string, dbl: boolean) => sum(b.advance.filter(a => a.pid === pid && a.gid === gid && a.dbl === dbl), a => a.n);
/** A doubles advance frame belongs half to each partner. */
const unit = (bill: Bill) => bill.dbl ? bill.rate / 2 : bill.rate;
const afterAdvance = (bill: Bill) => bill.amount - Math.round(bill.advUsed * unit(bill));
const total = (bill: Bill) => { bill.discount = Math.min(bill.discount, Math.max(0, afterAdvance(bill))); bill.final = Math.max(0, afterAdvance(bill) - bill.discount); };
const unpaid = (b: Branch, id: string) => { const bill = b.bills.find(x => x.id === id); need(bill?.status === 'unpaid', 'This bill is already paid'); return bill; };

export function setPayer(b: Branch, billId: string, pid: string) {
  const bill = unpaid(b, billId); need(bill.who.some(w => w.id === pid), 'Not a player on this bill');
  need(!bill.advUsed, 'Advance frames are already used on this bill'); bill.payer = pid;
}
export function useAdvance(b: Branch, billId: string, n: number, by: string, now = Date.now()) {
  const bill = unpaid(b, billId); need(bill.by === 'frame', 'Advance frames cannot be used here');
  const have = advanceOf(b, bill.payer, bill.gid, bill.dbl);
  need(Number.isInteger(n) && n > 0 && n <= have, 'Not that many advance frames');
  need((bill.advUsed + n) * unit(bill) <= bill.amount, 'That is more than this bill');
  bill.advUsed += n; total(bill);
  b.advance.push({ id: uid(), ts: now, by, pid: bill.payer, gid: bill.gid, dbl: bill.dbl, n: -n, note: 'Used on bill ' + bill.no });
}
/** Only one discount fits on a bill; the bigger one stays. */
export function discount(b: Branch, billId: string, amount: number, reason: string, u: User) {
  need(can(u, 'discount'), 'You cannot give discounts');
  const bill = unpaid(b, billId);
  whole(amount); need(amount <= afterAdvance(bill), 'Discount is more than the bill');
  need(!amount || reason.trim(), 'Write the reason');
  bill.discount = amount; bill.reason = reason.trim(); bill.promo = ''; total(bill);
}
const month = (ts: number) => { const d = new Date(ts); return d.getFullYear() * 12 + d.getMonth(); };
export const usesThisMonth = (b: Branch, code: string, now = Date.now()) => b.promoUses.filter(x => x.code === code && month(x.ts) === month(now)).length;
export function applyPromo(b: Branch, billId: string, text: string, u: User, now = Date.now()) {
  need(can(u, 'promo'), 'You cannot apply promo codes');
  const bill = unpaid(b, billId), code = text.trim().toUpperCase();
  const p = b.promos.find(x => x.code === code);
  need(p, 'This code does not exist');
  need(p.active, 'This code is switched off');
  need(!p.expires || now < p.expires, 'This code has expired');
  need(!p.monthly || usesThisMonth(b, code, now) < p.monthly, `Used all ${p.monthly} times this month`);
  const off = Math.round(afterAdvance(bill) * p.percent / 100);
  need(off > bill.discount, 'A bigger discount is already on this bill');
  bill.discount = off; bill.promo = code; bill.reason = `${p.percent}% code ${code}`; total(bill);
}
export function savePromo(b: Branch, p: Promo, u: User) {
  need(u.role === 'owner', 'Only the owner can create codes');
  const code = p.code.trim().toUpperCase();
  need(/^[A-Z0-9]{3,20}$/.test(code), 'Use 3 to 20 letters and numbers for the code');
  need(Number.isInteger(p.percent) && p.percent > 0 && p.percent <= 100, 'Percent must be 1 to 100');
  whole(p.monthly, 'Enter uses per month, or 0 for no limit');
  need(!p.expires || p.expires > Date.now(), 'The last day is already over');
  b.promos = [...b.promos.filter(x => x.code !== code), { ...p, code }];
}

/** Money covers this bill first, then old credit. A shortfall goes on credit. */
export function pay(b: Branch, billId: string, received: number, method: 'cash' | 'online', u: User, now = Date.now()) {
  need(can(u, 'games'), 'You cannot take payments');
  const bill = unpaid(b, billId);
  whole(received);
  const old = Math.max(0, creditOf(b, bill.payer));
  need(received <= bill.final + old, `Too much. Give back ${rs(received - bill.final - old)}`);
  const short = Math.max(0, bill.final - received), oldPaid = Math.max(0, received - bill.final);
  if (short) {
    need(can(u, 'credit'), 'You cannot give credit');
    need(u.role === 'owner' || old + short <= u.limit, `Credit limit is ${rs(u.limit)}. Ask the owner.`);
    b.credit.push({ id: uid(), ts: now, by: u.name, pid: bill.payer, amount: short, note: 'Bill ' + bill.no });
  }
  // the old-credit part travels on the bill (method cash/online), so it is not tagged again here
  if (oldPaid) b.credit.push({ id: uid(), ts: now, by: u.name, pid: bill.payer, amount: -oldPaid, note: 'Paid with bill ' + bill.no });
  if (bill.promo) b.promoUses.push({ id: uid(), ts: now, by: u.name, code: bill.promo, billId: bill.id });
  Object.assign(bill, { status: 'paid', method, received, onCredit: short, oldPaid, oldBalance: old, paidAt: now, by_: u.name });
}
export function receiveCredit(b: Branch, pid: string, amount: number, method: 'cash' | 'online', by: string, now = Date.now()) {
  whole(amount); need(amount > 0 && amount <= creditOf(b, pid), 'Enter an amount up to the balance');
  b.credit.push({ id: uid(), ts: now, by, pid, amount: -amount, method, note: 'Credit received' });
}
export function transferAdvance(b: Branch, from: string, friend: string, gid: string, dbl: boolean, n: number, u: User, now = Date.now()) {
  need(u.role === 'owner', 'The owner must approve this');
  need(Number.isInteger(n) && n > 0 && n <= advanceOf(b, from, gid, dbl), 'Not that many advance frames');
  const to = findOrAdd(b, friend, now); need(to.id !== from, 'Choose a different player');
  b.advance.push({ id: uid(), ts: now, by: u.name, pid: from, gid, dbl, n: -n, note: 'Given to ' + to.name });
  b.advance.push({ id: uid(), ts: now, by: u.name, pid: to.id, gid, dbl, n, note: 'From ' + player(b, from)!.name });
}

export function sell(b: Branch, cart: Record<string, number>, method: 'cash' | 'online', u: User, now = Date.now()) {
  need(can(u, 'canteen'), 'You cannot record canteen sales');
  const lines = Object.entries(cart).filter(([, q]) => q > 0).map(([id, qty]) => {
    const it = b.items.find(i => i.id === id)!; need(qty <= it.stock, `Only ${it.stock} ${it.name} in stock`);
    return { it, name: it.name, qty, price: it.price };
  });
  need(lines.length, 'Add an item first');
  lines.forEach(l => { l.it.stock -= l.qty; });
  b.sales.push({ id: uid(), ts: now, by: u.name, method, total: sum(lines, l => l.qty * l.price), lines: lines.map(({ name, qty, price }) => ({ name, qty, price })) });
}

const lastClose = (b: Branch) => b.closings[b.closings.length - 1];
/** Everything that moved cash in the drawer since the last closing. */
export function counter(b: Branch) {
  const c = lastClose(b), after = (ts?: number) => ts !== undefined && (!c || ts > c.ts);
  const opening = c ? c.left : b.opening;
  const paid = b.bills.filter(x => x.method === 'cash' && after(x.paidAt));
  const snooker = sum(paid, x => x.received - x.oldPaid);
  const old = sum(paid, x => x.oldPaid) + sum(b.credit.filter(x => x.method === 'cash' && x.amount < 0 && after(x.ts)), x => -x.amount);
  const canteen = sum(b.sales.filter(x => x.method === 'cash' && after(x.ts)), x => x.total);
  const expenses = sum(b.expenses.filter(x => x.fromCounter && after(x.ts)), x => x.amount);
  const refunds = sum(b.refunds.filter(x => after(x.ts)), x => x.amount);
  const withdrawals = b.withdrawals.filter(x => after(x.ts));
  const withdrawn = sum(withdrawals, x => x.amount);
  return { opening, snooker, old, canteen, expenses, refunds, withdrawn, withdrawals, expected: opening + snooker + old + canteen - expenses - refunds - withdrawn };
}
export function withdraw(b: Branch, amount: number, note: string, u: User, now = Date.now()) {
  need(u.role === 'owner', 'Only the owner can withdraw cash'); whole(amount);
  const have = counter(b).expected;
  need(amount > 0 && amount <= have, `Only ${rs(have)} is in the counter`);
  b.withdrawals.push({ id: uid(), ts: now, by: u.name, amount, note: note.trim() });
}
export function closeDay(b: Branch, counted: number, taken: number, u: User, now = Date.now()) {
  whole(counted, 'Enter the counted cash'); whole(taken);
  need(!taken || u.role === 'owner', 'Only the owner can withdraw cash');
  need(taken <= counted, 'You cannot take more than the counted cash');
  b.closings.push({ id: uid(), ts: now, by: u.name, expected: counter(b).expected, counted, taken, left: counted - taken });
  purge(b, now);
}
/** Owner takes cash after the employee has already closed. */
export function takeAfterClose(b: Branch, taken: number, u: User) {
  need(u.role === 'owner', 'Only the owner can withdraw cash'); whole(taken);
  const c = lastClose(b); need(c, 'The day is not closed yet');
  need(taken > 0 && taken <= c.left, `Only ${rs(c.left)} was left`);
  c.taken += taken; c.left -= taken;
}

/** Why a player code must be kept, or '' when it can go. */
export function keepReason(b: Branch, pid: string, now = Date.now()) {
  if (player(b, pid)?.saved) return 'saved';
  if (creditOf(b, pid) > 0) return 'has credit';
  if (b.bills.some(x => x.status === 'unpaid' && x.who.some(w => w.id === pid))) return 'unpaid bill';
  if (b.advance.some(a => a.pid === pid && advanceOf(b, pid, a.gid, a.dbl) > 0)) return 'advance frames';
  if (Object.values(b.sessions).some(s => s.teams.flat().some(w => w.id === pid))) return 'playing';
  if (b.promos.some(p => p.owner === pid && p.active && (!p.expires || now < p.expires))) return 'coupon';
  return '';
}
/** At day closing, forget codes not used for a day that nothing depends on. */
export function purge(b: Branch, now = Date.now()) {
  b.players = b.players.filter(p => now - p.seen < DAY || keepReason(b, p.id, now));
}
export function deletePlayer(b: Branch, pid: string, u: User) {
  need(u.role === 'owner', 'Only the owner can delete a code');
  const why = keepReason(b, pid);
  need(!why || why === 'saved', `Cannot delete: ${why}`);
  b.players = b.players.filter(p => p.id !== pid);
}

export function addExpense(b: Branch, category: string, note: string, amount: number, fromCounter: boolean, u: User, now = Date.now()) {
  need(can(u, 'expense'), 'You cannot add expenses'); whole(amount); need(amount > 0, 'Enter the amount');
  need(!fromCounter || amount <= counter(b).expected, 'There is not that much cash in the counter');
  b.expenses.push({ id: uid(), ts: now, by: u.name, category, note: note.trim(), amount, fromCounter });
}
export function askCorrection(b: Branch, billId: string, note: string, u: User, now = Date.now()) {
  need(note.trim(), 'Write what is wrong');
  need(!b.corrections.some(c => c.billId === billId && c.status === 'open'), 'A request is already waiting');
  b.corrections.push({ id: uid(), ts: now, by: u.name, billId, note: note.trim(), status: 'open' });
}
/** Approving sets the right amount. Extra goes on credit; less clears credit first, then is paid back. */
export function answerCorrection(b: Branch, id: string, approve: boolean, amount: number, u: User, now = Date.now()) {
  need(u.role === 'owner', 'Only the owner can answer');
  const c = b.corrections.find(x => x.id === id); need(c?.status === 'open', 'Already answered');
  if (approve) {
    whole(amount); const bill = b.bills.find(x => x.id === c.billId)!;
    const diff = amount - bill.final, note = 'Correction, bill ' + bill.no;
    const clear = diff < 0 ? Math.min(-diff, Math.max(0, creditOf(b, bill.payer))) : 0;
    if (diff > 0) b.credit.push({ id: uid(), ts: now, by: u.name, pid: bill.payer, amount: diff, note });
    if (clear) b.credit.push({ id: uid(), ts: now, by: u.name, pid: bill.payer, amount: -clear, note });
    if (diff < 0 && -diff > clear) b.refunds.push({ id: uid(), ts: now, by: u.name, amount: -diff - clear, note });
    bill.final = amount;
  }
  c.status = approve ? 'approved' : 'rejected';
}

const midnight = (t: number) => new Date(t).setHours(0, 0, 0, 0);
/**
 * A business day runs from one day closing to the next, however late that is, and counts
 * under the date of its first game or sale.
 */
export function days(b: Branch) {
  const closes = b.closings.map(c => c.ts).sort((x, y) => x - y);
  const period = (t: number) => { let lo = 0, hi = closes.length; while (lo < hi) { const m = (lo + hi) >> 1; if (closes[m] < t) lo = m + 1; else hi = m; } return lo; };
  const first: number[] = [], other: number[] = [];
  const note = (into: number[], t: number) => { const i = period(t); if (into[i] === undefined || t < into[i]) into[i] = t; };
  // Only what happened after the previous closing can open a day.
  const began = (start: number, end: number) => note(first, period(start) === period(end) ? start : end);
  b.bills.forEach(x => began(x.start, x.paidAt ?? x.end));
  b.played.forEach(x => began(x.start, x.ts));
  b.sales.forEach(x => note(first, x.ts));
  Object.values(b.sessions).forEach(s => note(first, s.start));
  [b.expenses, b.withdrawals, b.credit].forEach(list => list.forEach(x => note(other, x.ts)));
  const opened = (i: number) => first[i] ?? other[i];
  return {
    /** The date (its midnight) that something at time `t` counts under. */
    of: (t: number, now = Date.now()) => midnight(opened(period(t)) ?? now),
    /** When the day that is still open began, if anything happened in it. */
    openedAt: opened(closes.length) as number | undefined,
    lastClose: closes[closes.length - 1] as number | undefined,
  };
}
/** The date of the day that is open now. */
export const today = (b: Branch, now = Date.now()) => midnight(days(b).openedAt ?? now);
/** Set when a day has been open for more than 24 hours, so it was probably forgotten. */
export function forgotten(b: Branch, now = Date.now()) { const t = days(b).openedAt; return t !== undefined && now - t > DAY ? t : undefined; }

/** `from` and `to` are dates; everything counts under its business day. */
export function stats(b: Branch, from: number, to = Infinity) {
  const d = days(b);
  const inside = (t?: number) => { if (t === undefined) return false; const x = d.of(t); return x >= from && x < to; };
  const bills = b.bills.filter(x => x.status === 'paid' && inside(x.paidAt));
  const sales = sum(bills, x => x.final), expenses = sum(b.expenses.filter(x => inside(x.ts)), x => x.amount);
  return { bills, sales, expenses, profit: sales - expenses,
    canteen: sum(b.sales.filter(x => inside(x.ts)), x => x.total),
    frames: sum(bills.filter(x => x.by === 'frame'), x => x.qty),
    centuries: b.played.filter(p => !p.cancelled && p.gname.startsWith('Century') && inside(p.ts)).length,
    minutes: sum(bills.filter(x => x.by === 'minute'), x => x.qty) };
}
export type Stats = ReturnType<typeof stats>;
export const creditTotal = (b: Branch) => sum(b.players, p => Math.max(0, creditOf(b, p.id)));
/** Things the owner should look at. */
export function alerts(b: Branch, now = Date.now()) {
  const out: string[] = [], recent = (t: number) => now - t < DAY;
  b.closings.filter(c => recent(c.ts) && c.counted < c.expected).forEach(c => out.push(`Cash short by ${rs(c.expected - c.counted)} (${c.by})`));
  const open = b.corrections.filter(c => c.status === 'open').length; if (open) out.push(`${open} correction request(s) waiting`);
  const cancelled = b.played.filter(p => p.cancelled && recent(p.ts)).length; if (cancelled) out.push(`${cancelled} cancelled game(s)`);
  const short = b.played.filter(p => !p.cancelled && recent(p.ts) && p.shortest < 3 * MIN).length; if (short) out.push(`${short} very short game(s)`);
  b.promos.forEach(p => { const n = b.promoUses.filter(x => x.code === p.code && recent(x.ts)).length; if (n >= 5) out.push(`${p.code} used ${n} times today`); });
  return out;
}

export function newBranch(name: string, tables: number): Branch {
  return { id: uid(), name, opening: 0, billNo: 1000, codeNo: 10,
    games: [{ id: 'b6', name: '6 ball', by: 'frame', rate: 100, min: 0 }, { id: 'b10', name: '10 ball', by: 'frame', rate: 120, min: 0 }, { id: 'b15', name: '15 ball', by: 'frame', rate: 150, min: 0 }, { id: 'cen', name: 'Century', by: 'minute', rate: 8, min: 0 }],
    tables: Array.from({ length: tables }, (_, i) => ({ id: 't' + (i + 1), name: 'Table ' + (i + 1), games: {} })),
    items: ([['Tea', 60], ['Cold drink', 120], ['Water', 50], ['Biscuits', 80], ['Chips', 70], ['Juice', 100]] as const).map(([n, p], i) => ({ id: 'i' + i, name: n, price: p, stock: 0 })),
    players: [], sessions: {}, bills: [], credit: [], advance: [], sales: [], expenses: [], withdrawals: [], closings: [], played: [], promos: [], promoUses: [], corrections: [], refunds: [] };
}
export const defaultPerms = () => Object.fromEntries(PERMS.map(p => [p[0], p[2]]));
export function seed(): State {
  const a = newBranch('Branch 1', 6), z = newBranch('Branch 2', 5);
  return { v: 1, club: 'Aurizna Snooker Lounge', branches: [a, z], reminders: [], done: [], log: [], users: [
    { id: 'owner', name: 'Owner', pin: '1234', role: 'owner', branchId: a.id, active: true, perms: {}, limit: 0 },
    { id: 'emp1', name: 'Imran', pin: '1111', role: 'employee', branchId: a.id, active: true, perms: defaultPerms(), limit: 2000 }] };
}
