'use client';
import { Preferences } from '@capacitor/preferences';
import { useCallback, useEffect, useRef, useState } from 'react';
import { App as Native } from '@capacitor/app';
import { useApp } from '../lib/store.tsx';
import * as E from '../lib/engine.ts';
import { can } from '../lib/engine.ts';
import { native, onNotification } from '../lib/notify.ts';
import { isDue, markDone, snooze } from '../lib/reminders.ts';
import type { User } from '../lib/types.ts';
import { Btn, Field, Modal, Num, Picks, useNow, day } from './ui.tsx';
import { Tables } from './Tables.tsx';
import { Advance, Canteen, CloseDay, Credit, Expenses } from './Money.tsx';
import { Dashboard, Employees, History, Promos, Rates, Reports, Settings } from './Owner.tsx';
import { Reminders } from './Reminders.tsx';

const PAGES: [id: string, label: string, group: string, may: (u: User) => boolean, icon: string][] = [
  ['home', 'Dashboard', '', u => u.role === 'owner' || can(u, 'history'), 'M3 3h8v8H3zM13 3h8v5h-8zM13 10h8v11h-8zM3 13h8v8H3z'],
  ['tables', 'Tables', 'Operations', u => can(u, 'games'), 'M3 6h18v12H3zM9 6v12M13 12h.01'],
  ['canteen', 'Canteen', 'Operations', u => can(u, 'canteen'), 'M4 8h13v5a6 6 0 0 1-6 6h-1a6 6 0 0 1-6-6zM17 9h2a3 3 0 0 1 0 6h-2M8 2v3M12 2v3'],
  ['cash', 'Close day', 'Operations', () => true, 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4'],
  ['credit', 'Credit', 'Money', u => can(u, 'games'), 'M5 3h14v18H7a2 2 0 0 1-2-2zM5 18a2 2 0 0 1 2-2h12M9 8h6'],
  ['advance', 'Advance', 'Money', u => can(u, 'games'), 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8v8M8 12h8'],
  ['expenses', 'Expenses', 'Money', u => can(u, 'expense'), 'M3 6h18v13H3zM3 10h18M15 15h3'],
  ['reports', 'Reports', 'Money', u => can(u, 'reports'), 'M4 20V10M10 20V4M16 20v-7M22 20H2'],
  ['promos', 'Promos', 'Money', u => u.role === 'owner', 'M3 12V3h9l9 9-9 9zM8 8h.01'],
  ['reminders', 'Reminders', 'Management', u => u.role === 'owner', 'M6 9a6 6 0 0 1 12 0c0 6 2 7 2 8H4c0-1 2-2 2-8zM10 21h4'],
  ['history', 'History', 'Management', u => can(u, 'history'), 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2'],
  ['employees', 'Employees', 'Management', u => u.role === 'owner', 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21c0-4 4-6 8-6s8 2 8 6'],
  ['rates', 'Rates', 'Management', u => can(u, 'rates'), 'M4 6h16M4 12h16M4 18h16M9 4v4M15 10v4M9 16v4'],
  ['settings', 'Settings', 'Management', () => true, 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2'],
];
/** Pages that act on one branch. From "All branches" the owner is asked to choose. */
const ONE = ['tables', 'canteen', 'cash', 'credit', 'advance', 'expenses', 'promos', 'history', 'rates'];
const Icon = ({ d }: { d: string }) => <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;
const Logo = () => <div className="logo"><span aria-hidden="true"><i /></span><b>Aurizna Snooker Lounge</b></div>;

export function Shell() {
  const app = useApp(), { user, msg } = app;
  return <>
    {user ? <Main key={user.id} /> : <Login />}
    {msg && <div role="status" className={'toast' + (msg.bad ? ' badt' : '')}>{msg.text}</div>}
  </>;
}
const REMEMBER = 'aurizna-remember';
function Login() {
  const { signIn, toggle, dark, say } = useApp();
  const [name, setName] = useState(''), [pin, setPin] = useState(''), [remember, setRemember] = useState(false);
  // Kept on this phone only. Earlier versions kept just the name, as plain text.
  useEffect(() => { Preferences.get({ key: REMEMBER }).then(({ value }) => {
    if (!value) return;
    let saved = { name: value, pin: '' };
    try { const x = JSON.parse(value); if (typeof x?.name === 'string') saved = x; } catch { /* a plain name */ }
    setName(saved.name); setPin(saved.pin); setRemember(true);
  }); }, []);
  const submit = () => {
    if (!name.trim() || !pin) return say('Enter your name and PIN', true);
    if (!signIn(name, pin)) return setPin('');
    if (remember) Preferences.set({ key: REMEMBER, value: JSON.stringify({ name: name.trim(), pin }) }); else Preferences.remove({ key: REMEMBER });
  };
  return <div className="login"><div className="corner"><Btn small kind="soft" onClick={toggle}>{dark ? 'Light' : 'Dark'}</Btn></div>
    <form className="card" onSubmit={e => { e.preventDefault(); submit(); }}>
      <Logo /><h1>Sign in</h1><span className="mut">Use your name and PIN</span>
      <Field label="Name" value={name} onChange={setName} />
      <Field label="PIN" type="password" mode="numeric" maxLength={8} value={pin} onChange={v => setPin(v.replace(/\D/g, ''))} />
      <label className="check"><input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} />Remember my name and PIN</label>
      {remember && <span className="mut small">Anyone holding this phone can then sign in. Use it on your own phone only.</span>}
      <button type="submit" className="btn main">Sign in</button>
      <Forgot />
      <Connect />
      <span className="mut small">{process.env.NEXT_PUBLIC_VERSION}</span>
    </form></div>;
}
function Forgot() {
  const { state, resetPin, forgot } = useApp();
  const owners = state.users.filter(u => u.role === 'owner');
  const [open, setOpen] = useState(false), [id, setId] = useState(''), [email, setEmail] = useState(''), [password, setPassword] = useState(''), [pin, setPin] = useState(''), [wait, setWait] = useState(false);
  const who = id || owners[0]?.id;
  return <>
    <button type="button" className="link" onClick={() => setOpen(true)}>Forgot PIN?</button>
    {open && <Modal title="Forgot PIN" onClose={() => setOpen(false)}>
      <p><b>Employee:</b> ask the owner to set a new PIN under Employees.</p>
      <p><b>Owner:</b> confirm with the database email and password, then choose a new PIN. This needs internet.</p>
      {owners.length > 1 && <Picks label="Owner" options={owners.map(u => [u.id, u.name])} value={who} onChange={setId} />}
      <Field label="Database email" type="email" maxLength={100} value={email} onChange={setEmail} />
      <Field label="Database password" type="password" maxLength={100} value={password} onChange={setPassword} />
      <Field label="New PIN, 4 to 8 digits" type="password" mode="numeric" maxLength={8} value={pin} onChange={v => setPin(v.replace(/\D/g, ''))} />
      <Btn disabled={wait || !email.trim() || !password || pin.length < 4} onClick={async () => { setWait(true); if (await resetPin(who, pin, email, password)) setOpen(false); setWait(false); }}>{wait ? 'Checking…' : 'Set new PIN'}</Btn>
      <Btn kind="soft" disabled={!email.trim()} onClick={() => forgot(email)}>Email me a password reset link</Btn>
    </Modal>}
  </>;
}
export function Connect() {
  const { shared, connect, upload, forgot } = useApp();
  const [open, setOpen] = useState(false), [email, setEmail] = useState(''), [password, setPassword] = useState(''), [wait, setWait] = useState(false), [empty, setEmpty] = useState(false);
  if (shared.status !== 'off') return <span className="mut small">Shared records are on{shared.status === 'offline' ? ' (no internet now)' : ''}</span>;
  const go = async () => {
    if (!confirm('If shared records exist, they replace the records on this phone. Continue?')) return;
    setWait(true); const r = await connect(email, password); setWait(false); setEmpty(r === 'empty'); if (r === 'done') setOpen(false);
  };
  return <>
    <Btn kind="soft" onClick={() => setOpen(true)}>Connect to shared records</Btn>
    {open && <Modal title="Connect this phone" onClose={() => setOpen(false)}>
      {empty ? <>
        <p>The shared database is empty. Upload the records on <b>this</b> phone?</p>
        <Btn disabled={wait} onClick={async () => { setWait(true); if (await upload()) setOpen(false); setWait(false); }}>{wait ? 'Uploading…' : "Upload this phone's records"}</Btn>
      </> : <>
        <p className="mut small">Use the lounge's database email and password.</p>
        <Field label="Email" type="email" maxLength={100} value={email} onChange={setEmail} />
        <Field label="Password" type="password" maxLength={100} value={password} onChange={setPassword} />
        <Btn disabled={wait || !email.trim() || !password} onClick={go}>{wait ? 'Connecting…' : 'Connect'}</Btn>
        <Btn kind="soft" disabled={!email.trim()} onClick={() => forgot(email)}>Forgot database password</Btn>
      </>}
    </Modal>}
  </>;
}
function Main() {
  const { user, state, branch, all, pick, toggle, dark, signOut, act, shared } = useApp();
  const u = user!, now = useNow(15000);
  const pages = PAGES.filter(p => p[3](u));
  const first = u.role === 'owner' ? 'home' : pages.some(p => p[0] === 'tables') ? 'tables' : 'cash';
  const [page, setPage] = useState(first), [menu, setMenu] = useState(false), [pinFor, setPinFor] = useState(''), [pin, setPin] = useState(''), [unlocked, setUnlocked] = useState(false);
  const go = useCallback((id: string) => {
    setMenu(false);
    // The owner PIN is asked again before access or rates can change.
    if (u.role === 'owner' && !unlocked && (id === 'employees' || id === 'rates')) { setPin(''); setPinFor(id); return; }
    setPage(id); window.scrollTo(0, 0);
  }, [u.role, unlocked]);

  const back = useRef<() => void>(() => {});
  back.current = () => {
    const close = [...document.querySelectorAll<HTMLButtonElement>('.modal .x')].pop();
    if (close) close.click(); else if (menu) setMenu(false); else if (page !== first) setPage(first); else Native.minimizeApp();
  };
  useEffect(() => {
    if (!native()) return;
    const l = Native.addListener('backButton', () => back.current());
    return () => { l.then(x => x.remove()); };
  }, []);
  const actRef = useRef(act); actRef.current = act;
  useEffect(() => onNotification((action, id) => {
    if (u.role !== 'owner' || !id) return;
    setPage('reminders');
    if (action === 'done') actRef.current(s => markDone(s, id), 'Marked done');
    if (action === 'later') actRef.current(s => snooze(s, id, Date.now() + 3600e3), 'We will remind you in 1 hour');
  }), [u.role]);

  const current = pages.find(p => p[0] === page) ?? pages[0];
  const due = u.role === 'owner' ? state.reminders.filter(r => isDue(r, now) && !(r.snooze && r.snooze > now)) : [];
  const tabs = ['home', 'tables', 'credit', 'cash', 'canteen'].map(id => pages.find(p => p[0] === id)).filter(p => !!p).slice(0, 4);
  const body = all && ONE.includes(current[0])
    ? <div className="card"><h2>Which branch?</h2>{state.branches.map(b => <Btn key={b.id} kind="soft" onClick={() => pick(b.id)}>{b.name}</Btn>)}</div>
    : { home: <Dashboard go={go} />, tables: <Tables />, canteen: <Canteen />, cash: <CloseDay />, credit: <Credit />, advance: <Advance />, expenses: <Expenses />, reports: <Reports />, promos: <Promos />, reminders: <Reminders />, history: <History />, employees: <Employees />, rates: <Rates />, settings: <Settings /> }[current[0]];
  const label = (p: (typeof PAGES)[number]) => p[0] === 'cash' && u.role === 'owner' ? 'Cash counter' : p[1];
  return <div className="shell">
    <aside className={menu ? 'open' : ''}>
      <Logo />
      <nav>{pages.map((p, i) => <div key={p[0]}>{p[2] && p[2] !== pages[i - 1]?.[2] && <span className="group">{p[2]}</span>}<button type="button" aria-current={p === current ? 'page' : undefined} onClick={() => go(p[0])}><Icon d={p[4]} />{label(p)}{p[0] === 'reminders' && due.length > 0 && <em>{due.length}</em>}</button></div>)}</nav>
      <div className="me"><span><b>{u.name}</b><span className="mut small">{u.role === 'owner' ? 'Full access' : 'Employee'}</span></span><Btn small kind="soft" onClick={signOut}>Sign out</Btn></div>
    </aside>
    {menu && <div className="scrim" onClick={() => setMenu(false)} />}
    <main>
      <header>
        {u.role === 'owner' && state.branches.length > 1
          ? <nav className="switch" aria-label="Branch">{[['all', 'All'], ...state.branches.map(b => [b.id, b.name])].map(([id, t]) => <button type="button" key={id} aria-pressed={id === 'all' ? all : !all && branch.id === id} onClick={() => pick(id)}>{t}</button>)}</nav>
          : <span className="pill">{branch.name}</span>}
        {shared.status !== 'off' && <span role="status" title={shared.note} className={'pill ' + (shared.status === 'ok' ? 'ok' : shared.status === 'offline' ? 'warn' : 'bad')}>{shared.status === 'error' ? 'Not syncing' : shared.status === 'offline' ? `Offline${shared.waiting ? `, ${shared.waiting} waiting` : ''}` : shared.waiting ? 'Sending…' : 'Synced'}</span>}
        <Btn small kind="soft" onClick={toggle}>{dark ? 'Light' : 'Dark'}</Btn>
      </header>
      <div className="content">
        {due.length > 0 && current[0] !== 'reminders' && <div className="due" role="status"><b>{due.length === 1 ? `${due[0].title} is due now` : `${due.length} reminders are due`}</b><Btn small kind="soft" onClick={() => go('reminders')}>Open reminders</Btn></div>}
        {(all ? state.branches : [branch]).map(b => { const t = E.forgotten(b, now); return t !== undefined && <div key={b.id} className="due" role="status"><b>{b.name}: the day opened {day(t)} is still open</b><Btn small kind="soft" onClick={() => { if (all) pick(b.id); go('cash'); }}>Close day</Btn></div>; })}
        {body}
      </div>
    </main>
    <div className="tabs">{tabs.map(p => <button type="button" key={p[0]} aria-current={p === current ? 'page' : undefined} onClick={() => go(p[0])}><Icon d={p[4]} />{p[0] === 'cash' ? 'Cash' : p[1]}</button>)}<button type="button" onClick={() => setMenu(true)}><Icon d="M4 6h16M4 12h16M4 18h16" />More</button></div>
    {pinFor && <Modal title="Owner PIN" onClose={() => setPinFor('')}>
      <form onSubmit={e => { e.preventDefault(); if (pin === u.pin) { setUnlocked(true); setPage(pinFor); setPinFor(''); } else setPin(''); }}>
        <Field label="Enter your PIN to continue" type="password" mode="numeric" value={pin} onChange={setPin} />
        <button type="submit" className="btn main">Continue</button>
      </form>
    </Modal>}
  </div>;
}
