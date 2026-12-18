import { bn } from './bn';

// Outline icons in one style, drawn from Lucide (ISC licence). Always decorative: words sit beside them.
const PATHS = {
  check: 'M20 6 9 17l-5-5',
  close: 'M18 6 6 18M6 6l12 12',
  cap: 'm2 10 10-5 10 5-10 5zM6 12v5q6 5 12 0v-5M22 10v7',
  phone: 'M22 16.9v3a2 2 0 0 1-2.2 2A20 20 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7q.2 1.6.8 3a2 2 0 0 1-.5 2.1l-1.3 1.3q2.1 3.8 5.8 5.8l1.3-1.3a2 2 0 0 1 2.1-.5q1.4.6 3 .8a2 2 0 0 1 1.7 2Z',
  message: 'M7.9 20A9.5 9.5 0 1 0 4 16.1L2 22zM8.5 8q1 6 7 7M8.5 8l1 2M15.5 15l-2-1',
  location: 'M20 10c0 5-8 12-8 12s-8-7-8-12a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  user: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-2a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v2',
  lock: 'M6 10h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2M7 10V7a5 5 0 0 1 10 0v3M12 15v2',
  eye: 'M2 12Q12-4 22 12Q12 28 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  hidden: 'M2 2l20 20M9 5q7-2 13 7l-3 4M5 8l-3 4q6 10 14 6M9 10q-2 6 5 5',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  calendar: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2M9 15l2 2 4-4',
  paper: 'M8 4H5v18h14V4h-3M8 2h8v5H8zM9 12h6M9 16h4',
  chart: 'M4 3v17h17M9 15v-4M14 15V6M19 15V9',
  logout: 'M9 21H4V3h5M16 17l5-5-5-5M21 12H9',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2l-2 2v1M12 17h.01',
  flag: 'M4 22V4s1-1 4-1 5 2 8 2 4-1 4-1v11s-1 1-4 1-5-2-8-2-4 1-4 1',
  list: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
};
export const Icon = ({ name, className = 'size-5' }: { name: keyof typeof PATHS; className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={`shrink-0 ${className}`}>
    <path d={PATHS[name]} />
  </svg>
);

const TONES = { leaf: 'bg-[#dff0e9] text-[#0f5743]', amber: 'bg-[#fbefd9] text-[#6f470d]', lamp: 'bg-[#fbe4e8] text-lamp', plain: 'bg-[#e9eeec] text-ink' };
export const Chip = ({ tone = 'plain', children }: { tone?: keyof typeof TONES; children: React.ReactNode }) => (
  <span className={`inline-flex shrink-0 items-center rounded-full px-3 py-0.5 text-base font-semibold whitespace-nowrap ${TONES[tone]}`}>{children}</span>
);

/** A share of a whole, always with the percentage in words beside the bar. */
export function Share({ part, whole }: { part: number; whole: number }) {
  const percent = whole ? Math.round((part / whole) * 100) : 0;
  return (
    <span className="flex items-center gap-2">
      <span aria-hidden className="h-2 w-20 shrink-0 overflow-hidden rounded-full bg-line"><span className="block h-full rounded-full bg-navy" style={{ width: `${percent}%` }} /></span>
      <span className="tabular-nums">{bn(percent)}%</span>
    </span>
  );
}

export const Loading = () => (
  <main role="status" className="mx-auto max-w-3xl space-y-6 px-5 py-8">
    <span className="sr-only">লোড হচ্ছে</span>
    {[50, 90, 75, 85].map((width) => <div key={width} className="skeleton" style={{ width: `${width}%` }} />)}
  </main>
);

export const Failed = ({ error, retry }: { error: string; retry: () => void }) => (
  <main className="mx-auto max-w-2xl p-5">
    <p role="alert" className="error">{error}</p>
    <button className="btn mt-4" onClick={retry}>আবার চেষ্টা করুন</button>
  </main>
);
