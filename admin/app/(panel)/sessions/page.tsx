'use client';

import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { dayFromNow, showClock, showDay } from '@/lib/dates';
import { Icon } from '@/lib/icons';
import { toast } from '@/lib/overlays';
import { batchLabel } from '@/lib/batch';
import type { Batch, Session } from '@/lib/types';
import { Chip, DeleteButton, Empty, Field, Filter, FormDialog, Loading, Page, Quiet, useApi } from '@/lib/ui';

type View = 'coming' | 'past' | 'dates';
const DAYS = [[6, 'Sat'], [0, 'Sun'], [1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri']] as const;

export default function Sessions() {
  const [today] = useState(() => dayFromNow(0));
  const [view, setView] = useState<View>('coming');
  const [from, setFrom] = useState(() => dayFromNow(-30));
  const [to, setTo] = useState(() => dayFromNow(30));
  const [batch, setBatch] = useState('');
  const range = { coming: [today, dayFromNow(60)], past: [dayFromNow(-60), dayFromNow(-1)], dates: [from, to] }[view];
  const { data, error, reload } = useApi<Session[]>(`/sessions?from=${range[0]}&to=${range[1]}`);
  const batches = useApi<Batch[]>('/batches');
  const [editing, setEditing] = useState<Partial<Session> | null>(null);
  const [repeat, setRepeat] = useState(false);

  const shown = data?.filter((s) => !batch || s.batch._id === batch);
  // Coming classes read forwards from today; past ones start from the latest.
  const list = view === 'coming' ? [...(shown ?? [])].reverse() : shown ?? [];
  const days = [...new Set(list.map((s) => s.date))];
  const forget = shown?.filter((s) => !s.marked && s.date < today).length;

  const open = (session: Partial<Session>) => {
    setRepeat(false);
    setEditing(session);
  };
  const add = <button className="btn btn-main" onClick={() => open(batch ? { batch: { _id: batch, name: '' } } : {})}><Icon name="plus" /> Add session</button>;

  return (
    <Page title="Sessions" note={view === 'coming' ? 'Today and the next 60 days' : view === 'past' ? 'Previous 60 days' : undefined} action={!!batches.data?.length && add}>
      {batches.data?.length === 0 ? (
        <Empty title="Add a batch first"><p>A session is one class of a batch.</p><Link className="btn btn-main" href="/batches">Go to batches</Link></Empty>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <Filter<View> label="Which sessions" value={view} onChange={setView} options={[['coming', 'Upcoming'], ['past', 'Past'], ['dates', 'Choose dates']]} />
            <select aria-label="Batch" className="field sm:w-56" value={batch} onChange={(e) => setBatch(e.target.value)}>
              <option value="">All batches</option>
              {batches.data?.map((b) => <option key={b._id} value={b._id}>{batchLabel(b)}</option>)}
            </select>
          </div>
          {view === 'dates' && (
            <div className="mb-4 flex flex-wrap gap-3">
              <Field label="From"><input type="date" className="field" value={from} required onChange={(e) => e.target.value && setFrom(e.target.value)} /></Field>
              <Field label="To"><input type="date" className="field" value={to} required onChange={(e) => e.target.value && setTo(e.target.value)} /></Field>
            </div>
          )}
          {view === 'dates' && from > to && <p role="alert" className="error mb-4">Choose an end date on or after the start date.</p>}
          {!!forget && <p className="mb-4 rounded-md bg-[#fbefd9] px-4 py-3">Attendance was not taken for {forget} past {forget === 1 ? 'session' : 'sessions'}.</p>}
          {view === 'dates' && from > to ? null : !shown ? <Loading error={error} /> : !shown.length ? (
            <Empty title={view === 'coming' ? 'No classes planned' : 'No sessions here'}>
              {view === 'coming' && <><p>Add one class, or a routine that repeats every week.</p>{add}</>}
            </Empty>
          ) : days.map((date) => (
            <section key={date} className="mb-5">
              <h2 className="mb-2 text-lg font-semibold">{date === today ? `Today, ${showDay(date)}` : showDay(date)}</h2>
              <ul className="panel">
                {list.filter((s) => s.date === date).map((s) => (
                  <li key={s._id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
                    <span className="w-20 font-semibold tabular-nums">{showClock(s.time) || 'Any time'}</span>
                    <span className="grow basis-40"><strong>{batchLabel(s.batch)}</strong>{s.topic && <span className="block">{s.topic}</span>}</span>
                    {s.marked ? <Chip tone={s.absent ? 'lamp' : 'leaf'}>{s.marked - s.absent} attended, {s.absent} absent</Chip> : date < today && <Chip tone="amber">Not taken</Chip>}
                    <Link className={`btn ${!s.marked && date <= today ? 'btn-main' : ''}`} href={`/sessions/${s._id}`}>{s.marked || date > today ? 'Open register' : 'Take attendance'}</Link>
                    <span className="flex">
                      <Quiet icon="edit" onClick={() => open(s)}>Edit</Quiet>
                      <DeleteButton
                        path={`/sessions/${s._id}`} onDone={reload} done="Session deleted" title={`Delete the ${batchLabel(s.batch)} session on ${showDay(s.date)}?`}
                        body={s.marked ? 'Its attendance is deleted too. This cannot be undone.' : undefined}
                      />
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
      {editing && (
        <FormDialog
          title={editing._id ? 'Edit session' : 'Add session'} save={editing._id ? 'Save changes' : repeat ? 'Add sessions' : 'Add session'} onClose={() => setEditing(null)}
          onSave={async ({ batch, date, time, topic, until }, form) => {
            const body = { batch, date, time, topic };
            if (editing._id) {
              await api(`/sessions/${editing._id}`, 'PUT', body);
              toast('Changes saved');
            } else if (repeat) {
              const { added, skipped } = await api<{ added: number; skipped: number }>('/sessions/repeat', 'POST', { ...body, until, days: form.getAll('days').map(Number) });
              toast(`${added} sessions added${skipped ? `, ${skipped} were already there` : ''}`);
            } else {
              await api('/sessions', 'POST', body);
              toast('Session added');
            }
            await reload();
          }}
        >
          <Field label="Batch">
            <select name="batch" className="field" defaultValue={editing.batch?._id ?? ''} required>
              <option value="" disabled>Choose a batch</option>
              {batches.data?.map((b) => <option key={b._id} value={b._id}>{batchLabel(b)}</option>)}
            </select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={repeat ? 'First date' : 'Date'}><input name="date" type="date" className="field" defaultValue={editing.date ?? today} required /></Field>
            <Field label="Time (optional)"><input name="time" type="time" className="field" defaultValue={editing.time} /></Field>
          </div>
          {!editing._id && (
            <label className="flex min-h-11 items-center gap-2">
              <input type="checkbox" className="size-5 accent-navy" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} /> Repeat every week
            </label>
          )}
          {repeat && (
            <>
              <fieldset>
                <legend className="mb-1 font-medium">On these days</legend>
                <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7">
                  {DAYS.map(([day, label]) => (
                    <label key={day} className="btn px-0 has-checked:border-navy has-checked:bg-navy has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-flame">
                      <input type="checkbox" name="days" value={day} className="sr-only" />{label}
                    </label>
                  ))}
                </div>
              </fieldset>
              <Field label="Last date"><input name="until" type="date" className="field" defaultValue={dayFromNow(90)} min={today} required /></Field>
            </>
          )}
          <Field label="Topic (optional)" hint="Guardians see this in the WhatsApp message"><input name="topic" className="field" defaultValue={editing.topic} maxLength={200} /></Field>
        </FormDialog>
      )}
    </Page>
  );
}
