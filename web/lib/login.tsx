'use client';

import { useState } from 'react';
import { Icon } from './ui';
import { api } from './api';

export function LoginForm({ onDone }: { onDone: () => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      await api('/portal/login', 'POST', { code: form.get('code'), pin: form.get('pin') });
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5" aria-busy={busy}>
      <div>
        <label htmlFor="code" className="font-semibold">স্টুডেন্ট আইডি</label>
        <div className="relative mt-1.5">
          <Icon name="user" className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted" />
          <input id="code" name="code" className="field pl-12" inputMode="numeric" autoComplete="username" placeholder="আপনার আইডি লিখুন" required />
        </div>
      </div>
      <div>
        <label htmlFor="pin" className="font-semibold">পিন</label>
        <div className="relative mt-1.5">
          <Icon name="lock" className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted" />
          <input id="pin" name="pin" type={show ? 'text' : 'password'} className="field px-12" inputMode="numeric" autoComplete="current-password" placeholder="৬ সংখ্যার পিন লিখুন" required />
          <button type="button" aria-label="পিন দেখান" aria-pressed={show} className="btn-quiet absolute top-1/2 right-1 size-11 -translate-y-1/2 text-muted" onClick={() => setShow(!show)}>
            <Icon name={show ? 'hidden' : 'eye'} className="size-5" />
          </button>
        </div>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      <button className="btn btn-main mt-1 w-full" disabled={busy}>{busy ? 'লগইন হচ্ছে…' : <>লগইন করুন <Icon name="arrow" /></>}</button>
    </form>
  );
}
