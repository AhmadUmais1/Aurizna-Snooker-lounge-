'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { SystemBars, SystemBarsStyle } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { Refused, seed, newBranch } from './engine.ts';
import { syncNotifications } from './notify.ts';
import { cloud, Offline } from './cloud.ts';
import { change, same, sync, view, type Link } from './sync.ts';
import type { Branch, State, User } from './types.ts';

const KEY = 'aurizna-v1', LINK = 'aurizna-sync', IDLE = 5 * 60e3, EVERY = 4000;
/** 'off' until this phone is connected to the shared database. */
export interface Shared { status: 'off' | 'ok' | 'offline' | 'error'; waiting: number; note: string }
export interface Ctx {
  state: State; user: User | null; branch: Branch; all: boolean; dark: boolean; msg: { text: string; bad: boolean } | null;
  signIn(name: string, pin: string): boolean; signOut(): void; pick(id: string): void; toggle(): void;
  say(text: string, bad?: boolean): void;
  /** Runs a change on a copy. A refused rule shows its message and nothing is saved. */
  act(fn: (s: State, b: Branch, u: User) => void, ok?: string): boolean;
  restore(json: string): boolean;
  shared: Shared;
  /** Downloads the shared records onto this phone, replacing what is on it. */
  join(code: string): Promise<boolean>;
  /** First phone only: uploads this phone's records and sets the club code. */
  upload(code: string): Promise<boolean>;
  disconnect(): void;
}
const C = createContext<Ctx>(null!);
export const useApp = () => useContext(C);

export function Provider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State | null>(null);
  const live = useRef<State>(null!);
  const [userId, setUserId] = useState('');
  const [branchId, setBranch] = useState('');
  const [dark, setDark] = useState(true);
  const [msg, setMsg] = useState<Ctx['msg']>(null);
  const [broken, setBroken] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const say = useCallback((text: string, bad = false) => { clearTimeout(timer.current); setMsg({ text, bad }); timer.current = setTimeout(() => setMsg(null), 4000); }, []);
  const [shared, setShared] = useState<Shared>({ status: 'off', waiting: 0, note: '' });
  const link = useRef<Link | null>(null);
  const busy = useRef(false), again = useRef(false);

  const persist = useCallback(() => {
    const failed = () => say('Could not save on this device', true);
    if (link.current) Preferences.set({ key: LINK, value: JSON.stringify(link.current) }).catch(failed);
    Preferences.set({ key: KEY, value: JSON.stringify(live.current) }).catch(failed);
  }, [say]);
  const show = useCallback((s: State) => {
    const changed = !live.current || !same(live.current.reminders, s.reminders);
    live.current = s; setState(s); if (changed) syncNotifications(s);
  }, []);

  const tick = useCallback(async () => {
    if (!link.current) return;
    if (busy.current) { again.current = true; return; }
    busy.current = true;
    const code = link.current.code, mine = () => link.current?.code === code;
    try {
      do {
        again.current = false;
        let moved = false;
        const dropped = await sync(cloud(code), () => link.current!, l => { if (mine()) { moved = true; link.current = l; } });
        if (!mine()) return;
        if (moved) { show(view(link.current!).state); persist(); }
        if (dropped) say('The other phone changed this first. Please check it and do it again.', true);
      } while (again.current && mine());
      setShared({ status: 'ok', waiting: link.current?.queue.length ?? 0, note: '' });
    } catch (e) {
      if (mine()) setShared({ status: e instanceof Offline ? 'offline' : 'error', waiting: link.current!.queue.length, note: (e as Error).message });
    } finally { busy.current = false; }
  }, [persist, say, show]);

  const save = useCallback((s: State) => {
    if (link.current) {
      const c = change(live.current, s);
      // The database's copy of this change marks itself as applied, so a lost reply cannot apply it twice.
      if (c.ops.length) { link.current = { ...link.current, queue: [...link.current.queue, c] }; s = view(link.current).state; }
      setShared(x => ({ ...x, waiting: link.current!.queue.length }));
    }
    show(s); persist();
    void tick();
  }, [persist, show, tick]);

  useEffect(() => {
    const run = () => { if (!document.hidden) void tick(); };
    const timer = setInterval(run, EVERY);
    addEventListener('online', run); document.addEventListener('visibilitychange', run);
    return () => { clearInterval(timer); removeEventListener('online', run); document.removeEventListener('visibilitychange', run); };
  }, [tick]);

  const replace = useCallback(async (next: Link) => {
    // Keeps one copy of what this phone had, in case the wrong phone was connected.
    await Preferences.set({ key: KEY + '-before-sync', value: JSON.stringify(live.current) });
    link.current = next; show(next.base); persist(); setUserId(''); setShared({ status: 'ok', waiting: 0, note: '' });
  }, [persist, show]);

  useEffect(() => {
    (async () => {
      const [{ value }, theme, linked] = await Promise.all([Preferences.get({ key: KEY }), Preferences.get({ key: KEY + '-theme' }), Preferences.get({ key: LINK })]);
      setDark(theme.value !== 'light');
      let s: State;
      // Never replace saved records that cannot be read.
      try {
        if (linked.value) { link.current = JSON.parse(linked.value) as Link; s = view(link.current).state; setShared({ status: 'ok', waiting: link.current.queue.length, note: '' }); }
        else s = value ? JSON.parse(value) : seed();
      } catch { setBroken(true); return; }
      show(s); persist();
      void tick();
    })();
  }, [persist, show, tick]);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    // Keeps the phone's clock and battery icons readable in both themes.
    SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => {});
  }, [dark]);

  useEffect(() => {
    if (!userId) return;
    let last = Date.now();
    const touch = () => { last = Date.now(); };
    const check = setInterval(() => { if (Date.now() - last > IDLE) { setUserId(''); say('Signed out after 5 minutes without use'); } }, 5000);
    window.addEventListener('pointerdown', touch); window.addEventListener('keydown', touch);
    return () => { clearInterval(check); window.removeEventListener('pointerdown', touch); window.removeEventListener('keydown', touch); };
  }, [userId, say]);

  const user = state?.users.find(u => u.id === userId && u.active) ?? null;
  if (broken) return <div className="center">Saved records on this device could not be read. Nothing was changed. Contact your developer.</div>;
  if (!state) return <div className="center">Loading…</div>;
  const bid = user && user.role !== 'owner' ? user.branchId : branchId;
  const all = bid === 'all';
  const branch = state.branches.find(b => b.id === bid) ?? state.branches[0];

  const value: Ctx = {
    state, user, branch, all, dark, msg, say, shared,
    async join(code) {
      try {
        const r = await cloud(code).pull(0);
        if (r.status === 'empty') { say('No records uploaded yet. On the first phone, sign in as owner and use Settings.', true); return false; }
        await replace({ code, version: r.version!, base: r.state!, queue: [] });
        say('Connected. Sign in with your name and PIN.'); return true;
      } catch (e) { say((e as Error).message, true); return false; }
    },
    async upload(code) {
      try {
        const base = structuredClone(live.current);
        const r = await cloud(code).create(base);
        await replace({ code, version: r.version, base, queue: [] });
        say('Uploaded. Now connect the other phone.'); return true;
      } catch (e) { say((e as Error).message, true); return false; }
    },
    disconnect() {
      link.current = null; setShared({ status: 'off', waiting: 0, note: '' });
      Preferences.remove({ key: LINK }); persist();
    },
    signIn(name, pin) {
      const u = live.current.users.find(x => x.name.toLowerCase() === name.trim().toLowerCase() && x.pin === pin);
      if (!u) { say('Wrong name or PIN', true); return false; }
      if (!u.active) { say('Your access is paused. Ask the owner.', true); return false; }
      setUserId(u.id); setBranch(u.role === 'owner' && live.current.branches.length > 1 ? 'all' : u.branchId); setMsg(null); return true;
    },
    signOut() { setUserId(''); },
    pick: setBranch,
    toggle() { setDark(!dark); Preferences.set({ key: KEY + '-theme', value: dark ? 'light' : 'dark' }); },
    act(fn, ok) {
      const next = structuredClone(live.current);
      const u = next.users.find(x => x.id === userId) ?? next.users[0];
      try { fn(next, next.branches.find(b => b.id === branch.id)!, u); }
      catch (e) { say(e instanceof Refused ? e.message : 'Something went wrong. Nothing was saved.', true); if (!(e instanceof Refused)) console.error(e); return false; }
      save(next); if (ok) say(ok); return true;
    },
    restore(json) {
      try {
        const s = JSON.parse(json) as State;
        if (s.v !== 1 || !Array.isArray(s.branches) || !s.users?.some(u => u.role === 'owner')) throw 0;
        save(s); setUserId(''); say('Backup restored. Sign in again.'); return true;
      } catch { say('That is not an Aurizna backup', true); return false; }
    },
  };
  return <C.Provider value={value}>{children}</C.Provider>;
}
export { newBranch };
