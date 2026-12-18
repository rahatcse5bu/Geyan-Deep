'use client';

import { useState, useSyncExternalStore } from 'react';
import { Icon } from './icons';
import { Dialog } from './overlays';
import { Chip } from './ui';

/** id names the exact message, so a changed score or status counts as a new one. */
export type Letter = { id: string; name: string; phone: string; text: string };

// WhatsApp cannot report back, so this only remembers, in this browser, that a message was opened.
const key = (id: string) => `wa:${id}`;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const openedHere = new Set<string>();
const isOpened = (id: string) => {
  try { return openedHere.has(id) || localStorage.getItem(key(id)) === '1'; }
  catch { return openedHere.has(id); }
};
const markOpened = (id: string) => {
  openedHere.add(id);
  try { localStorage.setItem(key(id), '1'); } catch { /* Session-only when storage is unavailable. */ }
  listeners.forEach((l) => l());
};
const link = ({ phone, text }: Letter) => `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;

/** Opens WhatsApp with the message typed in; the admin presses send there. */
export function WhatsApp({ letter, label = 'WhatsApp', main }: { letter: Letter; label?: string; main?: boolean }) {
  const opened = useSyncExternalStore(subscribe, () => isOpened(letter.id), () => false);
  return (
    <a className={`btn ${opened ? '' : main ? 'btn-leaf' : 'text-leaf'}`} href={link(letter)} target="whatsapp" onClick={() => markOpened(letter.id)}>
      <Icon name={opened ? 'check' : 'message'} /> {opened ? 'Opened, send again' : label}
    </a>
  );
}

/** A button that opens the send queue for many guardians. */
export function SendMany({ label, title, letters, main }: { label: string; title: string; letters: Letter[]; main?: boolean }) {
  const [open, setOpen] = useState(false);
  const left = useSyncExternalStore(subscribe, () => letters.filter((l) => !isOpened(l.id)).length, () => letters.length);
  if (!letters.length) return null;
  return (
    <>
      <button type="button" className={`btn ${main && left ? 'btn-leaf' : ''}`} onClick={() => setOpen(true)}>
        <Icon name={left ? 'message' : 'check'} /> {label} ({left ? (left < letters.length ? `${left} left` : left) : 'all opened'})
      </button>
      {open && <SendQueue title={title} letters={letters} onClose={() => setOpen(false)} />}
    </>
  );
}

/** One guardian after another: press, send in WhatsApp, come back, and the next one is ready. */
export function SendQueue({ title, letters, onClose }: { title: string; letters: Letter[]; onClose: () => void }) {
  const [at, setAt] = useState(() => Math.max(0, letters.findIndex((l) => !isOpened(l.id))));
  const done = useSyncExternalStore(subscribe, () => letters.filter((l) => isOpened(l.id)).length, () => 0);
  const letter = letters[at];
  const nextAfter = (index: number) => {
    const order = [...letters.keys()].map((i) => (index + 1 + i) % letters.length);
    return order.find((i) => i !== index && !isOpened(letters[i].id)) ?? index;
  };
  const finished = done === letters.length;

  return (
    <Dialog title={title} wide onClose={onClose}>
      <p role="status" className="font-medium">{finished ? `All ${letters.length} messages were opened.` : `${done} of ${letters.length} opened`}</p>
      <div aria-hidden className="mt-2 h-2 overflow-hidden rounded-full bg-line">
        <div className="h-full rounded-full bg-leaf" style={{ width: `${(done / letters.length) * 100}%` }} />
      </div>

      <div className="mt-5 rounded-lg bg-mist p-4">
        <p aria-live="polite" className="text-xl leading-snug font-bold">{letter.name}</p>
        <p className="tabular-nums">+{letter.phone}</p>
        <p lang="bn" className="mt-3 max-h-40 overflow-y-auto whitespace-pre-wrap">{letter.text}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <a
            className="btn btn-leaf grow" href={link(letter)} target="whatsapp"
            onClick={() => {
              markOpened(letter.id);
              // The click must open this link before the next guardian takes its place.
              setTimeout(() => setAt(nextAfter(at)));
            }}
          >
            <Icon name="message" /> {isOpened(letter.id) ? 'Open again' : 'Open in WhatsApp'}
          </a>
          {letters.length > 1 && <button type="button" className="btn" onClick={() => setAt((at + 1) % letters.length)}>Skip</button>}
        </div>
      </div>
      <p className="mt-3 text-sm">Press send inside WhatsApp, then come back here. The next guardian will be ready.</p>

      <details className="mt-3">
        <summary className="inline-flex min-h-11 items-center font-medium text-navy underline">Everyone in this list</summary>
        <ul className="max-h-60 divide-y divide-line overflow-y-auto">
          {letters.map((l, i) => (
            <li key={l.id}>
              <button type="button" aria-current={i === at || undefined} className="flex min-h-11 w-full items-center justify-between gap-3 px-2 text-left hover:bg-mist aria-current:font-bold" onClick={() => setAt(i)}>
                {l.name} {isOpened(l.id) ? <Chip tone="leaf">Opened</Chip> : <Chip>Not yet</Chip>}
              </button>
            </li>
          ))}
        </ul>
      </details>
    </Dialog>
  );
}
