export type Perm = 'games' | 'canteen' | 'credit' | 'expense' | 'discount' | 'promo' | 'rates' | 'history' | 'reports';
export const PERMS: [Perm, string, boolean][] = [
  ['games', 'Run games and take payments', true], ['canteen', 'Record canteen sales', true],
  ['credit', 'Give credit, up to a limit', true], ['promo', 'Apply a valid promo code', true],
  ['expense', 'Add small expenses', false], ['discount', 'Give discounts', false],
  ['rates', 'Edit rates and tables', false], ['history', 'See history and sales totals', false],
  ['reports', 'See reports and profit', false],
];
export interface User { id: string; name: string; pin: string; role: 'owner' | 'employee'; branchId: string; active: boolean; perms: Partial<Record<Perm, boolean>>; limit: number }
export interface GameType { id: string; name: string; by: 'frame' | 'minute'; rate: number; min: number; off?: boolean }
export interface Table { id: string; name: string; games: Record<string, { off?: boolean; rate?: number }> }
export interface Player { id: string; name: string; code: string; saved: boolean; seen: number }
export interface Who { id: string; name: string }
export interface Frame { start: number; end: number; loser: 0 | 1; final: number }
export interface Session { tid: string; gid: string; gname: string; by: 'frame' | 'minute'; dbl: boolean; rate: number; min: number; mode: 'single' | 'session' | 'final'; bestOf: number; finalSize: number; teams: Who[][]; tally: [number, number]; frames: Frame[]; start: number; frameStart: number }
export interface Bill { id: string; no: number; tid: string; tname: string; gid: string; gname: string; by: 'frame' | 'minute'; dbl: boolean; rate: number; qty: number; amount: number; who: Who[]; payer: string; start: number; end: number; advUsed: number; discount: number; reason: string; promo: string; final: number; status: 'unpaid' | 'paid'; method?: 'cash' | 'online'; received: number; onCredit: number; oldPaid: number; oldBalance: number; paidAt?: number; by_: string }
export interface Money { id: string; ts: number; by: string }
export interface Credit extends Money { pid: string; amount: number; note: string; method?: 'cash' | 'online' }
export interface Advance extends Money { pid: string; gid: string; dbl: boolean; n: number; note: string }
export interface Item { id: string; name: string; price: number; stock: number }
export interface Sale extends Money { lines: { name: string; qty: number; price: number }[]; total: number; method: 'cash' | 'online' }
export interface Expense extends Money { category: string; note: string; amount: number; fromCounter: boolean }
export interface Withdrawal extends Money { amount: number; note: string }
export interface Closing extends Money { expected: number; counted: number; taken: number; left: number }
export interface Played extends Money { tname: string; gname: string; teams: Who[][]; frames: number; start: number; times: Frame[]; shortest: number; result: string; cancelled: boolean }
export interface Promo { code: string; percent: number; monthly: number; expires: number; owner: string; active: boolean }
export interface PromoUse extends Money { code: string; billId: string }
export interface Correction extends Money { billId: string; note: string; status: 'open' | 'approved' | 'rejected' }
export interface Refund extends Money { amount: number; note: string }
export interface Branch { id: string; name: string; opening: number; games: GameType[]; tables: Table[]; players: Player[]; sessions: Record<string, Session>; bills: Bill[]; credit: Credit[]; advance: Advance[]; items: Item[]; sales: Sale[]; expenses: Expense[]; withdrawals: Withdrawal[]; closings: Closing[]; played: Played[]; promos: Promo[]; promoUses: PromoUse[]; corrections: Correction[]; refunds: Refund[]; billNo: number; codeNo: number }
export type Repeat = 'once' | 'daily' | 'weekly' | 'monthly' | '3months' | '6months';
export interface Reminder { id: string; title: string; note: string; branchId: string; first: number; due: number; repeat: Repeat; snooze?: number }
export interface Done { id: string; title: string; branchId: string; at: number }
export interface Log extends Money { branchId: string; text: string }
export interface Review extends Money { text: string }
export interface State { v: 1; club: string; users: User[]; branches: Branch[]; reminders: Reminder[]; done: Done[]; log: Log[]; /** Changes another phone beat to the database. The owner checks these. */ review?: Review[]; /** Ids of the latest saved changes, so none is applied twice. */ applied?: string[] }
