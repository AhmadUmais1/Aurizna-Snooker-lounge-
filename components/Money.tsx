'use client';
import { useState } from 'react';
import { useApp } from '../lib/store.tsx';
import * as E from '../lib/engine.ts';
import { Btn, Card, Field, Grid, Head, Kpi, Line, Modal, Num, Picks, day, n, when } from './ui.tsx';
import { Names } from './Tables.tsx';

type Method = 'cash' | 'online';
const methods: [Method, string][] = [['cash', 'Cash'], ['online', 'Online']];

export function Canteen() {
  const { branch: b, user, act } = useApp();
  const owner = user!.role === 'owner';
  const [cart, setCart] = useState<Record<string, number>>({}), [method, setMethod] = useState<Method>('cash');
  const [edit, setEdit] = useState<{ id: string; name: string; price: string; stock: string } | null>(null);
  const total = E.sum(b.items, i => (cart[i.id] ?? 0) * i.price);
  const add = (id: string, d: number) => setCart(c => ({ ...c, [id]: Math.max(0, (c[id] ?? 0) + d) }));
  return <>
    <Head title="Canteen" sub="Kept separate from snooker bills">{owner && <Btn onClick={() => setEdit({ id: '', name: '', price: '', stock: '' })}>+ Add item</Btn>}</Head>
    <Card title="New sale">
      {b.items.map(i => <Line key={i.id} label={i.name} sub={`${E.rs(i.price)} · ${i.stock} in stock`}>
        {owner && <Btn small kind="soft" onClick={() => setEdit({ id: i.id, name: i.name, price: String(i.price), stock: String(i.stock) })}>Edit</Btn>}
        <Btn small kind="soft" onClick={() => add(i.id, -1)}>−</Btn><b className="count">{cart[i.id] ?? 0}</b><Btn small kind="soft" onClick={() => add(i.id, 1)}>+</Btn>
      </Line>)}
      <Line label="Total" strong>{E.rs(total)}</Line>
      <Picks options={methods} value={method} onChange={setMethod} />
      <Btn disabled={!total} onClick={() => { if (act((_, br, u) => E.sell(br, cart, method, u), 'Sale saved')) setCart({}); }}>Save sale</Btn>
    </Card>
    {edit && <Modal title={edit.id ? 'Edit item' : 'Add item'} onClose={() => setEdit(null)}>
      <Field label="Name" value={edit.name} onChange={name => setEdit({ ...edit, name })} />
      <Num label="Price" value={edit.price} onChange={price => setEdit({ ...edit, price })} />
      <Num label="Stock" value={edit.stock} onChange={stock => setEdit({ ...edit, stock })} />
      <Btn onClick={() => { if (act((_, br) => {
        const name = E.validName(edit.name, 'item name'); E.need(n(edit.price) > 0, 'Enter the price'); E.need(n(edit.stock) >= 0, 'Enter the stock');
        const item = { id: edit.id || E.uid(), name, price: n(edit.price), stock: n(edit.stock) };
        br.items = edit.id ? br.items.map(i => i.id === item.id ? item : i) : [...br.items, item];
      }, 'Item saved')) setEdit(null); }}>Save</Btn>
    </Modal>}
  </>;
}

export function Credit() {
  const { branch: b, act } = useApp();
  const [pid, setPid] = useState(''), [amount, setAmount] = useState(''), [method, setMethod] = useState<Method>('cash');
  const owing = b.players.map(p => ({ p, v: E.creditOf(b, p.id) })).filter(x => x.v > 0).sort((a, z) => z.v - a.v);
  const sel = b.players.find(p => p.id === pid);
  return <>
    <Head title="Credit" sub={`${b.name} · ${E.rs(E.creditTotal(b))} outstanding`} />
    <Card>{owing.length ? owing.map(({ p, v }) => <Line key={p.id} label={`${p.name} (${p.code})`} sub={`Last: ${day(b.credit.filter(c => c.pid === p.id).at(-1)!.ts)}`}><b>{E.rs(v)}</b><Btn small onClick={() => { setPid(p.id); setAmount(String(v)); }}>Receive</Btn></Line>) : <p className="empty">No one owes anything.</p>}</Card>
    {sel && <Modal title="Receive credit" onClose={() => setPid('')}>
      <Line label={`${sel.name} (${sel.code})`}><b>{E.rs(E.creditOf(b, sel.id))}</b></Line>
      <Num label="Amount received" value={amount} onChange={setAmount} />
      <Picks options={methods} value={method} onChange={setMethod} />
      <Btn onClick={() => { if (act((_, br, u) => E.receiveCredit(br, sel.id, n(amount), method, u.name), 'Credit received')) setPid(''); }}>Save</Btn>
    </Modal>}
  </>;
}

export function Advance() {
  const { branch: b, user, act } = useApp();
  const [from, setFrom] = useState<{ pid: string; gid: string; dbl: boolean } | null>(null), [friend, setFriend] = useState(''), [qty, setQty] = useState('1');
  const rows = b.players.flatMap(p => b.games.flatMap(g => [false, true].map(dbl => ({ p, g, dbl, v: E.advanceOf(b, p.id, g.id, dbl) })))).filter(x => x.v > 0);
  return <>
    <Head title="Advance frames" sub="Used on the same game. Never expire. No cash." />
    <Card>{rows.length ? rows.map(({ p, g, dbl, v }) => <Line key={p.id + g.id + dbl} label={`${p.name} (${p.code})`} sub={`${g.name}${dbl ? ' double' : ''}`}><b>{v} frames</b>{user!.role === 'owner' && <Btn small kind="soft" onClick={() => setFrom({ pid: p.id, gid: g.id, dbl })}>Give to friend</Btn>}</Line>) : <p className="empty">No advance frames.</p>}</Card>
    {from && <Modal title="Give frames to a friend" onClose={() => setFrom(null)}>
      <Names b={b} /><Field label="Friend, name or code" list="players" value={friend} onChange={setFriend} />
      <Num label="Frames" value={qty} onChange={setQty} />
      <Btn onClick={() => { if (act((_, br, u) => E.transferAdvance(br, from.pid, friend, from.gid, from.dbl, n(qty), u), 'Frames moved')) { setFrom(null); setFriend(''); } }}>Approve</Btn>
    </Modal>}
  </>;
}

export function CloseDay() {
  const { branch: b, user, act } = useApp();
  const owner = user!.role === 'owner';
  const [dlg, setDlg] = useState<'' | 'wd' | 'close' | 'after' | 'open'>(''), [amt, setAmt] = useState(''), [note, setNote] = useState(''), [counted, setCounted] = useState(''), [taken, setTaken] = useState('0');
  const c = E.counter(b), last = b.closings.at(-1), playing = Object.keys(b.sessions).length;
  const shut = () => { setDlg(''); setAmt(''); setNote(''); setCounted(''); setTaken('0'); };
  return <>
    <Head title={owner ? 'Cash counter' : 'Close day'} sub={`${b.name} · ${E.days(b).openedAt ? `day opened ${when(E.days(b).openedAt!)}` : 'no sales since the last closing'}`}>
      {owner && <Btn kind="soft" onClick={() => setDlg('open')}>Set opening cash</Btn>}
      {owner && <Btn onClick={() => setDlg('wd')}>Withdraw cash</Btn>}
    </Head>
    {owner && <>
      <div className="kpis"><Kpi label="Cash in counter now" value={E.rs(c.expected)} note="Should be in the drawer" /><Kpi label="Opening cash" value={E.rs(c.opening)} /><Kpi label="Withdrawn" value={E.rs(c.withdrawn)} note={`${c.withdrawals.length} time(s)`} /></div>
      <Card title="How the counter adds up" right={last ? `Since ${when(last.ts)}` : 'Since the start'}>
        <Line label="Opening cash">{E.rs(c.opening)}</Line><Line label="Snooker, paid in cash">{E.rs(c.snooker)}</Line><Line label="Old credit received">{E.rs(c.old)}</Line><Line label="Canteen, paid in cash">{E.rs(c.canteen)}</Line>
        <Line label="Expenses paid from counter">- {E.rs(c.expenses)}</Line>{c.refunds > 0 && <Line label="Refunds from corrections">- {E.rs(c.refunds)}</Line>}<Line label="Cash withdrawn" sub="Not an expense">- {E.rs(c.withdrawn)}</Line>
        <Line label="Cash in counter" strong>{E.rs(c.expected)}</Line>
      </Card>
      {c.withdrawals.length > 0 && <Card title="Withdrawals">{c.withdrawals.map(w => <Line key={w.id} label={w.note || 'Withdrawal'} sub={`${when(w.ts)} · ${w.by}`}>{E.rs(w.amount)}</Line>)}</Card>}
    </>}
    <Card title="End of day">
      <p className="mut small">The day does not change at midnight. It ends only when you close it here.</p>
      <p className="mut small">Count the cash in the drawer.{playing > 0 && ` ${playing} game(s) are still running.`}</p>
      <Btn onClick={() => setDlg('close')}>Close the day</Btn>
    </Card>
    {owner && b.closings.length > 0 && <Card title="Past closings">
      <Grid empty="" head={['Closed', 'By', 'Expected', 'Counted', 'Difference', 'Withdrawn', 'Left']} rows={[...b.closings].reverse().slice(0, 30).map(x => [when(x.ts), x.by, E.rs(x.expected), E.rs(x.counted), <span key="d" className={x.counted < x.expected ? 'bad' : ''}>{E.rs(x.counted - x.expected)}</span>, E.rs(x.taken), E.rs(x.left)])} />
      {last!.left > 0 && <Btn kind="soft" onClick={() => setDlg('after')}>Withdraw from what was left</Btn>}
    </Card>}
    {dlg === 'wd' && <Modal title="Withdraw cash" onClose={shut}>
      <Line label="Cash in counter"><b>{E.rs(c.expected)}</b></Line><Num label="Amount" value={amt} onChange={setAmt} /><Field label="Note, optional" value={note} onChange={setNote} />
      <Btn onClick={() => { if (act((_, br, u) => E.withdraw(br, n(amt), note, u), 'Withdrawal saved')) shut(); }}>Save withdrawal</Btn>
    </Modal>}
    {dlg === 'close' && <Modal title="Close the day" onClose={shut}>
      <Num label="Counted cash" value={counted} onChange={setCounted} />
      {owner && <><Num label="Withdraw now" value={taken} onChange={setTaken} /><Line label="Stays for next day">{E.rs((n(counted) || 0) - (n(taken) || 0))}</Line></>}
      <Btn onClick={() => { if (act((_, br, u) => E.closeDay(br, n(counted), owner ? n(taken || '0') : 0, u), 'Day closed')) shut(); }}>Close day</Btn>
    </Modal>}
    {dlg === 'after' && <Modal title="Withdraw after closing" onClose={shut}>
      <Line label="Left in counter">{E.rs(last!.left)}</Line><Num label="Amount" value={amt} onChange={setAmt} />
      <Btn onClick={() => { if (act((_, br, u) => E.takeAfterClose(br, n(amt), u), 'Withdrawal saved')) shut(); }}>Save</Btn>
    </Modal>}
    {dlg === 'open' && <Modal title="Opening cash" onClose={shut}>
      <p className="mut small">{last ? 'After the first closing, opening cash is what was left last time.' : 'Cash in the drawer before the first sale.'}</p>
      <Num label="Amount" value={amt} onChange={setAmt} />
      <Btn onClick={() => { if (act((_, br) => { E.need(!br.closings.length, 'Opening cash now comes from the last closing'); E.need(n(amt) >= 0, 'Enter the amount'); br.opening = n(amt); }, 'Saved')) shut(); }}>Save</Btn>
    </Modal>}
  </>;
}

export const CATEGORIES = ['Rent', 'Electricity', 'Salaries', 'Repairs', 'Table cloth', 'Cues and balls', 'Other'];
export function Expenses() {
  const { branch: b, user, act } = useApp();
  const owner = user!.role === 'owner';
  const [open, setOpen] = useState(false), [cat, setCat] = useState(CATEGORIES[0]), [amt, setAmt] = useState(''), [note, setNote] = useState(''), [from, setFrom] = useState(1);
  const list = [...b.expenses].reverse().filter(x => owner || x.ts > (E.days(b).lastClose ?? 0)).slice(0, 100);
  return <>
    <Head title="Expenses" sub={b.name}><Btn onClick={() => setOpen(true)}>+ Add expense</Btn></Head>
    <Card><Grid empty="No expenses yet." head={['Date', 'Category', 'Note', 'Paid from', 'By', 'Amount']} rows={list.map(x => [when(x.ts), x.category, x.note || '-', x.fromCounter ? 'Counter' : 'Other', x.by, E.rs(x.amount)])} /></Card>
    {open && <Modal title="Add expense" onClose={() => setOpen(false)}>
      <Picks label="Category" options={CATEGORIES.map(c => [c, c])} value={cat} onChange={setCat} />
      <Num label="Amount" value={amt} onChange={setAmt} /><Field label="Note, optional" value={note} onChange={setNote} />
      <Picks label="Paid from" options={[[1, 'Cash counter'], [0, 'Somewhere else']]} value={owner ? from : 1} onChange={v => owner && setFrom(v)} />
      <Btn onClick={() => { if (act((_, br, u) => E.addExpense(br, cat, note, n(amt), owner ? !!from : true, u), 'Expense saved')) { setOpen(false); setAmt(''); setNote(''); } }}>Save</Btn>
    </Modal>}
  </>;
}
