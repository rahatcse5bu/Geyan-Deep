'use client';

import Link from 'next/link';
import { useState } from 'react';
import { dayFromNow, showClock, showDay, showTime } from '@/lib/dates';
import { Icon } from '@/lib/icons';
import { followUpMessage } from '@/lib/messages';
import { batchLabel } from '@/lib/batch';
import type { Batch, ExamRow, Session, Student } from '@/lib/types';
import { Chip, Empty, Loading, Page, Section, useApi } from '@/lib/ui';
import { SendMany, WhatsApp, type Letter } from '@/lib/whatsapp';

type Missing = Student & { missed: number };

export default function Today() {
  const [today] = useState(() => dayFromNow(0));
  const sessions = useApi<Session[]>(`/sessions?from=${today}&to=${today}`);
  const exams = useApi<ExamRow[]>('/exams');
  const batches = useApi<Batch[]>('/batches');
  const followUp = useApi<Missing[]>('/students/follow-up');
  const toMark = exams.data?.filter((e) => e.toMark);
  const now = new Date().toISOString();
  const current = exams.data?.filter((e) => e.endsAt > now).reverse();
  const letter = (s: Missing): Letter => ({
    id: `followup:${s._id}:${s.missed}:${today}`, name: s.name, phone: s.guardianPhone, text: followUpMessage(s, s.missed),
  });

  const steps = batches.data && exams.data && [
    { done: !!batches.data.length, href: '/batches', text: 'Add a batch' },
    { done: batches.data.some((b) => b.studentCount), href: '/students', text: 'Add students, one by one or pasted from Excel' },
    { done: !!exams.data.length, href: '/exams/new', text: 'Create an exam' },
  ];
  const next = steps?.findIndex((s) => !s.done) ?? -1;

  return (
    <Page title="Today" note={showDay(today)} action={
      <Link className="btn btn-main" href="/exams/new"><Icon name="plus" /> Create exam</Link>
    }>
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {([
          ['Students', batches.data?.reduce((sum, b) => sum + b.studentCount, 0), 'students', 'bg-mist text-navy'],
          ['Batches', batches.data?.length, 'batches', 'bg-[#e9efff] text-[#45599c]'],
          ['Classes today', sessions.data?.length, 'sessions', 'bg-[#fff1d7] text-amber'],
          ['Papers to mark', toMark?.reduce((sum, e) => sum + e.toMark, 0), 'exams', 'bg-[#f7e9f2] text-[#8a416f]'],
        ] as const).map(([label, count, icon, color]) => (
          <Link key={icon} href={`/${icon}`} className="card flex items-center gap-2 p-2.5 hover:border-navy sm:gap-3 sm:p-4 lg:p-5">
            <span className={`flex size-8 shrink-0 items-center justify-center rounded-xl sm:size-11 ${color}`}><Icon name={icon} className="size-5 sm:size-6" /></span>
            <span><span className="block text-sm leading-tight font-medium text-muted">{label}</span>
              <strong className="block text-3xl leading-tight tabular-nums">{count ?? '—'}</strong>
            </span>
          </Link>
        ))}
      </div>
      {batches.error && <p className="error" role="alert">{batches.error}</p>}
      {steps && next >= 0 && (
        <section className="mb-8 rounded-2xl border border-navy/15 bg-mist p-6">
          <h2 className="text-lg font-bold">Set up your coaching center</h2>
          <ol className="mt-2">
            {steps.map((s, i) => (
              <li key={s.href} className="flex min-h-12 items-center gap-3">
                <span className={`flex size-7 shrink-0 items-center justify-center rounded-full font-semibold ${s.done ? 'bg-leaf text-white' : 'border border-navy bg-white'}`}>
                  {s.done ? <Icon name="check" className="size-4" /> : i + 1}
                </span>
                {i === next ? <Link className="btn btn-main" href={s.href}>{s.text}</Link> : <span>{s.text}{s.done && <span className="sr-only">, done</span>}</span>}
              </li>
            ))}
          </ol>
        </section>
      )}

      <Section title="Classes today" action={<Link className="btn-quiet" href="/sessions">View sessions</Link>}>
        {!sessions.data ? <Loading error={sessions.error} /> : !sessions.data.length ? (
          <Empty title="No classes today"><Link className="btn" href="/sessions">Add a session</Link></Empty>
        ) : (
          <ul className="panel">
            {[...sessions.data].reverse().map((s) => (
              <li key={s._id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                <span className="w-20 font-semibold tabular-nums">{showClock(s.time) || 'Any time'}</span>
                <span className="grow basis-40"><strong>{batchLabel(s.batch)}</strong>{s.topic && <span className="block">{s.topic}</span>}</span>
                {!!s.marked && <Chip tone={s.absent ? 'lamp' : 'leaf'}>{s.absent ? `${s.absent} absent` : 'All present'}</Chip>}
                <Link className={`btn ${s.marked ? '' : 'btn-main'}`} href={`/sessions/${s._id}`}>{s.marked ? 'Open register' : 'Take attendance'}</Link>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {(followUp.error || !!followUp.data?.length) && (
        <Section
          title="Repeated absences"
          action={followUp.data && <SendMany label="Message all guardians" title="Students who keep missing class" letters={followUp.data.map(letter)} />}
        >
          {!followUp.data ? <Loading error={followUp.error} /> : (
            <ul className="panel">
              {followUp.data.map((s) => (
                <li key={s._id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                  <span className="grow basis-40"><Link className="font-semibold text-navy underline" href={`/students/${s._id}`}>{s.name}</Link><span className="block">{batchLabel(s.batch)}</span></span>
                  <Chip tone="lamp">Missed last {s.missed}</Chip>
                  <WhatsApp letter={letter(s)} />
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}

      {!!toMark?.length && (
        <Section title="Papers to mark">
          <ul className="panel">
            {toMark.map((e) => (
              <li key={e._id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                <strong className="grow basis-40">{e.title}</strong>
                <Chip tone="amber">{e.toMark} to mark</Chip>
                <Link className="btn btn-main" href={`/exams/${e._id}/results`}>Mark answers</Link>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Open and upcoming exams" action={<Link className="btn-quiet" href="/exams">View all exams</Link>}>
        {!current ? <Loading error={exams.error} /> : !current.length ? (
          <Empty title="No exams coming up" />
        ) : (
          <ul className="panel">
            {current.map((e) => (
              <li key={e._id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                <span className="grow basis-40">
                  <strong>{e.title}</strong>
                  <span className="block">{e.startsAt > now ? `Opens ${showTime(e.startsAt)}` : `Closes ${showTime(e.endsAt)}, ${e.submitted} submitted`}</span>
                </span>
                <Chip tone={e.startsAt > now ? 'navy' : 'leaf'}>{e.startsAt > now ? 'Upcoming' : 'Open now'}</Chip>
                <Link className="btn" href={`/exams/${e._id}/results`}>Results</Link>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </Page>
  );
}
