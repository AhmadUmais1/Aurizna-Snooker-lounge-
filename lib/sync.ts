// Keeps two phones on the same records. Every change is kept as a list of small edits, so it can be
// redone on top of what the other phone saved. An edit that no longer fits is dropped as a whole.
import { uid } from './engine.ts';
import type { State } from './types.ts';

export interface Op { path: string[]; from?: unknown; to?: unknown; front?: boolean }
export interface Change { id: string; ops: Op[] }
type Any = any;

/** Order of keys does not matter (the database reorders them), and undefined equals missing. */
export function same(a: Any, b: Any): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every(k => same(a[k], b[k]));
}
const keyOf = (x: Any): string | undefined => x?.id ?? x?.code;
const plain = (x: unknown) => !!x && typeof x === 'object' && !Array.isArray(x);
const keyed = (x: unknown) => Array.isArray(x) && x.every(i => plain(i) && keyOf(i) !== undefined);

/** Whether to compare inside a value, or treat it as one record (a bill or a running game is one record). */
function inside(path: string[]) {
  if (!path.length) return true;
  const last = path[path.length - 1], parent = path[path.length - 2];
  if (['users', 'branches', 'players', 'items', 'tables', 'games', 'bills', 'credit', 'advance', 'sales', 'expenses', 'withdrawals', 'closings', 'played', 'promos', 'promoUses', 'corrections', 'refunds', 'reminders', 'done', 'log', 'sessions', 'perms'].includes(last)) return true;
  return ['users', 'branches', 'players', 'items', 'tables', 'games'].includes(parent);
}

export const change = (a: State, b: State): Change => ({ id: uid(), ops: diff(a, b) });
export function diff(a: unknown, b: unknown, path: string[] = [], out: Op[] = []): Op[] {
  if (same(a, b) || path[0] === 'applied') return out;
  if (inside(path) && keyed(a) && keyed(b)) {
    const A = a as Any[], B = b as Any[];
    for (const x of A) if (!B.some(y => keyOf(y) === keyOf(x))) out.push({ path: [...path, '#' + keyOf(x)], from: x });
    let kept = false;
    const added: Op[] = [];
    B.forEach(y => {
      const x = A.find(i => keyOf(i) === keyOf(y));
      if (x) { kept = true; diff(x, y, [...path, '#' + keyOf(y)], out); }
      else added.push({ path: [...path, '#' + keyOf(y)], to: y, front: !kept && A.length > 0 });
    });
    // Newest-first lists are added to in reverse so they keep their order.
    out.push(...added.filter(o => o.front).reverse(), ...added.filter(o => !o.front));
    return out;
  }
  if (inside(path) && plain(a) && plain(b)) {
    const A = a as Any, B = b as Any;
    for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) diff(A[k], B[k], [...path, k], out);
    return out;
  }
  out.push({ path, from: a, to: b });
  return out;
}

class Clash extends Error {}
const step = (node: Any, k: string) => k.startsWith('#') ? (node as Any[]).find(x => keyOf(x) === k.slice(1)) : node?.[k];

/** Applies one change to a copy. Returns null when the other phone changed the same thing first. */
export function apply(doc: State, change: Change): State | null {
  if (doc.applied?.includes(change.id)) return doc;
  const next = structuredClone(doc) as Any;
  const added: { branch: string; list: string; item: Any }[] = [];
  try {
    for (const op of structuredClone(change.ops)) {
      const last = op.path[op.path.length - 1];
      let node = next;
      for (const k of op.path.slice(0, -1)) { node = step(node, k); if (node === undefined) throw new Clash(); }
      if (last === 'billNo' || last === 'codeNo') continue; // numbered again below
      if (last.startsWith('#')) {
        const list = node as Any[], i = list.findIndex(x => keyOf(x) === last.slice(1));
        if (op.from !== undefined && op.to !== undefined) { // one record edited, such as a bill being paid
          if (i < 0 || !same(list[i], op.from)) throw new Clash();
          list[i] = op.to;
        } else if (op.to === undefined) {
          if (i < 0) continue;
          if (same(list[i], op.from)) list.splice(i, 1);
          else if (op.path[op.path.length - 2] !== 'players') throw new Clash();
        } else if (i >= 0) throw new Clash();
        else {
          const name = op.path[op.path.length - 2];
          // Two phones cannot both close the same day.
          if (name === 'closings' && list.some(c => c.ts > (op.to as Any).ts - 60 * 60e3)) throw new Clash();
          op.front ? list.unshift(op.to) : list.push(op.to);
          if (op.path[0] === 'branches') added.push({ branch: op.path[1], list: name, item: op.to });
        }
        continue;
      }
      const cur = node[last];
      if (last === 'stock') {
        const v = cur + (op.to as number) - (op.from as number);
        if (v < 0) throw new Clash();
        node[last] = v;
      } else if (last === 'seen') node[last] = Math.max(cur, op.to as number);
      else {
        // The same plain value set twice is fine. A running game finished twice is not.
        if (same(cur, op.to) && op.path[op.path.length - 2] !== 'sessions') continue;
        if (!same(cur, op.from)) throw new Clash();
        if (op.to === undefined) delete node[last]; else node[last] = op.to;
      }
    }
    // Bill and player-code numbers must stay unique even when both phones created some.
    for (const a of added) {
      const b = step(next.branches, a.branch);
      if (a.list === 'bills') {
        const old = a.item.no; a.item.no = ++b.billNo;
        if (old !== a.item.no) for (const x of added) if (x.item.note) x.item.note = x.item.note.replace(new RegExp(`([Bb]ill) ${old}\\b`), `$1 ${a.item.no}`);
      }
      if (a.list === 'players') a.item.code = a.item.code.replace(/\d+$/, String(++b.codeNo));
    }
  } catch (e) { if (e instanceof Clash) return null; throw e; }
  next.applied = [...(next.applied ?? []), change.id].slice(-300);
  return next;
}

export interface Remote {
  pull(have: number): Promise<{ status: 'ok' | 'same' | 'empty'; version?: number; state?: State }>;
  push(base: number, state: State): Promise<{ status: 'ok' | 'stale'; version: number; state?: State }>;
}
/** `base` is the last version seen in the database; `queue` holds changes not saved there yet. */
export interface Link { code: string; version: number; base: State; queue: Change[] }

export function view(link: Link): { state: State; queue: Change[]; dropped: number } {
  let state = link.base, dropped = 0;
  const queue: Change[] = [];
  for (const c of link.queue) {
    if (state.applied?.includes(c.id)) continue;
    const next = apply(state, c);
    if (next) { state = next; queue.push(c); } else dropped++;
  }
  return { state, queue, dropped };
}

/**
 * One round with the database. `get` must return the latest link, because changes can be made while waiting.
 * Returns how many local changes had to be dropped.
 */
export async function sync(remote: Remote, get: () => Link, set: (l: Link) => void): Promise<number> {
  let dropped = 0;
  const take = (version: number, base: State) => {
    const v = view({ ...get(), base, version });
    dropped += v.dropped;
    set({ ...get(), base, version, queue: v.queue });
  };
  for (let tries = 0; tries < 5; tries++) {
    const link = get();
    if (!link.queue.length) {
      const r = await remote.pull(link.version);
      if (r.status === 'ok') take(r.version!, r.state!);
      return dropped;
    }
    const v = view(link), sent = new Set(link.queue.map(c => c.id));
    dropped += v.dropped;
    const r = await remote.push(link.version, v.state);
    if (r.status === 'ok') { set({ ...get(), base: v.state, version: r.version, queue: get().queue.filter(c => !sent.has(c.id)) }); if (!get().queue.length) return dropped; }
    else take(r.version, r.state!);
  }
  return dropped;
}
