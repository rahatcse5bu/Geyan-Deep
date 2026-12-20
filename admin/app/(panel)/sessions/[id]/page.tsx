'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { showClock, showDay } from '@/lib/dates';
import { ascii } from '@/lib/paste';
import { Icon } from '@/lib/icons';
import { attendanceMessage } from '@/lib/messages';
import { toast, useUnsaved } from '@/lib/overlays';
import { batchLabel } from '@/lib/batch';
import type { BatchRef, Status, Student } from '@/lib/types';
import { Chip, Empty, Loading, Page, Search, useApi } from '@/lib/ui';
import { SendMany, WhatsApp, type Letter } from '@/lib/whatsapp';

type Register = {
  _id: string; date: string; time: string; topic: string; batch: BatchRef | null;
  attendance: { student: string; status: Status }[]; students: Student[];
};
const CHOICES: [Status, string, string][] = [
  ['present', 'Present', 'has-checked:bg-leaf'],
  ['late', 'Late', 'has-checked:bg-amber'],
  ['absent', 'Absent', 'has-checked:bg-lamp'],
];

export default function Attendance() {
  const { id } = useParams<{ id: string }>();
  const { data, error, reload } = useApi<Register>(`/sessions/${id}`);
  const [search, setSearch] = useState('');
  const [unmarked, setUnmarked] = useState(false);
  const [marks, setMarks] = useState<Record<string, Status>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    if (data) setMarks(Object.fromEntries(data.attendance.map((a) => [a.student, a.status])));
  }, [data]);

  const saved = Object.fromEntries(data?.attendance.map((a) => [a.student, a.status]) ?? []);
  const changed = !!data?.students.some((s) => marks[s._id] !== saved[s._id]);
  useUnsaved(changed);
  if (!data) return <Page title="Attendance"><Loading error={error} /></Page>;

  const count = (status?: Status) => data.students.filter((s) => marks[s._id] === status).length;
  const blank = count(undefined);
  const term = ascii(search.trim().toLowerCase());
  const shown = data.students.filter((s) => (!unmarked || !marks[s._id]) && ascii(`${s.code} ${s.name}`.toLowerCase()).includes(term));
  const letter = (s: Student): Letter => ({
    id: `attendance:${id}:${s._id}:${saved[s._id]}`, name: s.name, phone: s.guardianPhone, text: attendanceMessage(s, data.date, data.topic, saved[s._id]),
  });
  const savedStudents = data.students.filter((s) => saved[s._id]);

  async function save() {
    setBusy(true);
    setProblem('');
    try {
      await api(`/sessions/${id}/attendance`, 'PUT', { records: Object.entries(marks).map(([student, status]) => ({ student, status })) });
      const refreshed = await reload();
      if (refreshed) toast('Attendance saved');
      else setProblem('Attendance saved, but the register could not refresh. Reload to see the saved register.');
    } catch (e) {
      setProblem((e as Error).message);
    }
    setBusy(false);
  }

  return (
    <Page
      title={batchLabel(data.batch) || 'Batch'} note={[showDay(data.date), showClock(data.time), data.topic].filter(Boolean).join(', ')}
      action={!!blank && (
        <button
          className="btn" disabled={busy}
          onClick={() => setMarks({ ...Object.fromEntries(data.students.map((s) => [s._id, 'present' as const])), ...marks })}
        >
          <Icon name="check" /> {blank === data.students.length ? 'Mark everyone present' : 'Mark the rest present'}
        </button>
      )}
    >
      {!data.students.length ? <Empty title="This batch has no students yet"><Link className="btn" href="/students">Go to students</Link></Empty> : (
        <>
          {!changed && !!savedStudents.length && (
            <div className="mb-4 flex flex-wrap gap-2">
              <SendMany label="Message absent" title="Absent students" letters={savedStudents.filter((s) => saved[s._id] === 'absent').map(letter)} main />
              <SendMany label="Message everyone" title="Attendance messages" letters={savedStudents.map(letter)} />
            </div>
          )}
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <Search label="Search name or ID" value={search} onChange={setSearch} />
            <button className={`btn ${unmarked ? 'btn-on' : ''}`} aria-pressed={unmarked} onClick={() => setUnmarked(!unmarked)}>Unmarked ({blank})</button>
            <span role="status" className="text-sm font-medium text-muted">{data.students.length - blank} of {data.students.length} marked</span>
          </div>
          {!shown.length && <Empty title={unmarked && !blank ? 'Everyone is marked' : 'No matching students'}>
            <button className="btn" onClick={() => { setSearch(''); setUnmarked(false); }}>Show everyone</button>
          </Empty>}
          <ul className="panel empty:hidden">
            {shown.map((s) => (
              <li key={s._id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                <p className="grow basis-40"><span className="mr-2 tabular-nums">{s.code}</span><strong>{s.name}</strong></p>
                <div role="radiogroup" aria-label={`Attendance for ${s.name}`} className="grid w-full grid-cols-[1fr_.8fr_1fr] gap-1.5 sm:flex sm:w-auto">
                  {CHOICES.map(([value, label, color]) => (
                    <label key={value} className={`flex min-h-11 items-center justify-center rounded-lg border border-line px-1 font-medium hover:border-navy has-checked:border-transparent has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-flame sm:w-24 ${color}`}>
                      <input
                        type="radio" disabled={busy} className="sr-only" name={s._id} checked={marks[s._id] === value}
                        onChange={() => setMarks((m) => ({ ...m, [s._id]: value }))}
                      />
                      {marks[s._id] === value && <Icon name="check" className="mr-1 size-4" />}{label}
                    </label>
                  ))}
                </div>
                {saved[s._id] && saved[s._id] === marks[s._id] && <WhatsApp letter={letter(s)} />}
              </li>
            ))}
          </ul>
          {problem && <p role="alert" className="error mt-4">{problem}</p>}
          <div className="savebar">
            <span className="flex grow flex-wrap gap-1.5 max-sm:text-sm max-sm:leading-tight" aria-live="polite">
              <span className="sm:hidden">{count('present')} present · {count('late')} late<br />{count('absent')} absent</span>
              <span className="hidden flex-wrap gap-1.5 sm:flex">
                <Chip tone="leaf">{count('present')} present</Chip><Chip tone="amber">{count('late')} late</Chip><Chip tone="lamp">{count('absent')} absent</Chip>
              </span>
            </span>
            {changed ? (
              <button className="btn btn-main" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save attendance'}</button>
            ) : <span className="flex items-center gap-1.5 font-medium">{savedStudents.length ? <><Icon name="check" /> Saved</> : 'Nothing marked yet'}</span>}
          </div>
        </>
      )}
    </Page>
  );
}
