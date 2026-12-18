'use client';

import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { DAYS, showClock } from '@/lib/dates';
import { Icon } from '@/lib/icons';
import { Notice } from '@/lib/notice';
import { toast } from '@/lib/overlays';
import { batchLabel, classLevels } from '@/lib/batch';
import type { Batch } from '@/lib/types';
import { DeleteButton, Empty, Field, FormDialog, Loading, Page, Quiet, Search, Share, useApi } from '@/lib/ui';

function scheduleLabel(schedule: Batch['schedule']) {
  if (typeof schedule === 'string') return schedule || 'Schedule not set';
  const days = DAYS.filter(([day]) => schedule.days.includes(day)).map(([, label]) => label);
  return `${days.join(', ')} · ${showClock(schedule.startTime)} – ${showClock(schedule.endTime)}`;
}

export default function Batches() {
  const { data, error, reload } = useApi<Batch[]>('/batches');
  const [editing, setEditing] = useState<Partial<Batch> | null>(null);
  const [notice, setNotice] = useState<Batch | null>(null);
  const [search, setSearch] = useState('');
  const shown = data?.filter((b) => `${batchLabel(b)} ${scheduleLabel(b.schedule)}`.toLowerCase().includes(search.trim().toLowerCase()));
  const add = <button className="btn btn-main" onClick={() => setEditing({})}><Icon name="plus" /> Add batch</button>;
  return (
    <Page title="Batches" note={data?.length ? `${data.length} class groups` : undefined} action={!!data?.length && add}>
      {!!data?.length && <div className="mb-5 max-w-md"><Search label="Search class, batch or schedule" value={search} onChange={setSearch} /></div>}
      {!data ? <Loading error={error} /> : !data.length ? (
        <Empty title="No batches yet"><p>Choose a class and give the batch a name, such as “Evening”.</p>{add}</Empty>
      ) : !shown?.length ? <Empty title="No batches match"><button className="btn" onClick={() => setSearch('')}>Clear search</button></Empty> : (
        <ul className="records">
          {shown.map((b) => (
            <li key={b._id}>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                <div className="grow basis-56">
                  <p className="text-xl leading-snug font-bold">{batchLabel(b)}</p>
                  <p className="text-muted">{scheduleLabel(b.schedule)}</p>
                </div>
                <div>
                  <p className="text-sm">Attendance</p>
                  {b.marked ? <Share part={b.attended} whole={b.marked} low={75} /> : <p>Not taken yet</p>}
                </div>
                <Link className="btn" href={`/students?batch=${b._id}`}><Icon name="students" /> {b.studentCount} {b.studentCount === 1 ? 'student' : 'students'}</Link>
              </div>
              <div className="flex flex-wrap gap-x-2">
                <Quiet icon="message" disabled={!b.studentCount} onClick={() => setNotice(b)}>Message guardians</Quiet>
                <Quiet icon="edit" onClick={() => setEditing(b)}>Edit</Quiet>
                <DeleteButton path={`/batches/${b._id}`} title={`Delete batch “${batchLabel(b)}”?`} done="Batch deleted" onDone={reload} />
              </div>
            </li>
          ))}
        </ul>
      )}
      {notice && <Notice batch={notice} onClose={() => setNotice(null)} />}
      {editing && (
        <FormDialog
          title={editing._id ? 'Edit batch' : 'Add batch'} save={editing._id ? 'Save changes' : 'Add batch'} onClose={() => setEditing(null)}
          onSave={async ({ name, classLevel, startTime, endTime }, form) => {
            const days = form.getAll('days').map(Number);
            const body = { name, classLevel: Number(classLevel), schedule: { days, startTime, endTime } };
            await (editing._id ? api(`/batches/${editing._id}`, 'PUT', body) : api('/batches', 'POST', body));
            await reload();
            toast(editing._id ? 'Changes saved' : 'Batch added');
          }}
        >
          <Field label="Class">
            <select name="classLevel" className="field" defaultValue={editing.classLevel ?? ''} required>
              <option value="" disabled>Choose a class</option>
              {classLevels.map((level) => <option key={level} value={level}>Class {level}</option>)}
            </select>
          </Field>
          <Field label="Batch name"><input name="name" className="field" defaultValue={editing.name} placeholder="e.g. Evening" maxLength={100} required /></Field>
          <ScheduleFields initial={editing.schedule} />
        </FormDialog>
      )}
    </Page>
  );
}

function ScheduleFields({ initial }: { initial?: Batch['schedule'] }) {
  const saved = typeof initial === 'string' ? undefined : initial;
  const [days, setDays] = useState(saved?.days ?? []);
  const [startTime, setStartTime] = useState(saved?.startTime ?? '');
  const [endTime, setEndTime] = useState(saved?.endTime ?? '');
  const [showDayError, setShowDayError] = useState(false);
  const timeError = startTime && endTime && endTime <= startTime ? 'End time must be later than start time.' : '';

  return (
    <fieldset className="space-y-3">
      <legend className="mb-1.5 font-semibold">Weekly schedule</legend>
      {typeof initial === 'string' && initial && (
        <p className="rounded-xl bg-mist px-3 py-2 text-sm">Previous schedule · {initial}</p>
      )}
      <p id="day-hint" className="text-sm text-muted">Choose one or more days. All selected days use the same times.</p>
      <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7" role="group" aria-label="Class days" aria-describedby="day-hint">
        {DAYS.map(([day, label], index) => (
          <label key={day} className="btn relative px-0 has-checked:border-navy has-checked:bg-navy has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-flame">
            <input
              type="checkbox" name="days" value={day} checked={days.includes(day)} className="sr-only"
              required={index === 0 && days.length === 0}
              onInvalid={(event) => {
                event.preventDefault();
                setShowDayError(true);
                event.currentTarget.focus();
              }}
              onChange={(event) => {
                setShowDayError(false);
                setDays(event.target.checked ? [...days, day] : days.filter((d) => d !== day));
              }}
            />
            {label}
            {days.includes(day) && <span aria-hidden className="absolute bottom-1.5 h-0.5 w-4 rounded-full bg-white" />}
          </label>
        ))}
      </div>
      {showDayError && <p role="alert" className="text-sm font-medium text-lamp">Select at least one class day.</p>}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Start time">
          <input type="time" className="field px-2" name="startTime" required value={startTime} onChange={(e) => setStartTime(e.target.value)} />
        </Field>
        <Field label="End time">
          <input
            type="time" className="field px-2" name="endTime" required value={endTime} onChange={(e) => setEndTime(e.target.value)}
            ref={(input) => { input?.setCustomValidity(timeError); }} aria-invalid={!!timeError}
            aria-describedby={timeError ? 'time-error' : undefined}
          />
        </Field>
      </div>
      {timeError ? <p role="alert" id="time-error" className="text-sm font-medium text-lamp">{timeError}</p> : (
        days.length > 0 && startTime && endTime && (
          <p role="status" className="flex items-center gap-2 rounded-xl bg-mist px-3 py-2 text-sm font-semibold text-navy">
            <Icon name="sessions" /> {scheduleLabel({ days, startTime, endTime })}
          </p>
        )
      )}
    </fieldset>
  );
}
