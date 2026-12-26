'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { SystemBars, SystemBarsStyle } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { Refused, seed, newBranch } from './engine.ts';
import { syncNotifications } from './notify.ts';
import type { Branch, State, User } from './types.ts';

const KEY = 'aurizna-v1', IDLE = 5 * 60e3;
export interface Ctx {
  state: State; user: User | null; branch: Branch; all: boolean; dark: boolean; msg: { text: string; bad: boolean } | null;
  signIn(name: string, pin: string): boolean; signOut(): void; pick(id: string): void; toggle(): void;
  say(text: string, bad?: boolean): void;
  /** Runs a change on a copy. A refused rule shows its message and nothing is saved. */
  act(fn: (s: State, b: Branch, u: User) => void, ok?: string): boolean;
  restore(json: string): boolean;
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
  const save = useCallback((s: State) => {
    live.current = s; setState(s);
    Preferences.set({ key: KEY, value: JSON.stringify(s) }).catch(() => say('Could not save on this device', true));
    syncNotifications(s);
  }, [say]);

  useEffect(() => {
    (async () => {
      const [{ value }, theme] = await Promise.all([Preferences.get({ key: KEY }), Preferences.get({ key: KEY + '-theme' })]);
      setDark(theme.value !== 'light');
      let s: State;
      // Never replace saved records that cannot be read.
      try { s = value ? JSON.parse(value) : seed(); } catch { setBroken(true); return; }
      save(s);
    })();
  }, [save]);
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
    state, user, branch, all, dark, msg, say,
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
