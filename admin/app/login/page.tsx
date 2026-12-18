'use client';

import Image from 'next/image';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Icon } from '@/lib/icons';
import { Field } from '@/lib/ui';

export default function Login() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  return (
    <main className="welcome grid min-h-dvh place-items-center px-4 py-8">
      <section className="signin max-w-md">
        <div className="flex items-center gap-3">
          <Image unoptimized src="/lamp.png" alt="" width={52} height={52} />
          <div lang="bn"><strong className="block text-3xl leading-tight">জ্ঞানদীপ</strong><span className="text-muted">ইংরেজি কোচিং সেন্টার</span></div>
        </div>
        <h1 className="mt-7 mb-6 border-t border-line pt-7 text-3xl font-bold">Admin login</h1>
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            setBusy(true);
            setError('');
            try {
              await api('/admin/login', 'POST', { email: form.get('email'), password: form.get('password') });
              window.location.assign('/');
            } catch (err) {
              setError((err as Error).message);
              setBusy(false);
            }
          }}
        >
          <Field label="Email"><input name="email" type="email" className="field" placeholder="name@example.com" autoComplete="username" required /></Field>
          <Field label="Password"><input name="password" type={show ? 'text' : 'password'} className="field" placeholder="Enter your password" autoComplete="current-password" required /></Field>
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" className="size-5 accent-navy" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show password
          </label>
          {error && <p role="alert" className="error">{error}</p>}
          <button className="btn btn-main w-full" disabled={busy}>{busy ? 'Logging in…' : <>Log in <Icon name="back" className="size-5 rotate-180" /></>}</button>
        </form>
      </section>
    </main>
  );
}
