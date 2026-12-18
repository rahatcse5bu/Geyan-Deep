'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { dayFromNow, showDay, showTime } from '@/lib/dates';
import { Icon } from '@/lib/icons';
import { reportMessage } from '@/lib/messages';
import { ask } from '@/lib/overlays';
import { LoginDetails, showPhone, StudentForm } from '@/lib/student-form';
import { batchLabel } from '@/lib/batch';
import type { Login, Status, Student } from '@/lib/types';
import { Chip, DeleteButton, Loading, Page, Quiet, Section, Share, useApi, type Tone } from '@/lib/ui';
import { WhatsApp } from '@/lib/whatsapp';

type Report = {
  student: Student;
  attendance: { _id: string; date: string; topic: string; status: Status }[];
  exams: { _id: string; examId: string; title: string; submittedAt: string; score: number; total: number; graded: boolean }[];
};
const TONE: Record<Status, Tone> = { present: 'leaf', late: 'amber', absent: 'lamp' };

export default function StudentPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data, error, reload } = useApi<Report>(`/students/${id}`);
  const [editing, setEditing] = useState(false);
  const [login, setLogin] = useState<Login | null>(null);
  const [all, setAll] = useState(false);
  if (!data) return <Page title="Student"><Loading error={error} /></Page>;
  const { student, attendance, exams } = data;
  const count = (status: Status) => attendance.filter((a) => a.status === status).length;
  const marked = exams.filter((e) => e.graded && e.total);
  const average = marked.length ? Math.round(marked.reduce((sum, e) => sum + (e.score / e.total) * 100, 0) / marked.length) : null;

  return (
    <Page
      title={student.name} note={`ID ${student.code}, ${batchLabel(student.batch) || 'no batch'}`}
      action={
        <WhatsApp
          label="Send report on WhatsApp" main
          letter={{ id: `report:${id}:${dayFromNow(0)}`, name: student.name, phone: student.guardianPhone, text: reportMessage(student, attendance, exams) }}
        />
      }
    >
      <div className="-mt-2 mb-4 -ml-2.5 flex flex-wrap gap-x-2">
        <Quiet icon="edit" onClick={() => setEditing(true)}>Edit</Quiet>
        <Quiet
          icon="repeat"
          onClick={() => ask({
            title: `Make a new PIN for ${student.name}?`, body: 'The old PIN stops working.', action: 'Make new PIN',
            run: async () => setLogin(await api<Login>(`/students/${id}/pin`, 'POST')),
          })}
        >
          New PIN
        </Quiet>
        <DeleteButton
          path={`/students/${id}`} title={`Delete ${student.name}?`} done={`${student.name} deleted`}
          body="Their attendance and exam results are deleted too. This cannot be undone." onDone={() => router.replace('/students')}
        />
      </div>

      <dl className="metrics">
        <div><dt className="text-sm">Attendance</dt><dd className="text-xl font-bold">{attendance.length ? <Share part={attendance.length - count('absent')} whole={attendance.length} low={75} /> : 'No classes yet'}</dd></div>
        <div><dt className="text-sm">Average exam score</dt><dd className="text-xl font-bold">{average === null ? 'No results yet' : <Share part={average} whole={100} low={33} />}</dd></div>
        <div>
          <dt className="text-sm">Guardian</dt>
          <dd className="font-semibold">{student.guardianName}<a className="block text-navy underline" href={`tel:+${student.guardianPhone}`}>{showPhone(student.guardianPhone)}</a></dd>
        </div>
        {student.phone && <div><dt className="text-sm">Student phone</dt><dd className="font-semibold"><a className="text-navy underline" href={`tel:+${student.phone}`}>{showPhone(student.phone)}</a></dd></div>}
      </dl>

      <Section title="Exams">
        {exams.length ? (
          <ul className="panel">
            {exams.map((e) => (
              <li key={e._id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
                <span className="grow basis-48"><Link className="font-semibold text-navy underline" href={`/exams/${e.examId}/results`}>{e.title}</Link><span className="block">{showTime(e.submittedAt)}</span></span>
                {e.graded ? <><strong className="tabular-nums">{e.score} / {e.total}</strong><Share part={e.score} whole={e.total} low={33} /></> : <Chip tone="amber">To mark</Chip>}
              </li>
            ))}
          </ul>
        ) : <p>No exams taken yet.</p>}
      </Section>

      <Section title="Attendance">
        {attendance.length ? (
          <>
            <div className="mb-3 flex flex-wrap gap-2">
              <Chip tone="leaf">{count('present')} present</Chip><Chip tone="amber">{count('late')} late</Chip><Chip tone="lamp">{count('absent')} absent</Chip>
            </div>
            <ul className="panel">
              {attendance.slice(0, all ? undefined : 10).map((a) => (
                <li key={a._id} className="grid grid-cols-[1fr_auto] items-center gap-x-4 px-4 py-3 sm:grid-cols-[9rem_1fr_auto]">
                  <Link className="text-navy underline" href={`/sessions/${a._id}`}>{showDay(a.date)}</Link>
                  <span className="col-start-1 row-start-2 min-w-0 sm:col-auto sm:row-auto">{a.topic}</span>
                  <Chip tone={TONE[a.status]}>{a.status[0].toUpperCase() + a.status.slice(1)}</Chip>
                </li>
              ))}
            </ul>
            {attendance.length > 10 && <button className="btn mt-3" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer classes' : `Show all ${attendance.length} classes`}</button>}
          </>
        ) : <p>No attendance recorded yet.</p>}
      </Section>
      {editing && <StudentForm student={student} onClose={() => setEditing(false)} onSaved={reload} />}
      {login && <LoginDetails logins={[login]} onClose={() => setLogin(null)} />}
    </Page>
  );
}
