'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { downloadCsv } from '@/lib/csv';
import { api } from '@/lib/api';
import { downloadPdf, PdfButton, type Report } from '@/lib/pdf';
import { ascii } from '@/lib/paste';
import { Icon } from '@/lib/icons';
import { Notice } from '@/lib/notice';
import { LoginDetails, PasteStudents, showPhone, StudentForm } from '@/lib/student-form';
import { batchLabel } from '@/lib/batch';
import type { Batch, Login, StudentListed } from '@/lib/types';
import { Empty, Field, FormDialog, Loading, Page, Quiet, Search, Share, useApi } from '@/lib/ui';

const rate = (s: StudentListed) => (s.marked ? s.attended / s.marked : 2);
const SORTS: Record<string, [string, (a: StudentListed, b: StudentListed) => number]> = {
  code: ['ID', (a, b) => a.code - b.code],
  name: ['Name', (a, b) => a.name.localeCompare(b.name)],
  low: ['Lowest attendance', (a, b) => rate(a) - rate(b)],
};

function Students() {
  const { data, error, reload } = useApi<StudentListed[]>('/students');
  const batches = useApi<Batch[]>('/batches');
  const [batch, setBatch] = useState(useSearchParams().get('batch') ?? '');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('code');
  const [open, setOpen] = useState<'add' | 'paste' | 'notice' | 'pins' | null>(null);
  const [logins, setLogins] = useState<Login[] | null>(null);

  const term = ascii(search.trim().toLowerCase());
  const shown = data?.filter((s) =>
    (!batch || s.batch?._id === batch) &&
    (!term || [s.name, s.guardianName, String(s.code), s.guardianPhone, s.phone, showPhone(s.guardianPhone), showPhone(s.phone)].some((v) => ascii(v.toLowerCase()).includes(term))))
    .sort(SORTS[sort][1]);
  const chosen = batches.data?.find((b) => b._id === batch);
  const buttons = (
    <>
      <button className="btn" onClick={() => setOpen('paste')}><Icon name="paste" /> Add from Excel</button>
      <button className="btn btn-main" onClick={() => setOpen('add')}><Icon name="plus" /> Add student</button>
    </>
  );

  function report(students: StudentListed[], pins?: Pins): Report {
    const unavailable = pins && students.some(s => !pins[s._id]);
    return {
      title: pins ? 'Student list with PINs (confidential)' : 'Student list',
      subtitle: chosen ? batchLabel(chosen) : 'All batches',
      summary: `${students.length} of ${data!.length} students   •   Sorted by ${SORTS[sort][0]}${term ? '   •   Filtered' : ''}`
        + (unavailable ? '\nUnavailable means there is no printable PIN. Use New PIN on the student profile to issue a replacement.' : ''),
      landscape: true,
      columns: pins ? [
        ['ID', 35], ['PIN', 48], ['Student', 120], ['Batch', 100], ['Guardian', 115],
        ['Guardian phone', 96], ['Student phone', 94], ['Attendance', 72],
      ] : [
        ['ID', 40], ['Student', 143], ['Batch', 120], ['Guardian', 120],
        ['Guardian phone', 98], ['Student phone', 98], ['Attendance', 74],
      ],
      rows: students.map((s) => [
        s.code, ...(pins ? [pins[s._id] ?? 'Unavailable'] : []), s.name, batchLabel(s.batch),
        s.guardianName, showPhone(s.guardianPhone), showPhone(s.phone),
        s.marked ? `${s.attended}/${s.marked} (${Math.round(100 * s.attended / s.marked)}%)` : 'No classes',
      ]),
    };
  }

  function pick(id: string) {
    setBatch(id);
    // Kept in the address, so Back from a student returns to the same batch.
    window.history.replaceState(null, '', id ? `?batch=${id}` : '/students');
  }

  return (
    <Page title="Students" action={!!data?.length && buttons}>
      {!!data?.length && (
        <div className="card mb-2 grid grid-cols-2 gap-2 p-3 sm:gap-3 sm:p-4 lg:grid-cols-[2fr_1fr_1fr]">
          <div className="col-span-2 lg:col-span-1"><Search label="Search name, ID or phone" value={search} onChange={setSearch} /></div>
          <select aria-label="Batch" className="field max-sm:px-2" value={batch} onChange={(e) => pick(e.target.value)}>
            <option value="">All batches</option>
            {batches.data?.map((b) => <option key={b._id} value={b._id}>{batchLabel(b)}</option>)}
          </select>
          <select aria-label="Sort by" className="field max-sm:px-2" value={sort} onChange={(e) => setSort(e.target.value)}>
            {Object.entries(SORTS).map(([key, [label]]) => <option key={key} value={key}>Sort: {label}</option>)}
          </select>
        </div>
      )}
      {!shown ? <Loading error={error} /> : !data!.length ? (
        <Empty title="No students yet"><p>Each student gets an ID and PIN for the exam website.</p><div className="flex flex-wrap justify-center gap-2">{buttons}</div></Empty>
      ) : (
        <>
          <div className="my-3 flex flex-wrap items-center gap-2 max-sm:[&>button]:grow max-sm:[&>button]:px-2">
            <p className="grow" role="status">{shown.length} {shown.length === 1 ? 'student' : 'students'}</p>
            <Quiet icon="message" disabled={!shown.length || (!!batch && !chosen)} onClick={() => setOpen('notice')}>{term ? `Message matching guardians (${shown.length})` : `Message ${chosen ? batchLabel(chosen) : 'all'} guardians`}</Quiet>
            <Quiet
              icon="download" disabled={!shown.length}
              onClick={() => downloadCsv(chosen ? `Students ${batchLabel(chosen)}` : 'Students', [
                ['ID', 'Name', 'Batch', 'Guardian', 'Guardian phone', 'Student phone', 'Classes attended', 'Classes marked'],
                ...shown.map((s) => [s.code, s.name, batchLabel(s.batch), s.guardianName, showPhone(s.guardianPhone), showPhone(s.phone), s.attended, s.marked]),
              ])}
            >
              Download CSV
            </Quiet>
            <PdfButton disabled={!shown.length} getReport={() => report(shown)} />
            <Quiet icon="download" disabled={!shown.length} onClick={() => setOpen('pins')}>PDF with PINs</Quiet>
            {open === 'pins' && (
              <PinDownload students={shown} report={report} onClose={() => setOpen(null)} />
            )}
          </div>
          {!shown.length ? (
            <Empty title="No students match"><button className="btn" onClick={() => { setSearch(''); pick(''); }}>Show all students</button></Empty>
          ) : (
            <div className="panel">
              <div aria-hidden className="hidden grid-cols-[3rem_2fr_1.5fr_8rem_8rem] gap-x-3 bg-mist/70 px-4 py-3 text-sm font-semibold text-muted lg:grid">
                <span>ID</span><span>Student</span><span>Batch</span><span>Guardian phone</span><span>Attendance</span>
              </div>
              <ul className="divide-y divide-line">
                {shown.map((s) => (
                  <li key={s._id}>
                    <Link href={`/students/${s._id}`} className="grid grid-cols-[2.5rem_1fr_auto] items-center gap-x-2 px-3 py-3 hover:bg-mist focus-visible:-outline-offset-4 sm:gap-x-3 sm:px-4 lg:grid-cols-[3rem_2fr_1.5fr_8rem_8rem]">
                      <span className="text-muted tabular-nums">{s.code}</span>
                      <span className="min-w-0 font-semibold">{s.name}<span className="block font-normal text-muted lg:hidden">{batchLabel(s.batch)}</span></span>
                      <span className="hidden lg:block">{batchLabel(s.batch)}</span>
                      <span className="hidden tabular-nums lg:block">{showPhone(s.guardianPhone)}</span>
                      <span>{s.marked ? <><span className="sr-only">Attendance </span><Share part={s.attended} whole={s.marked} low={75} /></> : <span className="text-sm">No classes yet</span>}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
      {open === 'add' && <StudentForm batch={batch} onClose={() => setOpen(null)} onSaved={(created) => { if (created) setLogins([created]); reload(); }} />}
      {open === 'paste' && <PasteStudents batch={batch} onClose={() => setOpen(null)} onSaved={(created) => { setLogins(created); reload(); }} />}
      {open === 'notice' && <Notice batch={chosen} matches={term ? shown?.map((s) => s._id) : undefined} onClose={() => setOpen(null)} />}
      {logins && <LoginDetails logins={logins} onClose={() => setLogins(null)} />}
    </Page>
  );
}

type Pins = Record<string, string | null>;

function PinDownload({ students, report, onClose }: {
  students: StudentListed[];
  report: (students: StudentListed[], pins: Pins) => Report;
  onClose: () => void;
}) {
  return (
    <FormDialog
      title="Download PDF with PINs" save="Download PDF" onClose={onClose}
      onSave={async ({ password }) => {
        const pins: Pins = {};
        for (let i = 0; i < students.length; i += 1000) {
          const ids = students.slice(i, i + 1000).map(s => s._id);
          Object.assign(pins, await api<Pins>('/students/export-pins', 'POST', { ids, password }));
        }
        try {
          await downloadPdf(report(students, pins));
        } catch {
          throw new Error('Could not create the PDF. Try again.');
        }
      }}
    >
      <p>This private file includes login details for {students.length} {students.length === 1 ? 'student' : 'students'}. Keep it with authorized staff.</p>
      <p className="text-sm text-muted">Older PINs may show as unavailable. Downloading leaves all PINs unchanged.</p>
      <Field label="Admin password">
        <input className="field" type="password" name="password" autoComplete="current-password" required />
      </Field>
    </FormDialog>
  );
}

export default function StudentsPage() {
  return <Suspense><Students /></Suspense>;
}
