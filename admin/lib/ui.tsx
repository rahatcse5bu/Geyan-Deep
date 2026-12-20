'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from './api';
import { Icon, type IconName } from './icons';
import { ask, Dialog, toast, unsaved } from './overlays';

/** Loads a path, sends logged-out users to the login page, and can reload after a change. */
export function useApi<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const request = useRef(0);
  const loadedPath = useRef(path);
  const current = useRef(path);
  current.current = path;

  const reload = useCallback(async () => {
    if (current.current !== path) return false;
    const id = ++request.current;
    try {
      const result = await api<T>(path);
      if (id !== request.current) return false;
      loadedPath.current = path;
      setData(result);
      setError('');
      return true;
    } catch (e) {
      if ((e as ApiError).status === 401) window.location.replace('/login');
      else if (id === request.current) {
        if (loadedPath.current !== path) setData(null);
        loadedPath.current = path;
        setError((e as Error).message);
      }
      return false;
    }
  }, [path]);

  useEffect(() => {
    reload();
    return () => { request.current++; };
  }, [reload]);
  return { data: loadedPath.current === path ? data : null, error: loadedPath.current === path ? error : '', reload };
}

export function Page({ title, note, action, children }: { title: string; note?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode }) {
  const router = useRouter();
  const [, parent, detail] = usePathname().split('/');
  return (
    <main className="mx-auto w-full max-w-6xl px-3 pt-4 pb-[calc(6rem+env(safe-area-inset-bottom))] min-[375px]:px-4 md:px-7 md:pt-9 md:pb-16 lg:px-10">
      {detail && (
        <Link className="btn-quiet -mt-3 mb-3 -ml-2.5" href={`/${parent}`} onNavigate={(e) => {
          if (!unsaved.current) return;
          e.preventDefault();
          ask({ title: 'Leave without saving?', body: 'The changes on this page will be lost.', action: 'Leave', danger: true, run: () => router.push(`/${parent}`) });
        }}>
          <Icon name="back" /> Back to {parent}
        </Link>
      )}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 sm:mb-6">
        <div>
          <h1 className="text-3xl leading-tight font-bold text-balance lg:text-4xl">{title}</h1>
          {note && <p className="mt-1 text-muted">{note}</p>}
        </div>
        <div className="flex max-w-full flex-wrap gap-2 empty:hidden max-sm:has-[>:nth-child(2)]:w-full max-sm:[&>.btn]:grow max-sm:[&>.btn]:px-2.5">{action}</div>
      </div>
      {children}
    </main>
  );
}

export function Search({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <div className="relative min-w-0 max-sm:w-full">
      <Icon name="search" className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted" />
      <input type="search" className="field pl-11" aria-label={label} placeholder={label} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

/** Grey rows in the shape of the list that is coming, or what went wrong. */
export const Loading = ({ error }: { error: string }) =>
  error ? <p role="alert" className="error">{error}</p> : (
    <div role="status" className="panel">
      <span className="sr-only">Loading</span>
      {[70, 45, 60].map((width) => <div key={width} className="p-4"><div className="skeleton" style={{ width: `${width}%` }} /></div>)}
    </div>
  );

export const Empty = ({ title, children }: { title: string; children?: React.ReactNode }) => (
  <div className="card border-dashed border-[#acbfbc] px-5 py-9 text-center">
    <span className="mx-auto mb-3 flex size-12 items-center justify-center rounded-2xl bg-mist text-navy"><Icon name="batches" className="size-6" /></span>
    <p className="text-xl font-semibold">{title}</p>
    {children && <div className="mt-2 flex flex-col items-center gap-4 text-muted">{children}</div>}
  </div>
);

export function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <div className="mb-2 flex min-h-11 flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const TONES = {
  leaf: 'bg-[#dff0e9] text-[#0f5743]', navy: 'bg-[#e3eaf8] text-navy', amber: 'bg-[#fbefd9] text-[#6f470d]',
  lamp: 'bg-[#fbe4e8] text-lamp', plain: 'bg-[#e9eeec] text-ink',
};
export type Tone = keyof typeof TONES;
export const Chip = ({ tone = 'plain', children }: { tone?: Tone; children: React.ReactNode }) => (
  <span className={`inline-flex shrink-0 items-center rounded-full px-3 py-1 text-sm font-semibold whitespace-nowrap ${TONES[tone]}`}>{children}</span>
);

/** A share of a whole, always with the numbers in words beside the bar. */
export function Share({ part, whole, low = 0 }: { part: number; whole: number; low?: number }) {
  const percent = whole ? Math.round((part / whole) * 100) : 0;
  return (
    <span className="flex items-center gap-2">
      <span aria-hidden className="h-2 w-11 overflow-hidden rounded-full bg-line sm:w-16">
        <span className={`block h-full rounded-full ${percent < low ? 'bg-lamp' : 'bg-leaf'}`} style={{ width: `${percent}%` }} />
      </span>
      <span className={`shrink-0 whitespace-nowrap tabular-nums ${percent < low ? 'font-semibold text-lamp' : ''}`}>{percent}%</span>
    </span>
  );
}

export function Filter<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: [T, string][]; onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex flex-wrap gap-1 rounded-2xl border border-line bg-white p-1 shadow-xs max-sm:grow max-sm:has-[>:nth-child(4)]:grid max-sm:has-[>:nth-child(4)]:grid-cols-2">
      {options.map(([key, text]) => (
        <button key={key} type="button" aria-pressed={value === key} className={`btn grow border-transparent px-2 shadow-none sm:px-3 ${value === key ? 'btn-on' : 'text-muted'}`} onClick={() => onChange(key)}>
          {text}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block font-semibold">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-sm text-muted">{hint}</span>}
    </label>
  );
}

/** A dialog holding one form. onSave gets the form's values; a thrown error is shown and the dialog stays open. */
export function FormDialog({ title, save, wide, onSave, onClose, children }: {
  title: string; save: string; wide?: boolean; onSave: (values: Record<string, string>, form: FormData) => Promise<unknown>;
  onClose: () => void; children: React.ReactNode;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Dialog title={title} wide={wide} keep={busy} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          setBusy(true);
          setError('');
          try {
            await onSave(Object.fromEntries(form) as Record<string, string>, form);
            onClose();
          } catch (err) {
            setError((err as Error).message);
            setBusy(false);
          }
        }}
      >
        {children}
        {error && <p role="alert" className="error">{error}</p>}
        <div className="dialog-actions">
          <button type="button" className="btn" disabled={busy} onClick={onClose}>Cancel</button>
          <button className="btn btn-main" disabled={busy}>{busy ? 'Saving…' : save}</button>
        </div>
      </form>
    </Dialog>
  );
}

/** Asks first, then deletes. Errors such as "batch still has students" are shown in the same box. */
export function DeleteButton({ path, title, body, label = 'Delete', done = 'Deleted', onDone }: {
  path: string; title: string; body?: string; label?: string; done?: string; onDone: () => void;
}) {
  return (
    <button
      type="button" className="btn-quiet text-lamp"
      onClick={() => ask({
        title, body, action: label, danger: true,
        run: async () => {
          await api(path, 'DELETE');
          toast(done);
          onDone();
        },
      })}
    >
      <Icon name="trash" /> {label}
    </button>
  );
}

export const Quiet = ({ icon, children, ...rest }: { icon: IconName } & React.ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button type="button" className="btn-quiet" {...rest}><Icon name={icon} /> {children}</button>
);

export function copy(text: string, done: string) {
  if (!navigator.clipboard) return void prompt('Copy this', text);
  navigator.clipboard.writeText(text).then(() => toast(done), () => prompt('Copy this', text));
}
