// Android notifications for reminders. In a browser this does nothing; the app shows due reminders itself.
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { upcoming } from './reminders.ts';
import type { State } from './types.ts';

export const native = () => Capacitor.isNativePlatform();
const num = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7) & 0x7fffffff;
let queue: Promise<unknown> = Promise.resolve();

export function syncNotifications(state: State) {
  if (!native()) return;
  queue = queue.then(async () => {
    let perm = await LocalNotifications.checkPermissions();
    if (perm.display === 'prompt') perm = await LocalNotifications.requestPermissions();
    if (perm.display !== 'granted') return;
    const pending = await LocalNotifications.getPending();
    if (pending.notifications.length) await LocalNotifications.cancel({ notifications: pending.notifications.map(n => ({ id: n.id })) });
    const notifications = state.reminders.flatMap(r => upcoming(r).map(at => ({
      id: num(r.id + at), title: `${r.title} is due`,
      body: [state.branches.find(b => b.id === r.branchId)?.name ?? 'Both branches', r.note].filter(Boolean).join(' · '),
      schedule: { at: new Date(at), allowWhileIdle: true }, actionTypeId: 'reminder', extra: { reminder: r.id },
    })));
    if (notifications.length) await LocalNotifications.schedule({ notifications });
  }).catch(e => console.error('Could not schedule reminders', e));
}

export function onNotification(handle: (action: string, reminderId: string) => void) {
  if (!native()) return () => {};
  LocalNotifications.registerActionTypes({ types: [{ id: 'reminder', actions: [{ id: 'done', title: 'Done', foreground: true }, { id: 'later', title: 'Later', foreground: true }] }] });
  const l = LocalNotifications.addListener('localNotificationActionPerformed', e => handle(e.actionId, e.notification.extra?.reminder));
  return () => { l.then(x => x.remove()); };
}
