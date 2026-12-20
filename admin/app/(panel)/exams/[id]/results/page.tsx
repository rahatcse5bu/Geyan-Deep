'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { downloadCsv } from '@/lib/csv';
import { showTime } from '@/lib/dates';
import { Icon } from '@/lib/icons';
import { missedExamMessage, scoreMessage } from '@/lib/messages';
import { toast } from '@/lib/overlays';
import { PdfButton } from '@/lib/pdf';
import { labels } from '@/lib/question-fields';
import { ascii } from '@/lib/paste';
import { showPhone } from '@/lib/student-form';
import type { Exam, Question, Student } from '@/lib/types';
import { Chip, DeleteButton, Empty, Filter, Loading, Page, Search, Section, Share, useApi } from '@/lib/ui';
import { SendMany, WhatsApp, type Letter } from '@/lib/whatsapp';

type Attempt = {
  _id: string; student?: Pick<Student, '_id' | 'name' | 'code' | 'guardianPhone'>; guestName?: string; guestPhone?: string;
  submittedAt: string | null; score: number; graded: boolean;
  answers: { question: string; choice: number | null; text: string; matches?: number[]; marks: number | null }[];
};
type Results = { exam: Exam; total: number; attempts: Attempt[]; missing: Student[] };
type View = 'all' | 'mark';

export default function ResultsPage() {
  const { id } = useParams<{ id: string }>();
  const { data, error, reload } = useApi<Results>(`/exams/${id}/results`);
  const [search, setSearch] = useState('');
  const [view, setView] = useState<View>('all');
  if (!data) return <Page title="Results"><Loading error={error} /></Page>;
  const { exam, total, attempts, missing } = data;
  const closed = new Date(exam.endsAt) < new Date();
  const submitted = attempts.filter((a) => a.submittedAt);
  const graded = submitted.filter((a) => a.graded);
  const toMark = submitted.length - graded.length;
  // Until everyone is marked a place can still change, so none is shown or sent.
  const final = closed && graded.length === attempts.length;
  // Equal scores share a place: 1, 2, 2, 4.
  const place = (a: Attempt) => graded.filter((b) => b.score > a.score).length + 1;
  const nameOf = (a: Attempt) => a.student?.name ?? a.guestName ?? '';
  const average = graded.length ? Math.round((graded.reduce((sum, a) => sum + a.score, 0) / graded.length) * 100) / 100 : 0;

  const scoreLetter = (a: Attempt): Letter => ({
    id: `score:${a._id}:${a.score}${final ? `:${place(a)}/${graded.length}` : ''}`, name: a.student!.name, phone: a.student!.guardianPhone,
    text: scoreMessage(a.student!, exam.title, a.score, total, final && graded.length > 1 ? { at: place(a), of: graded.length } : undefined),
  });
  const missedLetter = (s: Student): Letter => ({ id: `missed:${id}:${s._id}`, name: s.name, phone: s.guardianPhone, text: missedExamMessage(s, exam.title) });
  const term = ascii(search.trim().toLowerCase());
  const shown = new Set((view === 'mark' && toMark ? submitted.filter((a) => !a.graded) : attempts)
    .filter((a) => ascii(`${nameOf(a)} ${a.student?.code ?? ''}`.toLowerCase()).includes(term)));

  return (
    <Page
      title={exam.title} note={`${closed ? 'Closed' : 'Closes'} ${showTime(exam.endsAt)}`}
      action={
        <>
          <button className="btn" onClick={() => reload().then((ok) => { if (ok) toast('Results are up to date'); })}><Icon name="repeat" /> Refresh</button>
          {!!submitted.length && (
            <button
              className="btn"
              onClick={() => downloadCsv(`Results ${exam.title}`, [
                ['Place', 'Name', 'ID', 'Phone', 'Score', 'Out of'],
                ...submitted.map((a) => [final ? place(a) : '', nameOf(a), a.student?.code ?? 'By link', showPhone(a.student?.guardianPhone ?? a.guestPhone), a.graded ? a.score : 'Not marked', total]),
                ...missing.map((s) => ['', s.name, s.code, showPhone(s.guardianPhone), closed ? 'Absent' : 'Not started', total]),
              ])}
            >
              <Icon name="download" /> Download CSV
            </button>
          )}
          <PdfButton
            label="All results PDF"
            disabled={!attempts.length && !missing.length}
            getReport={() => ({
              title: 'Exam results',
              subtitle: exam.title,
              summary: [
                final ? 'Final' : 'Provisional', `Out of ${total}`, `${submitted.length} submitted`,
                `${graded.length} graded`, graded.length ? `Average ${average}` : '',
              ].filter(Boolean).join('   •   '),
              columns: [['Place', 40], ['ID', 57], ['Student', 217], ['Status', 86], ['Score', 71]],
              rows: [
                ...attempts.map((a) => [
                  final ? place(a) : '', a.student?.code ?? 'By link', nameOf(a),
                  !a.submittedAt ? 'Writing now' : a.graded ? 'Graded' : 'To mark',
                  a.submittedAt && a.graded ? `${a.score} / ${total}` : '',
                ]),
                ...missing.map((s) => ['', s.code, s.name, closed ? 'Absent' : 'Not started', '']),
              ],
            })}
          />
        </>
      }
    >
      {!attempts.length ? <Empty title="Nobody has taken this exam yet"><Link className="btn" href="/exams">Back to exams</Link></Empty> : (
        <>
          <dl className="metrics">
            {[
              ['Submitted', `${submitted.length}${exam.batches.length ? ` of ${attempts.length + missing.length}` : ''}`],
              ['Average', graded.length ? `${average} / ${total}` : 'Not marked yet'],
              ['Highest', graded.length ? `${Math.max(...graded.map((a) => a.score))} / ${total}` : 'Not marked yet'],
              ['Lowest', graded.length ? `${Math.min(...graded.map((a) => a.score))} / ${total}` : 'Not marked yet'],
            ].map(([label, value]) => <div key={label}><dt className="text-sm">{label}</dt><dd className="text-xl leading-tight font-bold tabular-nums">{value}</dd></div>)}
          </dl>

          <div className="mt-5 flex flex-wrap items-center gap-2">
            <Search label="Find a paper by name or ID" value={search} onChange={setSearch} />
            {!!toMark && <Filter<View> label="Which papers" value={view} onChange={setView} options={[['all', `All ${attempts.length}`], ['mark', `To mark ${toMark}`]]} />}
            <SendMany label="Send scores" title="Send scores to guardians" letters={graded.filter((a) => a.student).map(scoreLetter)} main={!toMark} />
          </div>
          {!!toMark && <p className="mt-2 text-sm">Positions appear once the exam is closed and every paper is marked.</p>}

          {!!error && <p className="error mt-3" role="alert">{error}</p>}
          {!shown.size && <div className="mt-4"><Empty title="No matching papers">
            <button className="btn" onClick={() => { setSearch(''); setView('all'); }}>Show all papers</button>
          </Empty></div>}
          <ul hidden={!shown.size} className="panel mt-3">
            {attempts.map((a) => (
              <li key={a._id} hidden={!shown.has(a)} className="px-5 py-4">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  {final && <span className="w-8 text-lg font-bold tabular-nums" aria-label={`Place ${place(a)}`}>{place(a)}</span>}
                  <p className="grow basis-44">
                    {a.student ? <Link className="font-semibold text-navy underline" href={`/students/${a.student._id}`}>{nameOf(a)}</Link> : <strong>{nameOf(a)}</strong>}
                    <span className="block">{a.student ? `ID ${a.student.code}` : `${showPhone(a.guestPhone)}, by link`}</span>
                  </p>
                  {!a.submittedAt ? <Chip tone="navy">Writing now</Chip> : !a.graded ? <Chip tone="amber">To mark</Chip> : (
                    <><strong className="text-lg tabular-nums">{a.score} / {total}</strong><Share part={a.score} whole={total} low={33} /></>
                  )}
                  {a.student && a.submittedAt && a.graded && <WhatsApp letter={scoreLetter(a)} />}
                </div>
                {a.submittedAt && (
                  <details open={!a.graded}>
                    <summary className="min-h-11 w-fit py-2.5 font-semibold text-navy hover:underline">{a.graded ? 'Review answers' : 'Mark answers'}</summary>
                    <AnswerSheet attempt={a} questions={exam.questions} onSaved={reload} />
                    <DeleteButton
                      path={`/attempts/${a._id}`} label="Delete and allow a retake" onDone={reload} done={`${nameOf(a)} can take the exam again`}
                      title={`Let ${nameOf(a)} take the exam again?`} body="The answers and score of this attempt are deleted. This cannot be undone."
                    />
                  </details>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      {!!missing.length && (
        <Section
          title={`${closed ? 'Did not take it' : 'Not started yet'} (${missing.length})`}
          action={closed && <SendMany label="Message guardians" title="Students who missed the exam" letters={missing.map(missedLetter)} />}
        >
          <ul className="panel">
            {missing.map((s) => (
              <li key={s._id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <span><strong>{s.name}</strong> <span className="block">ID {s.code}</span></span>
                {closed && <WhatsApp letter={missedLetter(s)} />}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {!!submitted.length && <Analysis exam={exam} attempts={submitted} />}
    </Page>
  );
}

/** Which questions the class found hard, hardest first, so the teacher knows what to teach again. */
function Analysis({ exam, attempts }: { exam: Exam; attempts: Attempt[] }) {
  const rows = exam.questions.map((q, i) => {
    const answers = attempts.map((a) => a.answers.find((x) => x.question === q._id));
    const optional = (q.type === 'short' && exam.shortLimit) || (q.type === 'written' && exam.writtenLimit);
    const marked = answers.filter((a) => a && a.marks !== null && (!optional || a.text.trim()));
    const skipped = optional && !answers.some((a) => a?.text.trim());
    const earned = marked.reduce((sum, a) => sum + Math.max(0, a!.marks!), 0);
    const picks = q.options.map((_, n) => answers.filter((a) => a?.choice === n).length);
    return { q, i, skipped, marked: marked.length, share: marked.length ? earned / (marked.length * q.marks) : 2, earned, picks };
  }).sort((a, b) => a.share - b.share);
  return (
    <Section title="Question by question, hardest first">
      <ul className="panel">
        {rows.map(({ q, i, skipped, marked, earned, picks }) => (
          <li key={q._id} className="px-4 py-3">
            <div className="flex items-start justify-between gap-4">
              <p className="min-w-0 font-semibold whitespace-pre-wrap">{i + 1}. {q.text}</p>
              {marked ? <Share part={earned} whole={marked * q.marks} low={50} /> : skipped ? <Chip>Not chosen</Chip> : <Chip tone="amber">To mark</Chip>}
            </div>
            {(q.type === 'mcq' || q.type === 'truefalse') && (
              <ul className="mt-1 flex flex-wrap gap-x-5">
                {picks.map((n, at) => (
                  <li key={at} className={at === q.correct ? 'font-semibold text-leaf' : ''}>
                    {q.options[at]}{at === q.correct && ' (correct)'}: {n}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}

function AnswerSheet({ attempt, questions, onSaved }: { attempt: Attempt; questions: Question[]; onSaved: () => Promise<boolean> }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const needsMarks = questions.some((q) => (q.type === 'written' || q.type === 'short') && attempt.answers.some((a) => a.question === q._id && a.text.trim()));

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const marks = [...new FormData(e.currentTarget)].filter(([, v]) => v !== '').map(([question, v]) => ({ question, marks: Number(v) }));
    setBusy(true);
    setError('');
    try {
      await api(`/attempts/${attempt._id}/marks`, 'PUT', { marks });
      const refreshed = await onSaved();
      if (refreshed) toast('Marks saved');
      else setError('Marks saved. Refresh the results to see the updated score.');
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  return (
    <form onSubmit={save} className="mb-3 rounded-2xl bg-mist p-4 sm:p-6">
      <ol className="space-y-5">
        {questions.map((q, i) => {
          const a = attempt.answers.find((x) => x.question === q._id);
          return (
            <li key={q._id}>
              <p className="text-sm font-semibold text-navy">{labels[q.type]} · {q.markSplit && `${q.markSplit} = `}{q.marks} marks</p>
              <p className="font-semibold whitespace-pre-wrap">{i + 1}. {q.text}</p>
              {q.type === 'mcq' || q.type === 'truefalse' ? (
                <p>
                  {a?.choice == null ? 'No answer.' : q.options[a.choice]}{' '}
                  {a?.choice === q.correct
                    ? <strong className="text-leaf">Correct, +{q.marks}</strong>
                    : <strong className="text-lamp">{a?.choice != null && `Wrong${a.marks ? `, ${a.marks}` : ''}. `}Correct answer: {q.options[q.correct!]}</strong>}
                </p>
              ) : q.type === 'blank' ? (
                <div>
                  <p>{a?.text || 'No answer'} · <strong>{a?.marks ?? 0} / {q.marks}</strong></p>
                  <p>Accepted answers · {q.accepted?.join(' / ')}</p>
                </div>
              ) : q.type === 'matching' ? (
                <div>
                  <ul className="divide-y divide-line rounded-xl bg-white px-3">
                    {q.prompts?.map((prompt, n) => {
                      const chosen = a?.matches?.[n] ?? -1;
                      const correct = q.matchKey![n];
                      return <li key={n} className="py-2">
                        <p>{prompt} → {q.options[chosen] ?? 'No answer'}</p>
                        {chosen === correct ? <strong className="text-leaf">Correct</strong> :
                          <strong className="text-lamp">Correct match · {q.options[correct]}</strong>}
                      </li>;
                    })}
                  </ul>
                  <p className="mt-1 font-semibold">{a?.marks ?? 0} / {q.marks}</p>
                </div>
              ) : a?.text.trim() ? (
                <>
                  <p className="my-2 rounded bg-white p-3 whitespace-pre-wrap">{a.text}</p>
                  <label className="flex items-center gap-2">
                    Marks out of {q.marks}
                    <input name={q._id} type="number" min={0} max={q.marks} step={0.25} className="field w-24" defaultValue={a.marks ?? ''} />
                  </label>
                </>
              ) : <p>No answer</p>}
            </li>
          );
        })}
      </ol>
      {error && <p role="alert" className="error mt-4">{error}</p>}
      {needsMarks && <button className="btn btn-main mt-5" disabled={busy}>{busy ? 'Saving…' : 'Save marks'}</button>}
    </form>
  );
}
