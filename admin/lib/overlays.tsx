'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons';

type Question = { title: string; body?: string; action: string; danger?: boolean; run: () => Promise<unknown> | void };

let showToast: (text: string) => void = () => {};
let showQuestion: (q: Question) => void = () => {};

/** A short "it worked" message that goes away by itself. Failures stay on the page instead. */
export const toast = (text: string) => showToast(text);
/** Asks before doing something that cannot be taken back. A failure is shown in the same box. */
export const ask = (question: Question) => showQuestion(question);

/** Set while a page has changes that are not saved. The menu and the browser ask before leaving. */
export const unsaved = { current: false };
export function useUnsaved(changed: boolean) {
  useEffect(() => {
    unsaved.current = changed;
    const warn = (e: BeforeUnloadEvent) => changed && e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => {
      unsaved.current = false;
      window.removeEventListener('beforeunload', warn);
    };
  }, [changed]);
}

/** Mounted once, in the panel layout. */
export function Overlays() {
  const [text, setText] = useState('');
  const [question, setQuestion] = useState<Question | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    showToast = (next) => {
      clearTimeout(timer);
      setText(next);
      timer = setTimeout(() => setText(''), 4000);
    };
    showQuestion = setQuestion;
    return () => clearTimeout(timer);
  }, []);
  return (
    <>
      <div role="status" className="pointer-events-none fixed inset-x-0 top-4 z-30 flex justify-center px-4">
        {text && <p className="toast"><Icon name="check" /> {text}</p>}
      </div>
      {question && <Confirm question={question} onClose={() => setQuestion(null)} />}
    </>
  );
}

function Confirm({ question, onClose }: { question: Question; onClose: () => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Dialog title={question.title} onClose={onClose}>
      {question.body && <p>{question.body}</p>}
      {error && <p role="alert" className="error mt-4">{error}</p>}
      <div className="mt-6 flex justify-end gap-2">
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button
          type="button" className={`btn ${question.danger ? 'btn-delete' : 'btn-main'}`} disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError('');
            try {
              await question.run();
              onClose();
            } catch (e) {
              setError((e as Error).message);
              setBusy(false);
            }
          }}
        >
          {busy ? 'Working…' : question.action}
        </button>
      </div>
    </Dialog>
  );
}

/** keep: for things shown only once, such as new PINs, so Escape cannot close it by accident. */
export function Dialog({ title, wide, keep, onClose, children }: {
  title: string; wide?: boolean; keep?: boolean; onClose: () => void; children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    ref.current?.showModal();
    // Otherwise the browser puts focus on the close button.
    heading.current?.focus();
  }, []);
  return (
    <dialog
      ref={ref} aria-label={title} onClose={(e) => e.target === e.currentTarget && onClose()}
      onCancel={(e) => keep && e.preventDefault()}
      onKeyDown={(e) => keep && e.key === 'Escape' && e.preventDefault()}
      className={`dialog ${wide ? 'max-w-2xl' : 'max-w-md'}`}
    >
      <div className="mb-4 flex items-start justify-between gap-4">
        <h2 ref={heading} tabIndex={-1} className="text-xl leading-snug font-bold outline-none">{title}</h2>
        {!keep && (
          <button type="button" className="btn-quiet -mt-2 -mr-2 px-3" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
        )}
      </div>
      {children}
    </dialog>
  );
}
