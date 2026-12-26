'use client';
import { useEffect, useId, useState, type ReactNode } from 'react';

export const Card = ({ title, right, children, className = '' }: { title?: ReactNode; right?: ReactNode; children?: ReactNode; className?: string }) =>
  <section className={'card ' + className}>{(title || right) && <div className="row"><h2>{title}</h2><span className="mut small">{right}</span></div>}{children}</section>;
export const Kpi = ({ label, value, note, bad }: { label: string; value: ReactNode; note?: ReactNode; bad?: boolean }) =>
  <section className="card kpi"><span className="mut small">{label}</span><b>{value}</b>{note && <span className={'small ' + (bad ? 'bad' : 'mut')}>{note}</span>}</section>;
export const Btn = ({ children, kind = 'main', onClick, disabled, small }: { children: ReactNode; kind?: 'main' | 'soft' | 'bad'; onClick?: () => void; disabled?: boolean; small?: boolean }) =>
  <button type="button" className={`btn ${kind}${small ? ' sm' : ''}`} onClick={onClick} disabled={disabled}>{children}</button>;
export const Pill = ({ children, kind = '' }: { children: ReactNode; kind?: '' | 'ok' | 'bad' | 'warn' }) => <span className={'pill ' + kind}>{children}</span>;

export function Field({ label, value, onChange, type = 'text', mode, placeholder, list, maxLength = 60 }: { maxLength?: number; label: string; value: string; onChange(v: string): void; type?: string; mode?: 'numeric' | 'text'; placeholder?: string; list?: string }) {
  const id = useId();
  return <div className="field"><label htmlFor={id}>{label}</label><input id={id} type={type} inputMode={mode} value={value} placeholder={placeholder} list={list} autoComplete="off" maxLength={maxLength} onChange={e => onChange(e.target.value)} /></div>;
}
export const Num = (p: { label: string; value: string; onChange(v: string): void; placeholder?: string }) => <Field {...p} maxLength={8} mode="numeric" onChange={v => p.onChange(v.replace(/\D/g, ''))} />;
/** Empty or non-numeric text becomes NaN, so the rules refuse it instead of reading it as zero. */
export const n = (s: string) => s.trim() === '' ? NaN : Number(s);

export function Picks<T extends string | number>({ label, options, value, onChange }: { label?: string; options: [NoInfer<T>, string][]; value: T; onChange(v: NoInfer<T>): void }) {
  return <div className="field">{label && <span className="lab">{label}</span>}<div className="picks" role="group" aria-label={label}>{options.map(([v, t]) => <button type="button" key={v} aria-pressed={v === value} className="pick" onClick={() => onChange(v)}>{t}</button>)}</div></div>;
}
export function Modal({ title, onClose, children }: { title: string; onClose(): void; children: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [onClose]);
  return <div className="veil"><div role="dialog" aria-modal="true" aria-label={title} className="modal"><div className="row"><h2 className="big">{title}</h2><button type="button" className="x" aria-label="Close" onClick={onClose}>×</button></div>{children}</div></div>;
}
export const Line = ({ label, sub, children, strong }: { label: ReactNode; sub?: ReactNode; children?: ReactNode; strong?: boolean }) =>
  <div className={'line' + (strong ? ' strong' : '')}><span><span>{label}</span>{sub && <span className="mut small block">{sub}</span>}</span><span className="end">{children}</span></div>;
export const Empty = ({ children }: { children: ReactNode }) => <p className="empty">{children}</p>;
export function Grid({ head, rows, empty }: { head: string[]; rows: ReactNode[][]; empty: string }) {
  if (!rows.length) return <Empty>{empty}</Empty>;
  // On a phone every row turns into a small card, using the column names as labels.
  return <table><thead><tr>{head.map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} data-l={head[j]}>{c}</td>)}</tr>)}</tbody></table>;
}
export function useNow(ms = 1000) {
  const [now, set] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => set(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}
export const Head = ({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) =>
  <div className="head"><div><h1>{title}</h1>{sub && <span className="mut small">{sub}</span>}</div><div className="acts">{children}</div></div>;

export const clock = (t: number) => new Date(t).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true });
export const day = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: new Date(t).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
export const when = (t: number) => new Date(t).toDateString() === new Date().toDateString() ? 'Today, ' + clock(t) : `${day(t)}, ${clock(t)}`;
export const dur = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), two = (x: number) => String(x).padStart(2, '0'); return (h ? h + ':' : '') + two(Math.floor(s / 60) % 60) + ':' + two(s % 60); };
export const startOfDay = (t = Date.now()) => new Date(t).setHours(0, 0, 0, 0);
