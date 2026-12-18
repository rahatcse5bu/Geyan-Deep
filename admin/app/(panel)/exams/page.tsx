'use client';

import Link from 'next/link';
import { useState } from 'react';
import { showTime } from '@/lib/dates';
import { Icon } from '@/lib/icons';
import { examLink, examShareMessage } from '@/lib/messages';
import { Dialog } from '@/lib/overlays';
import { batchLabel } from '@/lib/batch';
import type { ExamRow } from '@/lib/types';
import { Chip, copy, DeleteButton, Empty, Filter, Loading, Page, Quiet, Search, useApi } from '@/lib/ui';

type View = 'all' | 'open' | 'coming' | 'closed';
const LABEL = { open: 'Open now', coming: 'Upcoming', closed: 'Closed' } as const;
const TONE = { open: 'leaf', coming: 'navy', closed: 'plain' } as const;

export default function Exams() {
  const { data, error, reload } = useApi<ExamRow[]>('/exams');
  const [search, setSearch] = useState('');
  const [view, setView] = useState<View>('all');
  const [sharing, setSharing] = useState<ExamRow | null>(null);
  const now = new Date().toISOString();
  const state = (e: ExamRow) => (e.startsAt > now ? 'coming' : e.endsAt > now ? 'open' : 'closed');
  const count = (v: View) => data?.filter((e) => v === 'all' || state(e) === v).length ?? 0;
  const term = search.trim().toLowerCase();
  const shown = data?.filter((e) => (view === 'all' || state(e) === view) &&
    [e.title, ...e.batches.map(batchLabel)].some((v) => v.toLowerCase().includes(term)));
  const create = <Link className="btn btn-main" href="/exams/new"><Icon name="plus" /> Create exam</Link>;

  return (
    <Page title="Exams" action={!!data?.length && create}>
      {!!data?.length && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <Filter<View>
            label="Which exams" value={view} onChange={setView}
            options={[['all', `All ${count('all')}`], ['open', `Open ${count('open')}`], ['coming', `Upcoming ${count('coming')}`], ['closed', `Closed ${count('closed')}`]]}
          />
          <Search label="Search exams or batches" value={search} onChange={setSearch} />
        </div>
      )}
      {!shown ? <Loading error={error} /> : !data!.length ? (
        <Empty title="No exams yet"><p>Create one, then assign it to a batch or share its link.</p>{create}</Empty>
      ) : !shown.length ? <Empty title="No exams match"><button className="btn" onClick={() => { setView('all'); setSearch(''); }}>Show all exams</button></Empty> : (
        <ul className="records">
          {shown.map((e) => {
            const audience = [...e.batches.map(batchLabel), ...(e.openLink ? ['anyone with the link'] : [])].join(', ');
            return (
              <li key={e._id}>
                <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
                  <div className="grow basis-72">
                    <p className="flex flex-wrap items-center gap-x-3 mb-2 gap-y-1 text-xl leading-snug font-bold">{e.title} <Chip tone={TONE[state(e)]}>{LABEL[state(e)]}</Chip></p>
                    <p>{showTime(e.startsAt)} to {showTime(e.endsAt)}</p>
                    <p className="text-muted">{e.questionCount} questions · {e.total} marks · {e.durationMinutes} minutes</p>
                    <p className="text-muted">{audience ? `For ${audience}` : <span className="font-semibold text-lamp">Not assigned to anyone yet</span>}</p>
                  </div>
                  <Link className={`btn ${e.toMark ? 'btn-main' : ''}`} href={`/exams/${e._id}/results`}>
                    {e.toMark ? `Mark ${e.toMark} ${e.toMark === 1 ? 'paper' : 'papers'}` : `Results (${e.submitted})`}
                  </Link>
                </div>
                <div className="flex flex-wrap gap-x-2">
                  <Quiet icon="share" onClick={() => setSharing(e)}>Share</Quiet>
                  <Link className="btn-quiet" href={`/exams/${e._id}`}><Icon name="edit" /> Edit</Link>
                  <Link className="btn-quiet" href={`/exams/new?from=${e._id}`}><Icon name="copy" /> Duplicate</Link>
                  <DeleteButton
                    path={`/exams/${e._id}`} onDone={reload} done="Exam deleted" title={`Delete “${e.title}”?`}
                    body={`${e.submitted ? `${e.submitted} results are deleted too. ` : ''}This cannot be undone.`}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {sharing && (
        <Dialog title={`Share “${sharing.title}”`} onClose={() => setSharing(null)}>
          {!sharing.openLink && !sharing.batches.length && <p className="error mb-4">Nobody can take this exam yet. Edit it and choose who it is for.</p>}
          {!!sharing.batches.length && <p className="mb-3 font-semibold">Assigned to {sharing.batches.map(batchLabel).join(', ')}</p>}
          <p className="rounded-md bg-mist p-3 break-all">{examLink(sharing._id)}</p>
          <p className="mt-3">{sharing.openLink ? 'Anyone who opens this link can take the exam with a name and phone number.' : 'Only students in the assigned batches can start the exam. They log in with their ID and PIN.'}</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <button className="btn grow" onClick={() => copy(examLink(sharing._id), 'Link copied')}><Icon name="copy" /> Copy link</button>
            <a className="btn btn-leaf grow" target="whatsapp" href={`https://wa.me/?text=${encodeURIComponent(examShareMessage(sharing))}`}><Icon name="message" /> Send to a WhatsApp group</a>
          </div>
        </Dialog>
      )}
    </Page>
  );
}
