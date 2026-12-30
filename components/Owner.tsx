'use client';
import { Connect } from './Shell.tsx';
import { useState } from 'react';
import { Share } from '@capacitor/share';
import { useApp, newBranch } from '../lib/store.tsx';
import * as E from '../lib/engine.ts';
import { PERMS, type Branch, type GameType, type Promo, type User } from '../lib/types.ts';
import { Btn, Card, Field, Grid, Head, Kpi, Line, Modal, Num, Picks, Pill, clock, day, n, when } from './ui.tsx';

const nextDate = (t: number, by = 1) => { const d = new Date(t); d.setDate(d.getDate() + by); return d.getTime(); };
/** Each branch closes on its own, so each has its own current day. */
const current = (bs: Branch[]) => {
  const s = bs.map(b => { const t = E.today(b); return E.stats(b, t, nextDate(t)); }), add = (f: (x: E.Stats) => number) => E.sum(s, f);
  return { sales: add(x => x.sales), expenses: add(x => x.expenses), profit: add(x => x.profit), canteen: add(x => x.canteen), frames: add(x => x.frames), centuries: add(x => x.centuries), minutes: add(x => x.minutes) };
};
const latest = (bs: Branch[]) => Math.max(...bs.map(b => E.today(b)));
const shown = (all: boolean, b: Branch, list: Branch[]) => all ? list : [b];
const totals = (bs: Branch[], from: number, to?: number) => {
  const s = bs.map(b => E.stats(b, from, to)), add = (f: (x: E.Stats) => number) => E.sum(s, f);
  return { sales: add(x => x.sales), expenses: add(x => x.expenses), profit: add(x => x.profit), canteen: add(x => x.canteen), frames: add(x => x.frames), centuries: add(x => x.centuries), minutes: add(x => x.minutes) };
};

export function Dashboard({ go }: { go(page: string): void }) {
  const { state, branch, all, user, act } = useApp();
  const bs = shown(all, branch, state.branches), t = current(bs), money = E.can(user!, 'reports');
  const week = Array.from({ length: 7 }, (_, i) => { const from = nextDate(latest(bs), i - 6); return { from, v: totals(bs, from, nextDate(from)).sales }; });
  const max = Math.max(1, ...week.map(w => w.v));
  const warn = bs.flatMap(b => E.alerts(b).map(a => (all ? b.name + ': ' : '') + a));
  return <>
    <Head title={all ? 'All branches' : 'Dashboard'} sub={all ? 'Both lounges, current day' : `${branch.name}, ${day(E.today(branch))}${E.days(branch).openedAt ? ', day is open' : ''}`}><Btn kind="soft" onClick={() => go('cash')}>Cash counter</Btn>{money && <Btn onClick={() => go('reports')}>Reports</Btn>}</Head>
    <div className="kpis">
      {money && <Kpi label="Net profit today" value={E.rs(t.profit)} note={`Sales ${E.rs(t.sales)}, expenses ${E.rs(t.expenses)}`} />}
      <Kpi label="Snooker sales" value={E.rs(t.sales)} note={`${t.frames} frames, ${t.centuries} centuries`} />
      <Kpi label="Credit outstanding" value={E.rs(E.sum(bs, E.creditTotal))} />
      <Kpi label="Canteen sales" value={E.rs(t.canteen)} note="Kept separate from snooker" />
    </div>
    {all && <div className="two-col">{state.branches.map(b => { const t = E.today(b), s = E.stats(b, t, nextDate(t)); return <Card key={b.id} title={b.name} right={`${Object.keys(b.sessions).length} of ${b.tables.length} in play`}>
      <Line label="Snooker sales">{E.rs(s.sales)}</Line><Line label="Expenses">{E.rs(s.expenses)}</Line><Line label="Profit today" strong>{E.rs(s.profit)}</Line><Line label="Canteen sales">{E.rs(s.canteen)}</Line><Line label="Cash in counter">{E.rs(E.counter(b).expected)}</Line>
    </Card>; })}</div>}
    <Card title="Sales, last 7 days">
      <div className="bars" role="img" aria-label="Sales for the last seven days">{week.map(w => <div key={w.from}><span className="small mut">{w.v ? (w.v >= 1000 ? (w.v / 1000).toFixed(1) + 'k' : w.v) : '0'}</span><i style={{ height: Math.round(w.v / max * 110) }} /><span className="small mut">{new Date(w.from).toLocaleDateString('en-GB', { weekday: 'short' })}</span></div>)}</div>
    </Card>
    {user!.role === 'owner' && !!state.review?.length && <Card title="Needs review" right={`${state.review.length} not saved`}>
      <p className="mut small">Another phone changed the same thing first, so these were not saved. Check the cash and enter them again if needed.</p>
      {state.review.map(x => <Line key={x.id} label={x.text} sub={`${x.by} · ${day(x.ts)} ${clock(x.ts)}`}><Btn small kind="soft" onClick={() => act(s => { s.review = s.review!.filter(y => y.id !== x.id); }, 'Removed')}>Checked</Btn></Line>)}
    </Card>}
    <Card title="Needs attention" right={`${warn.length} item(s)`}>{warn.length ? warn.map(w => <Line key={w} label={w} />) : <p className="empty">Nothing to check.</p>}</Card>
  </>;
}

export function Reports() {
  const { state, branch, all, shared, loadOlder } = useApp();
  const [busy, setBusy] = useState(false);
  const [period, setPeriod] = useState<'day' | 'month' | 'year'>('month'), [back, setBack] = useState(0);
  const bs = shown(all, branch, state.branches), d = new Date(latest(bs)), e = new Date(d);
  if (period === 'day') { d.setDate(d.getDate() - back); e.setDate(e.getDate() - back + 1); }
  if (period === 'month') { d.setDate(1); d.setMonth(d.getMonth() - back); e.setTime(d.getTime()); e.setMonth(e.getMonth() + 1); }
  if (period === 'year') { d.setMonth(0, 1); d.setFullYear(d.getFullYear() - back); e.setTime(d.getTime()); e.setFullYear(e.getFullYear() + 1); }
  const from = d.getTime(), to = e.getTime();
  const title = period === 'day' ? day(from) + ' ' + d.getFullYear() : period === 'month' ? d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : String(d.getFullYear());
  const t = totals(bs, from, to);
  const ex = bs.flatMap(b => { const dates = E.days(b); return b.expenses.filter(x => { const on = dates.of(x.ts); return on >= from && on < to; }); });
  const cats = [...new Set(ex.map(x => x.category))];
  const tables = bs.flatMap(b => b.tables.map(tb => { const x = E.stats(b, from, to).bills.filter(y => y.tid === tb.id); return [(all ? b.name + ', ' : '') + tb.name, x.filter(y => y.by === 'frame').reduce((a, y) => a + y.qty, 0), x.filter(y => y.by === 'minute').reduce((a, y) => a + y.qty, 0), E.rs(E.sum(x, y => y.final))]; }));
  return <>
    <Head title="Reports" sub={`${all ? 'All branches' : branch.name} · ${title}`}><Btn kind="soft" onClick={() => setBack(back + 1)}>Earlier</Btn><Btn kind="soft" disabled={!back} onClick={() => setBack(back - 1)}>Later</Btn></Head>
    <Picks options={[['day', 'Daily'], ['month', 'Monthly'], ['year', 'Yearly']]} value={period} onChange={p => { setPeriod(p); setBack(0); }} />
    {shared.from > from && <Card title="Older records are not on this phone" right="Figures are incomplete"><p className="mut small">Records before {day(shared.from)} are in the database. Download them to see this report in full.</p><Btn disabled={busy} onClick={async () => { setBusy(true); await loadOlder(from); setBusy(false); }}>{busy ? 'Downloading…' : 'Load older records'}</Btn></Card>}
    <div className="kpis"><Kpi label="Snooker sales" value={E.rs(t.sales)} note={`${t.frames} frames`} /><Kpi label="Expenses" value={E.rs(t.expenses)} /><Kpi label="Net profit" value={E.rs(t.profit)} /><Kpi label="Canteen sales" value={E.rs(t.canteen)} note="Not in snooker profit" /></div>
    <div className="two-col">
      <Card title="Expenses by category">{cats.length ? cats.map(c => <Line key={c} label={c}>{E.rs(E.sum(ex.filter(x => x.category === c), x => x.amount))}</Line>) : <p className="empty">No expenses.</p>}</Card>
      <Card title="Century"><Line label="Games">{t.centuries}</Line><Line label="Minutes billed">{t.minutes}</Line></Card>
    </div>
    <Card title="Per table"><Grid empty="No tables." head={['Table', 'Frames', 'Century minutes', 'Sales']} rows={tables} /></Card>
  </>;
}

export function History() {
  const { branch: b, user, act } = useApp();
  const owner = user!.role === 'owner';
  const [tab, setTab] = useState<'bills' | 'games' | 'codes' | 'requests' | 'log'>('bills');
  const [fix, setFix] = useState(''), [text, setText] = useState(''), [ans, setAns] = useState(''), [amt, setAmt] = useState('');
  const { state } = useApp();
  const req = b.bills.find(x => x.id === b.corrections.find(c => c.id === ans)?.billId);
  const open = b.corrections.filter(c => c.status === 'open').length;
  return <>
    <Head title="History" sub={b.name} />
    <Picks options={[['bills', 'Bills'], ['games', 'Games'], ['codes', 'Player codes'], ['requests', `Corrections${open ? ` (${open})` : ''}`], ...(owner ? [['log', 'Changes'] as ['log', string]] : [])]} value={tab} onChange={setTab} />
    <Card>
      {tab === 'bills' && <Grid empty="No bills yet." head={['Bill', 'Time', 'Players', 'Table', 'Amount', 'Status', '']} rows={[...b.bills].reverse().slice(0, 100).map(x => [x.no, when(x.paidAt ?? x.end), x.who.map(w => E.label(b, w)).join(' & '), x.tname, E.rs(x.final), <Pill key="s" kind={x.status === 'unpaid' || x.onCredit ? 'bad' : 'ok'}>{x.status === 'unpaid' ? 'Unpaid' : x.onCredit ? 'Part paid' : 'Paid'}</Pill>, x.status === 'paid' ? <Btn key="f" small kind="soft" onClick={() => setFix(x.id)}>Ask correction</Btn> : ''])} />}
      {tab === 'games' && <Grid empty="No games yet." head={['Started', 'Ended', 'Table', 'Game', 'Frames', 'Result', 'By']} rows={[...b.played].reverse().slice(0, 100).map(p => [when(p.start), when(p.ts), p.tname, p.gname, p.times.length ? <details key="f"><summary>{p.frames}</summary>{p.times.map((t, i) => <div key={i} className="small">{i + 1}: {clock(t.start)} to {clock(t.end)}</div>)}</details> : p.frames, <span key="r" className={p.cancelled ? 'bad' : ''}>{p.result}</span>, p.by])} />}
      {tab === 'codes' && <Grid empty="No player codes." head={['Player', 'Code', 'Kept because', '']} rows={b.players.map(p => [p.name, p.code, E.keepReason(b, p.id) || 'Deleted after 1 day', owner ? <span key="a" className="acts"><Btn small kind="soft" onClick={() => act((_, br) => { const x = br.players.find(y => y.id === p.id)!; x.saved = !x.saved; })}>{p.saved ? 'Unsave' : 'Save'}</Btn><Btn small kind="bad" onClick={() => { if (confirm(`Delete ${p.code}?`)) act((_, br, u) => E.deletePlayer(br, p.id, u), 'Code deleted'); }}>Delete</Btn></span> : ''])} />}
      {tab === 'requests' && <Grid empty="No correction requests." head={['Asked', 'By', 'Bill', 'What is wrong', 'Status']} rows={[...b.corrections].reverse().map(c => [when(c.ts), c.by, b.bills.find(x => x.id === c.billId)?.no, c.note, c.status === 'open' && owner ? <Btn key="a" small onClick={() => { setAns(c.id); setAmt(String(b.bills.find(x => x.id === c.billId)!.final)); }}>Answer</Btn> : c.status])} />}
      {tab === 'log' && <Grid empty="No changes yet." head={['Time', 'By', 'Change']} rows={state.log.filter(l => l.branchId === b.id).slice(0, 100).map(l => [when(l.ts), l.by, l.text])} />}
    </Card>
    {fix && <Modal title="Ask for a correction" onClose={() => setFix('')}><Field label="What is wrong?" value={text} onChange={setText} /><Btn onClick={() => { if (act((_, br, u) => E.askCorrection(br, fix, text, u), 'Sent to the owner')) { setFix(''); setText(''); } }}>Send to owner</Btn></Modal>}
    {ans && req && <Modal title={`Correct bill ${req.no}`} onClose={() => setAns('')}>
      <Line label="Amount now">{E.rs(req.final)}</Line><Num label="Right amount" value={amt} onChange={setAmt} />
      <p className="mut small">Extra goes on the player&apos;s credit. A lower amount clears credit first, then is paid back from the counter.</p>
      <Btn onClick={() => { if (act((_, br, u) => E.answerCorrection(br, ans, true, n(amt), u), 'Bill corrected')) setAns(''); }}>Approve</Btn>
      <Btn kind="bad" onClick={() => { if (act((_, br, u) => E.answerCorrection(br, ans, false, 0, u), 'Request rejected')) setAns(''); }}>Reject</Btn>
    </Modal>}
  </>;
}

export function Employees() {
  const { state, act } = useApp();
  const [edit, setEdit] = useState<User | null>(null), [limit, setLimit] = useState('');
  const open = (u: User) => { setEdit(structuredClone(u)); setLimit(String(u.limit)); };
  const set = (p: Partial<User>) => setEdit({ ...edit!, ...p });
  const isNew = edit && !state.users.some(u => u.id === edit.id);
  const save = () => { if (act((s, br, owner) => {
    const u = { ...edit!, name: edit!.name.trim(), limit: n(limit) };
    u.name = E.validName(u.name); 
    E.need(/^\d{4,8}$/.test(u.pin), 'PIN must be 4 to 8 digits'); E.need(!s.users.some(x => x.id !== u.id && x.pin === u.pin && x.name.toLowerCase() === u.name.toLowerCase()), 'Someone with this name already uses that PIN. Choose another PIN.'); E.need(u.limit >= 0, 'Enter the credit limit, or 0');
    s.users = s.users.some(x => x.id === u.id) ? s.users.map(x => x.id === u.id ? u : x) : [...s.users, u];
    s.log.unshift({ id: E.uid(), ts: Date.now(), by: owner.name, branchId: u.branchId, text: `Access saved for ${u.name}` });
  }, 'Access saved')) setEdit(null); };
  return <>
    <Head title="Employees and access" sub="Only the owner can give or take away access"><Btn onClick={() => open({ id: E.uid(), name: '', pin: '', role: 'employee', branchId: state.branches[0].id, active: true, perms: Object.fromEntries(PERMS.map(p => [p[0], p[2]])), limit: 2000 })}>+ Add employee</Btn></Head>
    <Card>{state.users.filter(u => u.role === 'employee').map(u => <Line key={u.id} label={u.name} sub={state.branches.find(b => b.id === u.branchId)?.name}><Pill kind={u.active ? 'ok' : 'bad'}>{u.active ? 'Active' : 'Paused'}</Pill><Btn small kind="soft" onClick={() => open(u)}>Change</Btn></Line>)}</Card>
    {edit && <Modal title={isNew ? 'Add employee' : edit.name} onClose={() => setEdit(null)}>
      <Field label="Name" value={edit.name} onChange={name => set({ name })} />
      <Num label="PIN, 4 to 8 digits" value={edit.pin} onChange={pin => set({ pin })} />
      <Picks label="Branch" options={state.branches.map(b => [b.id, b.name])} value={edit.branchId} onChange={branchId => set({ branchId })} />
      {PERMS.map(([k, t]) => <label key={k} className="check"><input type="checkbox" checked={!!edit.perms[k]} onChange={e => set({ perms: { ...edit.perms, [k]: e.target.checked } })} />{t}</label>)}
      <Num label="Credit limit per player" value={limit} onChange={setLimit} />
      <Picks label="Sign in" options={[[1, 'Allowed'], [0, 'Paused']]} value={edit.active ? 1 : 0} onChange={v => set({ active: !!v })} />
      <Btn onClick={save}>Save</Btn>
      {!isNew && <Btn kind="bad" onClick={() => { if (confirm(`Remove ${edit.name}?`)) { act(s => { s.users = s.users.filter(u => u.id !== edit.id); }, 'Employee removed'); setEdit(null); } }}>Remove employee</Btn>}
    </Modal>}
  </>;
}

export function Rates() {
  const { state, branch: b, user, act } = useApp();
  const owner = user!.role === 'owner';
  const [game, setGame] = useState<{ g: GameType; rate: string; min: string } | null>(null), [tid, setTid] = useState(''), [name, setName] = useState<string | null>(null);
  const table = b.tables.find(t => t.id === tid);
  const log = (s: typeof state, br: Branch, u: User, text: string) => { s.log.unshift({ id: E.uid(), ts: Date.now(), by: u.name, branchId: br.id, text }); s.log.length = Math.min(s.log.length, 500); };
  return <>
    <Head title="Rates and tables" sub={`${b.name} · new rates apply from the next game`} />
    <Card title="Games">{b.games.map(g => <Line key={g.id} label={g.name} sub={g.by === 'minute' ? 'Per minute' : 'Per frame, double pays twice'}><b>{g.off ? 'Off' : E.rs(g.rate)}</b><Btn small kind="soft" onClick={() => setGame({ g, rate: String(g.rate), min: String(g.min) })}>Edit</Btn></Line>)}
      <Btn kind="soft" onClick={() => setGame({ g: { id: E.uid(), name: '', by: 'frame', rate: 0, min: 0 }, rate: '', min: '0' })}>+ Add game type</Btn></Card>
    <Card title="Tables">{b.tables.map(t => <Line key={t.id} label={t.name} sub={E.gamesOn(b, t).map(g => `${g.name} ${E.rs(E.rateOf(t, g, false))}`).join(' · ') || 'No games'}><Btn small kind="soft" onClick={() => setTid(t.id)}>Edit</Btn></Line>)}
      <Btn kind="soft" onClick={() => act((s, br, u) => { br.tables.push({ id: E.uid(), name: 'Table ' + (br.tables.length + 1), games: {} }); log(s, br, u, 'Table added'); })}>+ Add table</Btn></Card>
    {owner && <Card title="Branches"><Line label={b.name} sub="Selected branch"><Btn small kind="soft" onClick={() => setName(b.name)}>Rename</Btn></Line>
      {state.branches.length < 2 && <Btn kind="soft" onClick={() => act(s => { s.branches.push(newBranch('Branch 2', 5)); })}>+ Add branch</Btn>}</Card>}
    {game && <Modal title={game.g.name || 'New game type'} onClose={() => setGame(null)}>
      <Field label="Name" value={game.g.name} onChange={v => setGame({ ...game, g: { ...game.g, name: v } })} />
      <Picks label="Charged" options={[['frame', 'Per frame'], ['minute', 'Per minute']]} value={game.g.by} onChange={by => setGame({ ...game, g: { ...game.g, by } })} />
      <Num label="Rate (Rs.)" value={game.rate} onChange={rate => setGame({ ...game, rate })} />
      {game.g.by === 'minute' && <Num label="Minimum charge, 0 for none" value={game.min} onChange={min => setGame({ ...game, min })} />}
      <Picks label="Available" options={[[0, 'On'], [1, 'Off']]} value={game.g.off ? 1 : 0} onChange={v => setGame({ ...game, g: { ...game.g, off: !!v } })} />
      <Btn onClick={() => { if (act((s, br, u) => {
        const g = { ...game.g, name: game.g.name.trim(), rate: n(game.rate), min: n(game.min || '0') };
        g.name = E.validName(g.name, 'game name'); E.need(g.rate > 0, 'Enter the rate');
        const old = br.games.find(x => x.id === g.id);
        br.games = old ? br.games.map(x => x.id === g.id ? g : x) : [...br.games, g];
        log(s, br, u, old ? `${g.name}: ${E.rs(old.rate)} to ${E.rs(g.rate)}${g.off ? ', switched off' : ''}` : `${g.name} added at ${E.rs(g.rate)}`);
      }, 'Saved')) setGame(null); }}>Save</Btn>
    </Modal>}
    {table && <Modal title={table.name} onClose={() => setTid('')}>
      {b.games.filter(g => !g.off).map(g => { const x = table.games[g.id] ?? {}; const change = (v: typeof x) => act((s, br, u) => { br.tables.find(t => t.id === tid)!.games[g.id] = v; log(s, br, u, `${table.name}, ${g.name} changed`); });
        return <div key={g.id} className="add"><label className="check"><input type="checkbox" checked={!x.off} onChange={e => change({ ...x, off: !e.target.checked })} />{g.name}</label>
          <Num label="Own rate" placeholder={String(g.rate)} value={x.rate ? String(x.rate) : ''} onChange={v => change({ ...x, rate: Number(v) || undefined })} /></div>; })}
      <p className="mut small">Leave the rate empty to use the normal rate.</p>
      <Btn onClick={() => setTid('')}>Done</Btn>
    </Modal>}
    {name !== null && <Modal title="Rename branch" onClose={() => setName(null)}><Field label="Branch name" value={name} onChange={setName} /><Btn onClick={() => { if (act((_, br) => { const v = E.validName(name, 'branch name'); br.name = v; }, 'Saved')) setName(null); }}>Save</Btn></Modal>}
  </>;
}

export function Promos() {
  const { branch: b, act } = useApp();
  const [p, setP] = useState<{ code: string; percent: string; monthly: string; until: string; owner: string; active: boolean } | null>(null);
  const edit = (x?: Promo) => setP(x ? { code: x.code, percent: String(x.percent), monthly: String(x.monthly), until: x.expires ? new Date(x.expires - 1).toLocaleDateString('en-CA') : '', owner: x.owner, active: x.active } : { code: '', percent: '10', monthly: '10', until: '', owner: '', active: true });
  return <>
    <Head title="Promo codes" sub="Only one discount applies to a bill"><Btn onClick={() => edit()}>+ New code</Btn></Head>
    <Card><Grid empty="No codes yet." head={['Code', 'Discount', 'Used this month', 'Until', 'Player', '']} rows={b.promos.map(x => [x.code, x.percent + '%', `${E.usesThisMonth(b, x.code)}${x.monthly ? ` of ${x.monthly}` : ''}`, x.expires ? day(x.expires - 1) : 'Forever', E.player(b, x.owner)?.code ?? '-', <span key="a" className="acts">{!x.active && <Pill kind="bad">Off</Pill>}<Btn small kind="soft" onClick={() => edit(x)}>Edit</Btn></span>])} /></Card>
    {p && <Modal title={p.code || 'New code'} onClose={() => setP(null)}>
      <Field label="Code" placeholder="AHMAD2134" value={p.code} onChange={code => setP({ ...p, code: code.toUpperCase() })} />
      <Num label="Discount percent" value={p.percent} onChange={percent => setP({ ...p, percent })} />
      <Num label="Uses per month, 0 for no limit" value={p.monthly} onChange={monthly => setP({ ...p, monthly })} />
      <Field label="Last day, empty for forever" type="date" value={p.until} onChange={until => setP({ ...p, until })} />
      {b.players.length > 0 && <div className="field"><label htmlFor="po">Belongs to</label><select id="po" value={p.owner} onChange={e => setP({ ...p, owner: e.target.value })}><option value="">No one</option>{b.players.map(x => <option key={x.id} value={x.id}>{x.name} ({x.code})</option>)}</select></div>}
      <Picks label="Status" options={[[1, 'On'], [0, 'Off']]} value={p.active ? 1 : 0} onChange={v => setP({ ...p, active: !!v })} />
      <Btn onClick={() => { if (act((_, br, u) => E.savePromo(br, { code: p.code, percent: n(p.percent), monthly: n(p.monthly), expires: p.until ? new Date(p.until + 'T00:00').getTime() + E.DAY : 0, owner: p.owner, active: p.active }, u), 'Code saved')) setP(null); }}>Save</Btn>
    </Modal>}
  </>;
}

export function Settings() {
  const { state, user, act, restore, say, shared, disconnect } = useApp();
  const [pin, setPin] = useState(''), [paste, setPaste] = useState('');
  const backup = async () => {
    const text = JSON.stringify(state);
    try {
      if ((await Share.canShare()).value) await Share.share({ title: 'Aurizna backup', text });
      else { await navigator.clipboard.writeText(text); say('Backup copied'); }
    } catch (e) { if (!/cancel|abort/i.test(String(e))) say('Could not make the backup', true); }
  };
  return <>
    <Head title="Settings" sub={`${user!.name} · ${process.env.NEXT_PUBLIC_VERSION}`} />
    <Card title="Change your PIN"><Num label="New PIN, 4 to 8 digits" value={pin} onChange={setPin} /><Btn onClick={() => { if (act((_, __, u) => { E.need(/^\d{4,8}$/.test(pin), 'PIN must be 4 to 8 digits'); u.pin = pin; }, 'PIN changed')) setPin(''); }}>Change PIN</Btn></Card>
    {user!.role === 'owner' && <Card title="Shared records">
      {shared.status === 'off' ? <><p className="mut small">All phones then see the same records.</p><Connect /></> : <>
        <p className="mut small">{shared.status === 'ok' ? 'This phone is connected.' : shared.note}{shared.waiting > 0 && ` ${shared.waiting} change(s) waiting to be sent.`}</p>
        <Btn kind="bad" onClick={() => { if (confirm('Stop sharing on this phone? Changes not yet sent stay only here.')) disconnect(); }}>Disconnect this phone</Btn>
      </>}
    </Card>}
    {user!.role === 'owner' && <Card title="Backup">
      <p className="mut small">{shared.status === 'off' ? 'Records are stored only on this device.' : 'A backup is your own copy of all records.'} Save a backup often and keep it private: it includes sign-in PINs.</p>
      <Btn onClick={backup}>Save a backup</Btn>
      <details><summary>Restore a backup</summary><Field label="Paste the backup text" value={paste} onChange={setPaste} maxLength={1e9} /><Btn kind="bad" onClick={() => { if (confirm('Replace all records on this device with this backup?') && restore(paste)) setPaste(''); }}>Restore</Btn></details>
    </Card>}
  </>;
}
