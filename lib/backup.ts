// One copy of all records a day, saved on the owner's Android phone under Documents/Aurizna. The last 7 are kept.
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Preferences } from '@capacitor/preferences';
import { native } from './notify.ts';
import type { State } from './types.ts';

export async function backup(state: State, now = new Date()) {
  if (!native()) return;
  const today = now.toLocaleDateString('en-CA');
  try {
    if ((await Preferences.get({ key: 'aurizna-backup' })).value === today) return;
    const directory = Directory.Documents;
    await Filesystem.writeFile({ path: `Aurizna/backup-${today}.json`, data: JSON.stringify(state), directory, encoding: Encoding.UTF8, recursive: true });
    await Preferences.set({ key: 'aurizna-backup', value: today });
    const { files } = await Filesystem.readdir({ path: 'Aurizna', directory });
    for (const f of files.map(f => f.name).filter(n => /^backup-.*\.json$/.test(n)).sort().slice(0, -7)) await Filesystem.deleteFile({ path: `Aurizna/${f}`, directory });
  } catch (e) { console.error('Backup not saved', e); }
}
