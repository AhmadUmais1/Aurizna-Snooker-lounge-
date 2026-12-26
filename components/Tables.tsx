'use client';
import { useState } from 'react';
import { Share } from '@capacitor/share';
import { useApp } from '../lib/store.tsx';
import * as E from '../lib/engine.ts';
import type { Bill, Branch, Table } from '../lib/types.ts';
import { Btn, Card, Empty, Field, Head, Line, Modal, Num, Picks, Pill, clock, dur, n, useNow, when } from './ui.tsx';

export function Tables() {
  const { branch: b } = useApp(), now = useNow();
  const [start, setStart] = useState(''), [open, setOpen] = useState(''), [bill, setBill] = useState('');
  const running = Object.values(b.sessions), waiting = b.bills.filter(x => x.status === 'unpaid');
  return <>
    <Head title="Tables" sub={`${b.name} · ${running.length} of ${b.tables.length} in play`} />
    {waiting.length > 0 && <Card title="Waiting for payment">{waiting.map(x => <Line key={x.id} label={`${x.who.map(w => E.label(b, w)).join(' & ')}`} sub={`Bill ${x.no} · ${x.tname}`}><b>{E.rs(x.final)}</b> <Btn small onClick={() => setBill(x.id)}>Take payment</Btn></Line>)}</Card>}
    <div className="tables">{b.tables.map(t => {
      const s = b.sessions[t.id];
      return <section key={t.id} className={'card table' + (s ? ' busy' : '')}>
        <div className="row"><h2>{t.name}</h2><Pill kind={s ? 'ok' : ''}>{s ? 'In play' : 'Available'}</Pill></div>
        <div className="who"><b>{s ? s.gname + (s.dbl ? ' double' : '') : 'No game'}</b><span className="mut small">{s ? s.teams.map((_, i) => E.side(b, s, i)).join(' vs ') : E.gamesOn(b, t).map(g => g.name).join(', ')}</span></div>
        <div className="row base"><b className="timer">{s ? dur(now - s.start) : '00:00'}</b>{s && <b>{E.rs(E.runningAmount(s, now))}</b>}</div>
        {s ? <Btn onClick={() => setOpen(t.id)}>Open game</Btn> : <Btn kind="soft" onClick={() => setStart(t.id)}>Start game</Btn>}
      </section>;
    })}</div>
    {start && <Start table={b.tables.find(t => t.id === start)!} onClose={started => { setStart(''); if (started) setOpen(start); }} />}
    {open && b.sessions[open] && <Game tid={open} onClose={() => setOpen('')} onBills={ids => { setOpen(''); if (ids[0]) setBill(ids[0]); }} />}
    {bill && <Pay id={bill} onClose={() => setBill('')} />}
  </>;
}

export const Names = ({ b }: { b: Branch }) => <datalist id="players">{b.players.map(p => <option key={p.id} value={`${p.name} (${p.code})`} />)}</datalist>;

function Start({ table, onClose }: { table: Table; onClose(started: boolean): void }) {
  const { branch: b, act } = useApp();
  const games = E.gamesOn(b, table);
  const [gid, setG] = useState(games[0]?.id ?? ''), [dbl, setDbl] = useState(0), [mode, setMode] = useState<'single' | 'session' | 'final'>('single');
  const [bestOf, setBest] = useState('5'), [size, setSize] = useState('3'), [names, setNames] = useState(['', '']), [count, setCount] = useState(2);
  const g = games.find(x => x.id === gid), century = g?.by === 'minute', need = century ? count : dbl ? 4 : 2;
  const label = (i: number) => century ? `Player ${i + 1}` : dbl ? `Team ${i < 2 ? 1 : 2}, player ${(i % 2) + 1}` : `Player ${i + 1}`;
  const go = () => { if (act((_, br) => E.startGame(br, { tid: table.id, gid, dbl: !!dbl, mode, bestOf: n(bestOf), finalSize: n(size), names: Array.from({ length: need }, (_, i) => names[i] ?? '') }))) onClose(true); };
  if (!g) return <Modal title={table.name} onClose={() => onClose(false)}><Empty>No game is switched on for this table. Change it under Rates.</Empty></Modal>;
  return <Modal title={`Start on ${table.name}`} onClose={() => onClose(false)}>
    <Picks label="Game" options={games.map(x => [x.id, `${x.name} · ${E.rs(E.rateOf(table, x, !!dbl))}${x.by === 'minute' ? '/min' : ''}`])} value={gid} onChange={setG} />
    {!century && <Picks label="Players" options={[[0, 'Single'], [1, 'Double (2 v 2)']]} value={dbl} onChange={setDbl} />}
    {!century && <Picks label="How to play" options={[['single', 'Single game'], ['session', 'Session'], ['final', 'Final']]} value={mode} onChange={setMode} />}
    {!century && mode === 'session' && <Num label="Best of" value={bestOf} onChange={setBest} />}
    {!century && mode === 'final' && <Num label="Final size (3 means 3-3, one deciding frame)" value={size} onChange={setSize} />}
    <Names b={b} />
    {Array.from({ length: need }, (_, i) => <Field key={i} label={label(i)} placeholder="Name or code" list="players" value={names[i] ?? ''} onChange={v => setNames(a => { const c = [...a]; c[i] = v; return c; })} />)}
    {century && <Btn kind="soft" onClick={() => setCount(count + 1)}>+ Add player</Btn>}
    <Btn onClick={go}>Start game</Btn>
  </Modal>;
}

function Game({ tid, onClose, onBills }: { tid: string; onClose(): void; onBills(ids: string[]): void }) {
  const { branch: b, act, user } = useApp(), now = useNow();
  const s = b.sessions[tid], t = b.tables.find(x => x.id === tid)!;
  const [ask, setAsk] = useState<'' | 'final' | 'cancel' | 'end' | 'lost0' | 'lost1'>('');
  const [size, setSize] = useState(''), [why, setWhy] = useState(''), [payers, setPayers] = useState<number[]>([]);
  const settle = (fn: (br: Branch, by: string) => Bill[]) => { let ids: string[] = []; if (act((_, br, u) => { ids = fn(br, u.name).map(x => x.id); })) onBills(ids); };
  const lost = (i: 0 | 1) => { let ids: string[] = [], over = false; if (act((_, br, u) => { ids = E.frameLost(br, tid, i, u.name).map(x => x.id); over = !br.sessions[tid]; })) { setAsk(''); if (over) onBills(ids); } };
  const century = s.by === 'minute';
  return <Modal title={`${t.name} · ${s.gname}${s.dbl ? ' double' : ''}`} onClose={onClose}>
    <div className="center-col">
      <Pill kind="ok">{century ? `${E.rs(s.rate)} a minute` : s.mode === 'final' ? `Final ${s.finalSize}-${s.finalSize}, deciding frame` : s.mode === 'session' ? `Session, best of ${s.bestOf}` : `Frame ${s.frames.length + 1}`}</Pill>
      <b className="huge">{dur(now - (century ? s.start : s.frameStart))}</b>
      <span className="mut small">Started {clock(s.start)}{!century && ` · frame started ${clock(s.frameStart)}`}</span>
      {century && <b className="big">{E.rs(E.centuryAmount(s, now))}</b>}
    </div>
    {century ? <>
      {s.teams.map((_, i) => <Line key={i} label={E.side(b, s, i)} />)}
      <Btn onClick={() => setAsk('end')}>End century</Btn>
    </> : <>
      <div className="score">{([0, 1] as const).map(i => <div key={i}><span className="small">{E.side(b, s, i)}</span><b>{s.tally[i]}</b><span className="mut small">frames lost</span></div>)}</div>
      {([0, 1] as const).map(i => <Btn key={i} onClick={() => s.mode === 'single' ? lost(i) : setAsk(`lost${i}`)}>{E.side(b, s, i)} lost this frame</Btn>)}
      <div className="two">
        {s.mode === 'single' && <Btn kind="soft" onClick={() => setAsk('final')}>Call a final</Btn>}
        <Btn kind="soft" disabled={!s.frames.length} onClick={() => act((_, br) => E.undoFrame(br, tid))}>Undo last frame</Btn>
      </div>
      {s.frames.length > 0 && <Btn kind="soft" onClick={() => setAsk('end')}>{s.mode === 'single' ? 'End game and charge' : 'Leave midway and charge'}</Btn>}
    </>}
    <Btn kind="bad" onClick={() => setAsk('cancel')}>Cancel game</Btn>

    {(ask === 'lost0' || ask === 'lost1') && <Modal title="Confirm result" onClose={() => setAsk('')}>
      <p>{E.side(b, s, ask === 'lost0' ? 0 : 1)} lost this frame?</p>
      <p className="mut small">This can end the game and make the bill.</p>
      <Btn onClick={() => lost(ask === 'lost0' ? 0 : 1)}>Yes, save</Btn>
    </Modal>}
    {ask === 'final' && <Modal title="Call a final" onClose={() => setAsk('')}>
      <Num label="Final size (4 means 4-4, one deciding frame)" value={size} onChange={setSize} />
      {Number(size) > 0 && ([0, 1] as const).map(l => { const r = E.finalResult(s.tally, Number(size), l); return <Line key={l} label={`If ${E.side(b, s, l)} loses`} sub={`${E.side(b, s, 1 - l)} ${r[1 - l] < 0 ? `gets ${-r[1 - l]} in advance` : `pays ${r[1 - l]}`}`}><b>pays {r[l]}</b></Line>; })}
      <Btn onClick={() => { if (act((_, br) => E.callFinal(br, tid, n(size)))) setAsk(''); }}>Start the final</Btn>
    </Modal>}
    {ask === 'end' && <Modal title={century ? 'Who pays?' : 'End the game?'} onClose={() => setAsk('')}>
      {century ? <>
        <p className="mut small">Choose one or more. Several players split the bill.</p>
        <div className="picks">{s.teams.map((_, i) => <button type="button" key={i} className="pick" aria-pressed={payers.includes(i)} onClick={() => setPayers(payers.includes(i) ? payers.filter(x => x !== i) : [...payers, i])}>{E.side(b, s, i)}</button>)}</div>
        <Btn onClick={() => settle((br, by) => E.endCentury(br, tid, payers, by))}>Charge {E.rs(E.centuryAmount(s, now))}</Btn>
      </> : <>
        {([0, 1] as const).map(i => <Line key={i} label={E.side(b, s, i)} sub={`${s.tally[i]} frames`}><b>{E.rs(s.tally[i] * s.rate)}</b></Line>)}
        <p className="mut small">Each side pays for its own lost frames.</p>
        <Btn onClick={() => settle((br, by) => E.settle(br, tid, by))}>Charge now</Btn>
      </>}
      <Btn kind="soft" onClick={() => setAsk('')}>Continue playing</Btn>
    </Modal>}
    {ask === 'cancel' && <Modal title="Cancel game?" onClose={() => setAsk('')}>
      <p className="mut small">No bill is made. The owner sees cancelled games.</p>
      <Field label="Why?" value={why} onChange={setWhy} />
      <Btn kind="bad" onClick={() => { if (act((_, br) => E.cancelGame(br, tid, why, user!.name))) onClose(); }}>Cancel the game</Btn>
    </Modal>}
  </Modal>;
}

const receipt = (club: string, b: Branch, x: Bill) => [
  club, b.name, `Bill ${x.no} · ${when(x.paidAt ?? x.end)}`, x.who.map(w => w.name).join(' & '), `${x.tname} · ${x.gname}${x.dbl ? ' double' : ''}`,
  `${x.by === 'minute' ? `${x.qty} minutes` : `${x.qty} frames`} : ${E.rs(x.amount)}`,
  x.advUsed ? `Advance frames used: ${x.advUsed}` : '', x.discount ? `Discount: ${E.rs(x.discount)}` : '', `Total: ${E.rs(x.final)}`,
  x.status === 'paid' ? `Paid: ${E.rs(x.received)}${x.oldPaid ? ` (includes ${E.rs(x.oldPaid)} old credit)` : ''}${x.onCredit ? `, on credit ${E.rs(x.onCredit)}` : ''}` : 'Not paid yet',
].filter(Boolean).join('\n');

export function Pay({ id, onClose }: { id: string; onClose(): void }) {
  const { branch: b, state, act, user, say } = useApp();
  const x = b.bills.find(y => y.id === id);
  const [got, setGot] = useState<string | null>(null), [code, setCode] = useState(''), [off, setOff] = useState(''), [why, setWhy] = useState(''), [adv, setAdv] = useState('');
  if (!x) return null;
  const old = Math.max(0, E.creditOf(b, x.payer)), have = x.by === 'frame' ? E.advanceOf(b, x.payer, x.gid, x.dbl) : 0;
  const amount = got ?? String(x.final);
  const share = async () => {
    const text = receipt(state.club, b, x);
    try {
      if ((await Share.canShare()).value) await Share.share({ title: `Bill ${x.no}`, text });
      else { await navigator.clipboard.writeText(text); say('Bill copied'); }
    } catch (e) { if (!/cancel|abort/i.test(String(e))) say('Could not share the bill', true); }
  };
  if (x.status === 'paid') return <Modal title="Payment saved" onClose={onClose}>
    <pre className="slip">{receipt(state.club, b, x)}</pre>
    <Btn onClick={share}>Share bill</Btn><Btn kind="soft" onClick={onClose}>Done, no bill</Btn>
    <details><summary>Something wrong with this bill?</summary><Field label="What is wrong?" value={why} onChange={setWhy} /><Btn kind="soft" onClick={() => { if (act((_, br, u) => E.askCorrection(br, id, why, u), 'Sent to the owner')) onClose(); }}>Ask the owner to correct it</Btn></details>
  </Modal>;
  return <Modal title={`Bill ${x.no}`} onClose={onClose}>
    {x.who.length > 1 && <Picks label="Who is paying" options={x.who.map(w => [w.id, E.label(b, w)])} value={x.payer} onChange={pid => { if (act((_, br) => E.setPayer(br, id, pid))) setGot(null); }} />}
    <Line label={x.who.map(w => E.label(b, w)).join(' & ')} sub={`${x.tname} · ${x.gname}${x.dbl ? ' double' : ''}`} />
    <Line label={x.by === 'minute' ? `${x.qty} min` : `${x.qty} frames × ${E.rs(x.rate)}`}>{E.rs(x.amount)}</Line>
    {x.advUsed > 0 && <Line label={`${x.advUsed} advance frames used`}>- {E.rs(x.amount - x.discount - x.final)}</Line>}
    {x.discount > 0 && <Line label={x.reason}>- {E.rs(x.discount)}</Line>}
    <Line label="This bill" strong>{E.rs(x.final)}</Line>
    {old > 0 && <><Line label="Previous credit">{E.rs(old)}</Line><Line label="Total due" strong>{E.rs(x.final + old)}</Line></>}
    {have > 0 && <div className="add"><Num label={`Has ${have} advance frames. Ask before using.`} value={adv} onChange={setAdv} /><Btn kind="soft" onClick={() => { if (act((_, br, u) => E.useAdvance(br, id, n(adv), u.name))) { setAdv(''); setGot(null); } }}>Use</Btn></div>}
    {E.can(user!, 'promo') && <div className="add"><Field label="Promo code" value={code} onChange={setCode} /><Btn kind="soft" onClick={() => { if (act((_, br, u) => E.applyPromo(br, id, code, u), 'Code applied')) setGot(null); }}>Apply</Btn></div>}
    {E.can(user!, 'discount') && <details><summary>Give a discount</summary><Num label="Amount" value={off} onChange={setOff} /><Field label="Reason" value={why} onChange={setWhy} /><Btn kind="soft" onClick={() => { if (act((_, br, u) => E.discount(br, id, n(off), why, u))) setGot(null); }}>Apply discount</Btn></details>}
    <Num label="Paying now" value={amount} onChange={setGot} />
    {n(amount) < x.final && <Line label="Goes on credit">{E.rs(x.final - (n(amount) || 0))}</Line>}
    <div className="two">{(['cash', 'online'] as const).map(m => <Btn key={m} onClick={() => act((_, br, u) => E.pay(br, id, n(amount), m, u))}>{m === 'cash' ? 'Cash' : 'Online'}</Btn>)}</div>
    <Btn kind="soft" onClick={onClose}>Pay later</Btn>
  </Modal>;
}
