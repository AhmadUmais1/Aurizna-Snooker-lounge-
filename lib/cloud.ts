// The shared database. The publishable key is meant to ship inside the app; the club code is what protects the records.
import type { Remote } from './sync.ts';

const URL = 'https://slmazufnfictvqlxpiln.supabase.co';
const KEY = 'sb_publishable_VdVGhhG89iidwmvq_-Xr8w_ROS70cyN';

const MESSAGES: Record<string, string> = {
  wrong_code: 'Wrong club code', short_code: 'The club code needs at least 10 characters',
  already_set_up: 'Records were already uploaded. Use Connect instead.', not_set_up: 'The database has no records yet',
};
export class CloudError extends Error {}
export class Offline extends Error {}

async function rpc(fn: string, body: object) {
  let res: Response;
  try {
    res = await fetch(`${URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
  } catch { throw new Offline('No internet'); }
  const data = await res.json().catch(() => null);
  if (res.ok && data) return data;
  if (res.status === 404) throw new CloudError('The database is not set up yet. Run the setup script in Supabase.');
  throw new CloudError(MESSAGES[data?.message] ?? `The database refused (${res.status})`);
}
export const cloud = (code: string): Remote & { create(state: unknown): Promise<{ version: number }> } => ({
  pull: have => rpc('aurizna_pull', { p_code: code, p_have: have }),
  push: (base, state) => rpc('aurizna_push', { p_code: code, p_base: base, p_state: state }),
  create: state => rpc('aurizna_create', { p_code: code, p_state: state }),
});
