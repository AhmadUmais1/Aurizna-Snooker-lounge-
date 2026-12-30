'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { SystemBars, SystemBarsStyle } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { uid, Refused, seed, newBranch } from './engine.ts';
import { syncNotifications } from './notify.ts';
import * as cloud from './cloud.ts';
import * as disk from './disk.ts';
import { flush, receive, view, type Phone } from './outbox.ts';
import { toRecords, type Rec, type Records } from './records.ts';
import { change, same } from './sync.ts';
import { backup } from './backup.ts';
import type { Branch, State, User } from './types.ts';

const KEY = 'aurizna-v1', OLD = 'aurizna-sync', RING = 'aurizna-ring', IDLE = 5 * 60e3, RETRY = 15000;
/** 'off' until this phone is connected to the shared database. */
export interface Shared { status: 'off' | 'ok' | 'offline' | 'error'; waiting: number; note: string; /** History older than this is not on the phone. 0 means all of it is. */ from: number }
export interface Ctx {
  state: State; user: User | null; branch: Branch; all: boolean; dark: boolean; msg: { text: string; bad: boolean } | null;
  signIn(name: string, pin: string): boolean; signOut(): void; pick(id: string): void; toggle(): void;
  say(text: string, bad?: boolean): void;
  /** Runs a change on a copy. A refused rule shows its message and nothing is saved. */
  act(fn: (s: State, b: Branch, u: User) => void, ok?: string): boolean;
  restore(json: string): boolean;
  shared: Shared;
  /** Signs this phone in to the shared database. 'empty' means nothing is uploaded yet. */
  connect(email: string, password: string): Promise<'done' | 'empty' | false>;
  /** First phone only: puts this phone's records into the empty database. */
  upload(): Promise<boolean>;
  forgot(email: string): Promise<void>;
  loadOlder(from: number): Promise<void>;
  /** For an owner who forgot the PIN, proved by the database email and password. */
  resetPin(userId: string, pin: string, email: string, password: string): Promise<boolean>;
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
  const [shared, setShared] = useState<Shared>({ status: 'off', waiting: 0, note: '', from: 0 });
  const phone = useRef<Phone>({ records: new Map(), queue: [] });
  const meta = useRef({ connected: false, cursor: 0, from: 0 });
  const busy = useRef(false), stop = useRef(() => {}), ring = useRef(true), who = useRef('');

  const store = useCallback((records: Rec[], replace = false) => {
    disk.write(records, { ...meta.current, queue: phone.current.queue }, replace).catch(() => say('Could not save on this device', true));
  }, [say]);
  const notify = useCallback((s: State) => syncNotifications(ring.current ? s : { ...s, reminders: [] }), []);
  const show = useCallback((s: State) => {
    const changed = !live.current || !same(live.current.reminders, s.reminders);
    live.current = s; setState(s); if (changed) notify(s);
  }, [notify]);
  const status = useCallback((e?: Error) => {
    if (!meta.current.connected) return setShared({ status: 'off', waiting: 0, note: '', from: 0 });
    setShared({ status: !e ? 'ok' : e instanceof cloud.Offline ? 'offline' : 'error', waiting: phone.current.queue.length, note: e?.message ?? '', from: meta.current.from });
  }, []);

  const send = useCallback(async () => {
    if (!meta.current.connected || busy.current) return;
    busy.current = true;
    try {
      await flush(cloud, phone.current, () => who.current, (writes, clashed) => {
        store(writes); show(view(phone.current));
        if (clashed) say('Another phone changed this first. It is on the owner\'s Needs review list.', true);
      });
      status(navigator.onLine ? undefined : new cloud.Offline('No internet'));
    } catch (e) { status(e as Error); }
    finally { busy.current = false; }
  }, [say, show, status, store]);

  const listen = useCallback(() => {
    stop.current(); stop.current = () => {};
    if (!meta.current.connected) return;
    stop.current = cloud.watch(meta.current.cursor, (records, cursor) => {
      receive(phone.current, records);
      meta.current.cursor = Math.max(meta.current.cursor, cursor);
      if (records.length) { store(records); show(view(phone.current)); }
      status(); void send();
    }, status);
  }, [send, show, status, store]);

  const save = useCallback((s: State) => {
    if (meta.current.connected) {
      const c = change(live.current, s);
      if (c.ops.length) phone.current.queue.push(c);
      store([]); show(view(phone.current));
      setShared(x => ({ ...x, waiting: phone.current.queue.length }));
      void send();
    } else {
      const next = toRecords(s), writes: Rec[] = [];
      for (const [key, data] of next) if (!same(phone.current.records.get(key), data)) writes.push({ key, data });
      for (const key of phone.current.records.keys()) if (!next.has(key)) writes.push({ key, data: null });
      phone.current.records = structuredClone(next);
      store(writes); show(s);
    }
  }, [send, show, store]);

  const replace = useCallback((records: Records) => {
    phone.current = { records, queue: [] };
    store([...records].map(([key, data]) => ({ key, data })), true);
    show(view(phone.current));
  }, [show, store]);

  useEffect(() => {
    // Waiting changes are retried, and listening restarts when the phone wakes or gets internet back.
    const timer = setInterval(() => { if (!document.hidden && phone.current.queue.length) void send(); }, RETRY);
    const wake = () => { if (!document.hidden) { listen(); void send(); } };
    const lost = () => status(new cloud.Offline('No internet'));
    addEventListener('online', wake); addEventListener('offline', lost); document.addEventListener('visibilitychange', wake);
    return () => { clearInterval(timer); removeEventListener('online', wake); removeEventListener('offline', lost); document.removeEventListener('visibilitychange', wake); };
  }, [listen, send, status]);

  useEffect(() => {
    (async () => {
      // Never replace saved records that cannot be read.
      try {
        const [saved, theme, rings] = await Promise.all([disk.load(), Preferences.get({ key: KEY + '-theme' }), Preferences.get({ key: RING })]);
        setDark(theme.value !== 'light'); ring.current = rings.value !== 'no';
        if (saved.meta) {
          meta.current = { connected: saved.meta.connected, cursor: saved.meta.cursor, from: saved.meta.from ?? 0 };
          phone.current = { records: saved.records, queue: saved.meta.queue };
          show(view(phone.current));
        } else {
          // Records kept by earlier versions move to the new storage.
          const [old, linked] = await Promise.all([Preferences.get({ key: KEY }), Preferences.get({ key: OLD })]);
          replace(toRecords(old.value ? JSON.parse(old.value) : linked.value ? JSON.parse(linked.value).base : seed()));
        }
      } catch (e) { console.error(e); setBroken(true); return; }
      status(); listen(); void send();
    })();
    return () => stop.current();
  }, [listen, replace, send, show, status]);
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
    async connect(email, password) {
      try {
        const { empty } = await cloud.signInCloud(email.trim(), password);
        if (empty) return 'empty';
        const r = await cloud.download();
        // One copy of what this phone had, in case the wrong phone was connected.
        await Preferences.set({ key: KEY + '-before-sync', value: JSON.stringify(live.current) });
        meta.current = { connected: true, cursor: r.cursor, from: r.from };
        replace(new Map(r.records.filter(x => x.data !== null).map(x => [x.key, x.data])));
        setUserId(''); status(); listen(); say('Connected. Sign in with your name and PIN.'); return 'done';
      } catch (e) { say((e as Error).message, true); return false; }
    },
    async upload() {
      try {
        const records = toRecords(live.current);
        const cursor = await cloud.upload(records);
        meta.current = { connected: true, cursor, from: 0 };
        replace(records); status(); listen(); say('Uploaded. Now connect the other phones.'); return true;
      } catch (e) { say((e as Error).message, true); return false; }
    },
    async loadOlder(from) {
      try {
        const records = await cloud.older(from, meta.current.from);
        // Anything already here is newer than what was saved back then.
        const missing = records.filter(x => x.data !== null && !phone.current.records.has(x.key));
        meta.current.from = from; receive(phone.current, missing); store(missing); show(view(phone.current)); status();
      } catch (e) { say((e as Error).message, true); }
    },
    async resetPin(userId, pin, email, password) {
      try {
        await cloud.checkOwner(email.trim(), password);
        const next = structuredClone(live.current), u = next.users.find(x => x.id === userId && x.role === 'owner');
        if (!u || !/^\d{4,8}$/.test(pin)) { say('PIN must be 4 to 8 digits', true); return false; }
        u.pin = pin;
        next.log.unshift({ id: uid(), ts: Date.now(), by: u.name, branchId: u.branchId, text: `PIN reset for ${u.name}` });
        who.current = u.name; save(next); say(`New PIN saved for ${u.name}`); return true;
      } catch (e) { say((e as Error).message, true); return false; }
    },
    async forgot(email) {
      try { await cloud.resetPassword(email.trim()); say('If that account exists, a reset link is on its way'); }
      catch (e) { say((e as Error).message, true); }
    },
    disconnect() {
      stop.current(); meta.current = { connected: false, cursor: 0, from: 0 }; phone.current.records = toRecords(live.current); phone.current.queue = [];
      store([...phone.current.records].map(([key, data]) => ({ key, data })), true); void cloud.signOutCloud(); status();
    },
    signIn(name, pin) {
      const u = live.current.users.find(x => x.name.toLowerCase() === name.trim().toLowerCase() && x.pin === pin);
      if (!u) { say('Wrong name or PIN', true); return false; }
      if (!u.active) { say('Your access is paused. Ask the owner.', true); return false; }
      // Reminders ring on the phone only while its last user is an owner.
      who.current = u.name; ring.current = u.role === 'owner'; Preferences.set({ key: RING, value: ring.current ? 'yes' : 'no' }); notify(live.current);
      if (ring.current) backup(live.current);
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
      if (meta.current.connected) { say('Disconnect this phone before restoring a backup', true); return false; }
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
