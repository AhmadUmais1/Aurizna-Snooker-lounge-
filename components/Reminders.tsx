'use client';
import { useState } from 'react';
import { useApp } from '../lib/store.tsx';
import * as R from '../lib/reminders.ts';
import type { Reminder, Repeat } from '../lib/types.ts';
import { Btn, Card, Field, Head, Kpi, Line, Modal, Picks, Pill, startOfDay, useNow, when } from './ui.tsx';

const QUICK = ['Table cleaning', 'AC service', 'Table cloth', 'Rent', 'Electricity bill'];
const two = (x: number) => String(x).padStart(2, '0');
const dateText = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
const timeText = (t: number) => { const d = new Date(t); return `${two(d.getHours())}:${two(d.getMinutes())}`; };

export function Reminders() {
  const { state, act } = useApp(), now = useNow(15000);
  const [form, setForm] = useState<{ id?: string; title: string; note: string; branchId: string; date: string; time: string; repeat: Repeat } | null>(null);
  const [later, setLater] = useState('');
  const list = [...state.reminders].sort((a, b) => a.due - b.due);
  const where = (id: string) => state.branches.find(b => b.id === id)?.name ?? 'Both branches';
  const repeat = (r: Repeat) => R.REPEATS.find(x => x[0] === r)![1];
  const open = (r?: Reminder) => {
    const t = r?.first ?? new Date(now + 3600e3).setMinutes(0, 0, 0);
    setForm({ id: r?.id, title: r?.title ?? '', note: r?.note ?? '', branchId: r?.branchId ?? state.branches[0].id, date: dateText(t), time: timeText(t), repeat: r?.repeat ?? 'once' });
  };
  const at = (days: number, hour: number) => { const d = new Date(startOfDay(now)); d.setDate(d.getDate() + days); d.setHours(hour); return d.getTime(); };
  const due = list.filter(r => R.isDue(r, now)).length, today = list.filter(r => r.due < at(1, 0)).length, week = list.filter(r => r.due < at(7, 0)).length;
  return <>
    <Head title="Reminders" sub="Only the owner sees these"><Btn onClick={() => open()}>+ Add reminder</Btn></Head>
    <div className="kpis"><Kpi label="Due now" value={due} bad={due > 0} note={due ? 'Waiting for you' : 'Nothing waiting'} /><Kpi label="Today" value={today} /><Kpi label="Next 7 days" value={week} /><Kpi label="All active" value={list.length} /></div>
    <Card title="Your reminders">{list.length ? list.map(r => <div key={r.id} className="rem">
      <div className="row"><b>{r.title}</b><Pill kind={R.isDue(r, now) ? 'bad' : r.due < at(1, 0) ? 'ok' : ''}>{R.isDue(r, now) ? 'Due now' : r.due < at(1, 0) ? 'Today' : 'Coming'}</Pill></div>
      <span className="mut small">{where(r.branchId)} · {when(r.due)} · {repeat(r.repeat)}{r.snooze && r.snooze > now ? ` · alert again ${when(r.snooze)}` : ''}{r.note && ` · ${r.note}`}</span>
      <div className="acts"><Btn small onClick={() => act(s => R.markDone(s, r.id), 'Marked done')}>Done</Btn>{R.isDue(r, now) && <Btn small kind="soft" onClick={() => setLater(r.id)}>Later</Btn>}<Btn small kind="soft" onClick={() => open(r)}>Edit</Btn><Btn small kind="bad" onClick={() => { if (confirm(`Delete "${r.title}" and all its repeats?`)) act(s => R.removeReminder(s, r.id), 'Reminder deleted'); }}>Delete</Btn></div>
    </div>) : <p className="empty">No reminders yet. Add one for table cleaning or AC service.</p>}</Card>
    {state.done.length > 0 && <Card title="Done recently">{state.done.slice(0, 8).map(d => <Line key={d.id} label={d.title} sub={where(d.branchId)}><span className="small">{when(d.at)}</span></Line>)}</Card>}
    {form && <Modal title={form.id ? 'Edit reminder' : 'Add reminder'} onClose={() => setForm(null)}>
      <Field label="Remind me about" placeholder="For example, AC service" value={form.title} onChange={title => setForm({ ...form, title })} />
      <Picks label="Quick pick" options={QUICK.map(q => [q, q])} value={form.title} onChange={title => setForm({ ...form, title })} />
      <Picks label="Branch" options={[...state.branches.map(b => [b.id, b.name] as [string, string]), ['both', 'Both']]} value={form.branchId} onChange={branchId => setForm({ ...form, branchId })} />
      <div className="two"><Field label="First date" type="date" value={form.date} onChange={date => setForm({ ...form, date })} /><Field label="Time" type="time" value={form.time} onChange={time => setForm({ ...form, time })} /></div>
      <Picks label="Repeat" options={R.REPEATS} value={form.repeat} onChange={r => setForm({ ...form, repeat: r })} />
      <Field label="Note, optional" value={form.note} onChange={note => setForm({ ...form, note })} />
      <Btn onClick={() => { if (act(s => R.saveReminder(s, { ...form, first: new Date(`${form.date}T${form.time}`).getTime() }), 'Reminder saved')) setForm(null); }}>Save reminder</Btn>
    </Modal>}
    {later && <Modal title="Remind me later" onClose={() => setLater('')}>
      {([['In 1 hour', now + 3600e3], ['Tonight, 11:00 pm', at(0, 23)], ['Tomorrow, 12:00 pm', at(1, 12)], ['Next week', at(7, 12)]] as const).filter(x => x[1] > now).map(([t, v]) => <Btn key={t} kind="soft" onClick={() => { if (act(s => R.snooze(s, later, v), 'We will remind you again')) setLater(''); }}>{t}</Btn>)}
    </Modal>}
  </>;
}
