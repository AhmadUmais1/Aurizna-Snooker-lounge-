// Owner reminders: due dates, repeats, snooze.
import { need, uid } from './engine.ts';
import type { Reminder, Repeat, State } from './types.ts';

export const REPEATS: [Repeat, string][] = [['once', 'Once'], ['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly'], ['3months', 'Every 3 months'], ['6months', 'Every 6 months']];
const MONTHS: Partial<Record<Repeat, number>> = { monthly: 1, '3months': 3, '6months': 6 };

/** The n-th time after the first one. Month ends are clamped (31 Jan, 28 Feb, 31 Mar). */
export function occurrence(first: number, repeat: Repeat, n: number) {
  const d = new Date(first);
  if (repeat === 'daily') d.setDate(d.getDate() + n);
  if (repeat === 'weekly') d.setDate(d.getDate() + 7 * n);
  const step = MONTHS[repeat];
  if (step) {
    const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + step * n);
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  }
  return d.getTime();
}
export function nextAfter(r: Pick<Reminder, 'first' | 'repeat'>, after: number) {
  let n = 0, t = r.first;
  while (t <= after && r.repeat !== 'once') t = occurrence(r.first, r.repeat, ++n);
  return t;
}
export const alertAt = (r: Reminder) => r.snooze ?? r.due;
export const isDue = (r: Reminder, now = Date.now()) => r.due <= now;

export function saveReminder(s: State, r: { id?: string; title: string; note: string; branchId: string; first: number; repeat: Repeat }, now = Date.now()) {
  need(r.title.trim(), 'Write what to remind you about');
  need(r.title.trim().length >= 2, 'The reminder is too short');
  need(Number.isFinite(r.first), 'Choose a date and time');
  const old = s.reminders.find(x => x.id === r.id);
  const moved = !old || old.first !== r.first || old.repeat !== r.repeat;
  need(!moved || r.first > now, 'Choose a time in the future');
  const next: Reminder = { id: old?.id ?? uid(), title: r.title.trim(), note: r.note.trim(), branchId: r.branchId, first: r.first, repeat: r.repeat, due: moved ? r.first : old.due, snooze: moved ? undefined : old.snooze };
  s.reminders = [...s.reminders.filter(x => x.id !== next.id), next];
}
export function markDone(s: State, id: string, now = Date.now()) {
  const r = s.reminders.find(x => x.id === id); need(r, 'This reminder was removed');
  s.done = [{ id: uid(), title: r.title, branchId: r.branchId, at: now }, ...s.done].slice(0, 50);
  if (r.repeat === 'once') { s.reminders = s.reminders.filter(x => x.id !== id); return; }
  r.due = nextAfter(r, Math.max(now, r.due)); r.snooze = undefined;
}
export function snooze(s: State, id: string, until: number) {
  const r = s.reminders.find(x => x.id === id); need(r, 'This reminder was removed');
  r.snooze = until;
}
export const removeReminder = (s: State, id: string) => { s.reminders = s.reminders.filter(x => x.id !== id); };
/** Times to hand to Android, a few repeats ahead, so alerts keep coming if the app stays closed. */
export function upcoming(r: Reminder, now = Date.now(), count = 6) {
  const out = alertAt(r) > now ? [alertAt(r)] : [];
  let t = Math.max(now, r.due);
  while (r.repeat !== 'once' && out.length < count) { t = nextAfter(r, t); out.push(t); }
  return out;
}
