// The database keeps one record per thing (a bill, a player, a running game), so only what changed travels.
import type { State } from './types.ts';
import { apply, same, type Change } from './sync.ts';

type Any = any;
export interface Rec { key: string; data: Any /* null when deleted */ }
export type Records = Map<string, Any>;

const LISTS = ['tables', 'games', 'items', 'players', 'bills', 'credit', 'advance', 'sales', 'expenses', 'withdrawals', 'closings', 'played', 'promos', 'promoUses', 'corrections', 'refunds'];
const SHARED = ['users', 'reminders', 'done', 'log', 'review'];
export const keyFor = (list: string, branch: string, id: string) => `${list}|${branch}|${id}`;
const idOf = (x: Any) => x.id ?? x.code;

export function toRecords(s: State): Records {
  const out: Records = new Map();
  for (const list of SHARED) for (const x of (s as Any)[list] ?? []) out.set(keyFor(list, '', idOf(x)), x);
  for (const b of s.branches as Any[]) {
    out.set(keyFor('branches', b.id, b.id), { id: b.id, name: b.name, opening: b.opening, billNo: b.billNo, codeNo: b.codeNo });
    for (const list of LISTS) for (const x of b[list]) out.set(keyFor(list, b.id, idOf(x)), x);
    for (const [tid, session] of Object.entries(b.sessions)) out.set(keyFor('sessions', b.id, tid), session);
  }
  return out;
}

const byName = (a: Any, z: Any) => a.name.localeCompare(z.name, 'en', { numeric: true });
const oldest = (a: Any, z: Any) => (a.ts ?? a.end ?? 0) - (z.ts ?? z.end ?? 0);
const newest = (a: Any, z: Any) => (z.ts ?? z.at) - (a.ts ?? a.at);

export function fromRecords(records: Records): State {
  const s: Any = { v: 1, club: 'Aurizna Snooker Lounge', branches: [], users: [], reminders: [], done: [], log: [], review: [] };
  const branches = new Map<string, Any>(), rows: [string, string, string, Any][] = [];
  for (const [key, data] of records) {
    const [list, branch, id] = key.split('|');
    if (list === 'branches') branches.set(branch, { ...data, sessions: {}, ...Object.fromEntries(LISTS.map(l => [l, []])) });
    else rows.push([list, branch, id, data]);
  }
  for (const [list, branch, id, data] of rows) {
    if (!branch) { if (SHARED.includes(list)) s[list].push(data); }
    else if (branches.has(branch) && (list === 'sessions' || LISTS.includes(list))) list === 'sessions' ? branches.get(branch).sessions[id] = data : branches.get(branch)[list].push(data);
  }
  s.branches = [...branches.values()].sort(byName);
  for (const b of s.branches) {
    for (const l of ['tables', 'games', 'items']) b[l].sort(byName);
    for (const l of LISTS.slice(3)) b[l].sort(oldest);
  }
  s.users.sort(byName); s.done.sort(newest); s.log.sort(newest); s.review.sort(newest);
  return s;
}

/** The records a change reads or writes. The database locks exactly these while saving. */
export function touched(change: Change): string[] {
  const keys = new Set<string>([keyFor('applied', '', change.id)]);
  for (const { path, to } of change.ops) {
    const [top, a, list, b] = path;
    if (top !== 'branches') { keys.add(keyFor(top, '', a.slice(1))); continue; }
    const branch = a.slice(1);
    keys.add(keyFor('branches', branch, branch)); // holds the bill and player-code numbers
    if (path.length === 2 && to) for (const k of toRecords({ branches: [to] } as Any).keys()) keys.add(k);
    else if (list === 'sessions') keys.add(keyFor('sessions', branch, b));
    else if (LISTS.includes(list)) keys.add(keyFor(list, branch, b.slice(1)));
    if (list === 'closings') keys.add(keyFor('lastClose', branch, branch));
  }
  return [...keys];
}

/** Records every phone needs however old they are. Other history is downloaded for recent weeks only. */
export function always(key: string, data: Any) {
  const list = key.split('|')[0];
  if (list === 'bills') return !data || data.status === 'unpaid';
  if (list === 'corrections') return !data || data.status === 'open';
  return !['sales', 'expenses', 'withdrawals', 'closings', 'played', 'promoUses', 'refunds', 'done', 'log'].includes(list);
}

/** Applies one change to just the records it touches. Null means another phone changed them first. */
export function commit(change: Change, read: Records): Rec[] | null {
  if (read.has(keyFor('applied', '', change.id))) return [];
  const before = fromRecords(read), after = apply(before, change);
  if (!after) return null;
  const a = toRecords(before), z = toRecords(after), writes: Rec[] = [];
  for (const [key, data] of z) if (!same(a.get(key), data)) writes.push({ key, data });
  for (const key of a.keys()) if (!z.has(key)) writes.push({ key, data: null });
  // Two phones cannot both close the same day.
  for (const w of [...writes]) {
    const [list, branch] = w.key.split('|');
    if (list !== 'closings' || a.has(w.key)) continue;
    const lock = keyFor('lastClose', branch, branch), last = read.get(lock);
    if (last && last.ts > w.data.ts - 60 * 60e3) return null;
    writes.push({ key: lock, data: { ts: w.data.ts } });
  }
  writes.push({ key: keyFor('applied', '', change.id), data: { ts: Date.now() } });
  return writes;
}
