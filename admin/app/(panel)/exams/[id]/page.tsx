'use client';

import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { showTime, toLocalInput } from '@/lib/dates';
import { Icon } from '@/lib/icons';
import { ask, Dialog, toast, useUnsaved } from '@/lib/overlays';
import { blank, isEmpty, kinds, labels, sampleLayout, type Row } from '@/lib/question-fields';
import { QuestionEditor } from '@/lib/question-editor';
import { questionIssue, setupIssue } from '@/lib/exam-check';
import { ImportQuestions, Preview } from '@/lib/import-questions';
import { batchLabel } from '@/lib/batch';
import { BatchDialog } from '@/lib/batch-form';
import type { Batch, Exam } from '@/lib/types';
import { Field, Loading, Page, Quiet, useApi } from '@/lib/ui';

type Draft = Omit<Exam, '_id'> & { _id?: string };
const studentCount = (n: number) => `${n} ${n === 1 ? 'student' : 'students'}`;

export default function ExamPage() {
  const { id } = useParams<{ id: string }>();
  return id === 'new' ? <Suspense><NewExam /></Suspense> : <ExistingExam id={id} />;
}

const freshTimes = () => {
  const hour = Math.ceil(Date.now() / 3_600_000) * 3_600_000;
  return { startsAt: new Date(hour).toISOString(), endsAt: new Date(hour + 86_400_000).toISOString() };
};

function NewExam() {
  const params = useSearchParams();
  const from = params.get('from');
  const batch = params.get('batch');
  // Local time and new row IDs belong to this browser, including when opening a deep link.
  const [exam, setExam] = useState<Draft | null>(null);
  useEffect(() => {
    setExam({ title: '', instructions: '', batches: batch ? [batch] : [], openLink: false, started: false, durationMinutes: 30, questions: [], ...freshTimes() });
  }, [batch]);
  if (from) return <CopyExam key={from} id={from} />;
  return exam ? <Editor key={exam.batches[0]} exam={exam} /> : <Page title="Create exam"><Loading error="" /></Page>;
}

function CopyExam({ id }: { id: string }) {
  const { data, error } = useApi<Exam>(`/exams/${id}`);
  if (!data) return <Page title="Create exam"><Loading error={error} /></Page>;
  // New times and no batches: the copy must not reach students until the teacher says so.
  return (
    <Editor
      exam={{
        ...data, _id: undefined, title: `${data.title} (copy)`.slice(0, 200), started: false, batches: [], openLink: false, ...freshTimes(),
        questions: data.questions.map((q) => ({ ...q, _id: undefined })),
      }}
    />
  );
}

function ExistingExam({ id }: { id: string }) {
  const { data, error } = useApi<Exam>(`/exams/${id}`);
  return data ? <Editor exam={data} /> : <Page title="Exam"><Loading error={error} /></Page>;
}

function Editor({ exam }: { exam: Draft }) {
  const router = useRouter();
  const batches = useApi<Batch[]>('/batches');
  const [assigned, setAssigned] = useState(exam.batches);
  const [addingBatch, setAddingBatch] = useState(false);
  const [openLink, setOpenLink] = useState(exam.openLink);
  const available = batches.data?.filter((b) => !assigned.includes(b._id));
  const selected = assigned.map((id) => ({ id, batch: batches.data?.find((b) => b._id === id) }));
  const invalidBatch = selected.some(({ batch }) => !batch);
  const batchPrompt = !batches.data ? (batches.error ? 'Batches unavailable' : 'Loading batches…')
    : !batches.data.length ? 'No batches yet'
    : !available?.length ? 'All batches selected'
    : assigned.length ? 'Choose another batch' : 'Choose a class and batch';
  const [questions, setQuestions] = useState<Row[]>(() =>
    exam.questions.length ? exam.questions.map((q) => ({ ...q, key: q._id ?? crypto.randomUUID() })) : [blank('mcq')]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pasting, setPasting] = useState<'text' | 'json' | null>(null);
  const [opens, setOpens] = useState(toLocalInput(exam.startsAt));
  const [closes, setCloses] = useState(toLocalInput(exam.endsAt));
  const [changed, setChanged] = useState(false);
  useUnsaved(changed);
  const [limits, setLimits] = useState({ short: exam.shortLimit ?? 0, written: exam.writtenLimit ?? 0 });
  const sections = (['short', 'written'] as const).map((type) => {
    const rows = questions.filter((q) => q.type === type);
    const limit = limits[type] && limits[type] < rows.length ? limits[type] : 0;
    return { type, rows, limit, unequal: !!limit && rows.some((q) => q.marks !== rows[0].marks) };
  });
  const total = questions.reduce((sum, q) => sum + (q.marks || 0), 0) -
    sections.reduce((sum, { rows, limit }) => sum + (limit ? (rows.length - limit) * (rows[0].marks || 0) : 0), 0);
  const unequal = sections.some((s) => s.unequal);
  const [step, setStep] = useState(0);
  const [index, setIndex] = useState(0);
  const [adding, setAdding] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [title, setTitle] = useState(exam.title);
  const [instructions, setInstructions] = useState(exam.instructions);
  const [duration, setDuration] = useState(String(exam.durationMinutes));
  const [penalty, setPenalty] = useState(String(exam.negativeMarks ?? 0));
  const [shuffle, setShuffle] = useState(!!exam.shuffle);
  const current = questions[index];
  const untouched = questions.length === 1 && current.emptySlot;
  const setupError = setupIssue(title, opens, closes, duration, penalty) ||
    (batches.error ? 'Reload the batch list.' : !batches.data ? 'Loading batches…' :
      invalidBatch ? 'Remove the unavailable batch.' : assigned.length > 200 ? 'Choose up to 200 batches.' : '');
  const issues = questions.map(questionIssue);
  const incomplete = issues.filter(Boolean).length;
  const ready = !setupError && !incomplete && !unequal;
  const summary = unequal ? 'Check marks' : `${total} ${total === 1 ? 'mark' : 'marks'}`;
  const count = `${questions.length} ${questions.length === 1 ? 'question' : 'questions'}`;
  const audience = openLink ? 'Anyone with the link' : assigned.length ? 'Selected batches only' : 'Private · No student access';

  function go(next: number, at = index) {
    if (next === 2) setReviewed(true);
    setError('');
    setIndex(at);
    setStep(next);
    requestAnimationFrame(() => {
      const target = document.getElementById('exam-step');
      target?.focus({ preventScroll: true });
      document.getElementById('exam-steps')?.scrollIntoView({ block: 'start' });
    });
  }

  function assign(id: string) {
    setAssigned(ids => ids.includes(id) ? ids : [...ids, id]);
    setChanged(true);
  }

  function update(rows: Row[]) {
    setQuestions(rows);
    setChanged(true);
  }

  function add(row: Row, duplicate = false) {
    const at = duplicate ? index + 1 : untouched ? 0 : questions.length;
    update(!duplicate && untouched ? [row] : questions.toSpliced(at, 0, row));
    setAdding(false);
    go(1, at);
  }

  function remove() {
    const run = () => {
      update(questions.toSpliced(index, 1));
      go(1, Math.min(index, questions.length - 2));
    };
    if (isEmpty(current)) run();
    else ask({ title: `Remove question ${index + 1}?`, body: current.text, action: 'Remove', danger: true, run });
  }

  async function save() {
    if (busy || !ready || step !== 2) return;
    const body = {
      title: title.trim(), instructions, batches: assigned, openLink,
      startsAt: new Date(opens).toISOString(), endsAt: new Date(closes).toISOString(),
      durationMinutes: Number(duration), negativeMarks: Number(penalty), shuffle,
      shortLimit: sections[0].limit, writtenLimit: sections[1].limit,
      questions: questions.map(({ key, emptySlot, ...q }) => q),
    };
    setBusy(true);
    setError('');
    try {
      await (exam._id ? api(`/exams/${exam._id}`, 'PUT', body) : api('/exams', 'POST', body));
      setChanged(false);
      toast(exam._id ? 'Changes saved' : openLink ? 'Exam created. Press Share to send its link' :
        assigned.length ? 'Exam assigned to the selected batches' : 'Exam saved privately');
      router.push('/exams');
    } catch (err) {
      setError((err as Error).message);
      requestAnimationFrame(() => document.getElementById('save-error')?.focus());
      setBusy(false);
    }
  }

  return (
    <Page title={exam._id ? 'Edit exam' : 'Create exam'}>
      <form className="exam-editor max-w-4xl" onSubmit={e => e.preventDefault()} noValidate onChange={e => { if (e.target instanceof HTMLElement && e.target.hasAttribute('name')) setChanged(true); }}>
        <nav id="exam-steps" aria-label="Exam steps" className="card mb-4 grid grid-cols-3 gap-1 p-1">
          {['Setup', 'Questions', 'Review'].map((name, n) => (
            <button key={name} type="button" disabled={busy} onClick={() => go(n)}
              aria-current={step === n ? 'step' : undefined}
              className={`flex min-h-12 items-center justify-center gap-1.5 rounded-xl text-sm font-semibold sm:gap-2 sm:text-base ${
                step === n ? 'bg-navy text-white' : 'text-muted hover:bg-mist'}`}>
              <span aria-hidden className={`grid size-5 shrink-0 place-items-center rounded-full text-xs font-bold min-[375px]:size-6 sm:text-sm ${
                step === n ? 'bg-white text-navy' : 'bg-mist text-navy'}`}>{n + 1}</span>
              {name}
            </button>
          ))}
        </nav>
        <h2 className="sr-only" tabIndex={-1} id="exam-step">
          {step === 0 ? 'Exam setup' : step === 1 ? `Question ${index + 1} of ${questions.length}` : 'Review exam'}
        </h2>
        {exam.started && (
          <p className="mb-4 rounded-xl bg-[#fbefd9] px-4 py-3 text-amber">
            Students have started. You can fix wording, correct answers and negative marks. Saving updates everyone’s scores.
          </p>
        )}
        {step === 0 && <>
          <section className="card space-y-4 p-4 sm:p-6">
            <h2 className="flex items-center gap-2 text-xl font-bold"><Icon name="exams" /> Exam details</h2>
            <Field label="Exam title">
              <input name="title" className="field" placeholder="e.g. English grammar · Weekly test" value={title}
                onChange={e => setTitle(e.target.value)} maxLength={200} required />
            </Field>
            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <label htmlFor="duration" className="font-semibold">Time limit (minutes)</label>
                <input id="duration" name="durationMinutes" type="number" inputMode="numeric" min={1} max={600}
                  className="field w-24" value={duration} onChange={e => setDuration(e.target.value)} required />
              </div>
              <div className="grid grid-cols-4 gap-2">
                {[15, 30, 45, 60].map(n => (
                  <button key={n} type="button" className="btn px-1 text-sm aria-pressed:border-navy aria-pressed:bg-mist aria-pressed:text-navy"
                    aria-pressed={+duration === n} onClick={() => { setDuration(String(n)); setChanged(true); }}>{n} min</button>
                ))}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Opens"><input name="startsAt" type="datetime-local" className="field" value={opens} onChange={e => setOpens(e.target.value)} required /></Field>
              <Field label="Closes"><input name="endsAt" type="datetime-local" className="field" value={closes} onChange={e => setCloses(e.target.value)} required /></Field>
            </div>
            {opens && closes && opens >= closes ? <p className="error" role="alert">Choose a closing time after the opening time.</p> :
              <p className="-mt-2 text-sm text-muted">Students see correct answers after the exam closes.</p>}
            <details className="group border-t border-line pt-2" open={!!instructions || !!+penalty || shuffle || penalty === ''}>
              <summary className="flex min-h-11 items-center justify-between gap-2 font-semibold text-navy">
                Instructions &amp; marking <Icon name="chevron" className="size-5 rotate-90 group-open:-rotate-90" />
              </summary>
              <div className="mt-2 space-y-3">
                <Field label="Instructions (optional)"><textarea name="instructions" className="field" rows={3} value={instructions} onChange={e => setInstructions(e.target.value)} maxLength={5000} /></Field>
                <Field label="Marks deducted per wrong MCQ" hint="Use 0 for no deduction.">
                  <input name="negativeMarks" type="number" inputMode="decimal" min={0} max={100} step={0.01} className="field" value={penalty} onChange={e => setPenalty(e.target.value)} required />
                </Field>
                <label className="flex min-h-11 items-center gap-2">
                  <input type="checkbox" name="shuffle" checked={shuffle} onChange={e => setShuffle(e.target.checked)} disabled={exam.started} className="size-5 accent-navy" />
                  Shuffle questions for each student
                </label>
              </div>
            </details>
          </section>
          <section className="card mt-5 p-4 sm:p-6" aria-labelledby="assign-heading">
            <h2 id="assign-heading" className="flex items-center gap-2 text-xl font-bold"><Icon name="batches" /> Assign batches</h2>
            <p className="mt-1 text-sm text-muted">Students in the selected batches will see this exam when they log in.</p>
            {batches.error && <div className="mt-3 flex flex-wrap items-center gap-2">
              <p role="alert" className="text-lamp">Could not refresh the batch list.</p>
              <Quiet icon="repeat" onClick={batches.reload}>Try again</Quiet>
            </div>}
            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <select className="field min-w-0 flex-1" aria-label="Assign batch" value=""
                disabled={!available?.length} onChange={(e) => assign(e.target.value)}>
                <option value="" disabled>{batchPrompt}</option>
                {available?.map((b) => (
                  <option value={b._id} key={b._id}>{batchLabel(b)} · {studentCount(b.studentCount)}</option>
                ))}
              </select>
              <button className="btn" type="button" onClick={() => setAddingBatch(true)} disabled={!batches.data}><Icon name="plus" /> Add batch</button>
            </div>
            {batches.data && !!assigned.length && (
              <ul className="mt-3 grid gap-2 sm:grid-cols-2" aria-label="Assigned batches">
                {selected.map(({ id, batch: b }) => (
                  <li key={id} className="flex min-w-0 items-center justify-between gap-2 rounded-xl bg-mist pl-3 pr-1 py-1">
                    {b ? <div className="min-w-0">
                      <p className="font-semibold text-navy wrap-anywhere">{batchLabel(b)}</p>
                      <p className="text-sm text-muted">{studentCount(b.studentCount)}</p>
                    </div> : <p className="text-lamp">Batch unavailable. Remove it to continue.</p>}
                    <button type="button" className="btn-quiet size-11 shrink-0" aria-label={`Remove ${b ? batchLabel(b) : 'unavailable batch'}`}
                      onClick={() => { setAssigned(assigned.filter((other) => other !== id)); setChanged(true); }}>
                      <Icon name="close" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-4 border-t border-line pt-3">
              <label className="flex min-h-11 items-center gap-2 font-semibold">
                <input type="checkbox" name="openLink" checked={openLink} onChange={(e) => setOpenLink(e.target.checked)} className="size-5 accent-navy" />
                Allow public access by link
              </label>
              <p role="status" className={`text-sm ${openLink ? 'text-amber' : 'text-muted'}`}>
                {openLink ? 'Anyone with the link can take this exam, including people outside the selected batches.' :
                  assigned.length ? 'Only students in the selected batches can start this exam with their ID and PIN.' :
                  'This exam will stay private until you assign a batch or allow public access.'}
              </p>
            </div>
          </section>
          {reviewed && setupError && <p className="error mt-3" role="alert">{setupError}</p>}
        </>}

        {step === 1 && <>
          {!exam.started && (
            <div className="mb-3 flex flex-wrap gap-2">
              <button className="btn grow px-2" type="button" onClick={() => setPasting('text')}><Icon name="paste" /> Paste questions</button>
              <button className="btn grow px-2" type="button" onClick={() => setPasting('json')}><Icon name="copy" /> AI import</button>
            </div>
          )}
          {questions.length > 1 && (
            <div className="mb-3 flex items-center gap-2">
              <button type="button" aria-label="Previous question" className="btn size-11 shrink-0 px-1" disabled={!index} onClick={() => go(1, index - 1)}>
                <Icon name="chevron" className="size-5 rotate-180" />
              </button>
              <select className="field truncate px-2 font-semibold" aria-label="Jump to question" value={index}
                onChange={e => go(1, Number(e.target.value))}>
                {questions.map((q, i) => (
                  <option key={q.key} value={i}>
                    {i === index ? `Question ${i + 1} of ${questions.length}` : `${i + 1}. ${q.text.slice(0, 42) || labels[q.type]}${issues[i] ? ' · Incomplete' : ''}`}
                  </option>
                ))}
              </select>
              <button type="button" aria-label="Next question" className="btn size-11 shrink-0 px-1" disabled={index === questions.length - 1} onClick={() => go(1, index + 1)}>
                <Icon name="chevron" />
              </button>
            </div>
          )}
          <QuestionEditor key={current.key} q={current} index={index} count={questions.length} locked={exam.started}
            issue={reviewed ? issues[index] : ''}
            patch={change => update(questions.with(index, { ...current, ...change, emptySlot: false }))}
            replace={row => update(questions.with(index, row))}
            duplicate={() => add({ ...current, _id: undefined, key: crypto.randomUUID() }, true)}
            move={by => {
              update(questions.with(index, questions[index + by]).with(index + by, current));
              go(1, index + by);
            }}
            remove={remove} />
          {index < questions.length - 1 && (
            <button className="btn mt-3 w-full" type="button" onClick={() => go(1, index + 1)}>
              Continue to question {index + 2} <Icon name="chevron" />
            </button>
          )}
          {!exam.started && index === questions.length - 1 && !issues[index] && questions.length < 300 && (
            <button type="button" className="btn mt-3 w-full" onClick={() => add({ ...blank(current.type), marks: current.marks })}>
              <Icon name="plus" /> Add another {current.type === 'mcq' ? 'MCQ' : labels[current.type].toLowerCase()}
            </button>
          )}
          {untouched && !exam.started && (
            <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-navy/20 bg-mist p-4">
              <div className="grow basis-64">
                <h3 className="font-bold">Six-section paper · 90 marks</h3>
                <p className="text-sm">10 MCQs, 5 blanks, 5 true or false, 4 matches, any 10 of 12 short answers and 4 of 6 descriptive answers.</p>
              </div>
              <button type="button" className="btn" onClick={() => {
                update(sampleLayout());
                setLimits({ short: 10, written: 4 });
                go(1, 0);
              }}>Use blank template</button>
            </div>
          )}
        </>}

        {step === 2 && <>
          <section className="card p-4 sm:p-6">
            <div className="flex items-center justify-between gap-2 [&>button]:shrink-0">
              <h2 className="text-xl font-bold">{title.trim() || 'Untitled exam'}</h2>
              <Quiet icon="edit" disabled={busy} onClick={() => go(0)}>Edit setup</Quiet>
            </div>
            <div className="my-3 grid grid-cols-3 divide-x divide-navy/20 rounded-xl bg-mist py-3 text-center">
              {[[duration || '—', 'Minutes'], [questions.length, 'Questions'], [unequal ? '—' : total, 'Marks']].map(([value, label]) => (
                <div key={label}><p className="text-xl font-bold text-navy">{value}</p><p className="text-sm text-muted">{label}</p></div>
              ))}
            </div>
            <p className="flex items-start gap-2"><Icon name="sessions" /> {opens && showTime(opens)} – {closes && showTime(closes)}</p>
            <p className="mt-2 flex items-start gap-2 font-semibold"><Icon name="students" /> {audience}</p>
            {selected.length > 0 && <p className="ml-7 text-muted">{selected.map(s => s.batch ? batchLabel(s.batch) : 'Unavailable').join(', ')}</p>}
            {!assigned.length && !openLink && <p className="mt-2 text-sm text-amber">Assign a batch or enable public access in Setup when you’re ready to share.</p>}
            <p className="mt-3 text-sm text-muted">{shuffle ? 'Shuffled' : 'Fixed order'} · {+penalty ? `−${penalty} per wrong MCQ` : 'No negative marking'}</p>
            {instructions && <p className="mt-3 whitespace-pre-wrap">{instructions}</p>}
          </section>
          {!ready && (
            <div className="mt-4 rounded-xl border border-lamp/20 bg-[#fff0f1] p-3 text-lamp">
              <h3 className="font-bold">Check before saving</h3>
              {setupError && <button type="button" className="block min-h-11 text-left underline" onClick={() => go(0)}>{setupError} Edit setup</button>}
              {!!incomplete && <button type="button" className="block min-h-11 text-left underline" onClick={() => go(1, issues.findIndex(Boolean))}>
                {incomplete} incomplete {incomplete === 1 ? 'question' : 'questions'} · Fix question {issues.findIndex(Boolean) + 1}
              </button>}
              {unequal && <p>Use equal marks for optional questions or choose “Answer all” below.</p>}
            </div>
          )}
          {sections.some(s => s.rows.length > 1) && (
            <section id="answer-limits" className="card mt-4 grid gap-3 p-4 sm:grid-cols-2">
              <h2 className="text-lg font-bold sm:col-span-2">How many should students answer?</h2>
              {sections.map(({ type, rows, limit, unequal }) => rows.length > 1 && (
                <Field key={type} label={labels[type] + 's'} hint={limit && !unequal ? `${limit} × ${rows[0].marks} = ${limit * rows[0].marks} marks` : undefined}>
                  <select name={type + 'Limit'} className="field" disabled={exam.started || busy} value={limit} onChange={e => setLimits({ ...limits, [type]: Number(e.target.value) })}>
                    <option value={0}>Answer all {rows.length}</option>
                    {rows.slice(1).map((q, n) => <option key={q.key} value={n + 1}>Answer any {n + 1} of {rows.length}</option>)}
                  </select>
                  {unequal && <span className="text-lamp">Give these questions the same marks.</span>}
                </Field>
              ))}
            </section>
          )}
          <div className="mt-5 mb-2 flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold">Questions &amp; answers</h2>
            {!exam.started && <Quiet icon="plus" disabled={busy || questions.length >= 300} onClick={() => setAdding(true)}>Add</Quiet>}
          </div>
          <ol className="panel">
            {questions.map((q, i) => (
              <Preview key={q.key} q={q} number={i + 1} issue={issues[i]} edit={busy ? undefined : () => go(1, i)} />
            ))}
          </ol>
          {error && <p id="save-error" tabIndex={-1} role="alert" className="error mt-5">{error}</p>}
        </>}

        <div className="savebar">
          <p className="min-w-0 grow leading-tight" aria-live="polite">
            {step === 0 ? <><strong>{duration || '—'} min</strong><span className="block text-muted">{openLink ? 'Public link' : assigned.length ? `${assigned.length} ${assigned.length === 1 ? 'batch' : 'batches'}` : 'Private'}</span></> :
              <><strong>{count}</strong><span className="block text-muted">{summary}</span></>}
          </p>
          {step === 0 && <button type="button" className="btn btn-main" onClick={() => go(1)}>Continue to questions <Icon name="chevron" /></button>}
          {step === 1 && <>
            {!exam.started && <button type="button" className="btn" aria-label="Add question" disabled={questions.length >= 300} onClick={() => setAdding(true)}>
              <Icon name="plus" /> Add<span className="-ml-1 hidden sm:inline"> question</span>
            </button>}
            <button type="button" className="btn btn-main" onClick={() => go(2)}>Review <Icon name="chevron" /></button>
          </>}
          {step === 2 && (ready ?
            <button type="button" className="btn btn-main" disabled={busy} onClick={save}>
              <Icon name="check" /> {busy ? 'Saving…' : exam._id ? 'Save changes' : 'Create exam'}
            </button> :
            <button type="button" className="btn btn-main" onClick={() => setupError ? go(0) : incomplete ? go(1, issues.findIndex(Boolean)) : document.getElementById('answer-limits')?.scrollIntoView()}>
              {setupError ? 'Fix setup' : incomplete ? `Fix question ${issues.findIndex(Boolean) + 1}` : 'Check marks'}
            </button>)}
        </div>
      </form>
      {adding && (
        <Dialog title={untouched ? 'Choose question type' : 'Add question'} onClose={() => setAdding(false)}>
          <div className="grid grid-cols-2 gap-2">
            {kinds.map(type => (
              <button key={type} type="button" className="btn min-h-16 px-2" onClick={() => add(blank(type))}>
                <Icon name="plus" /> {labels[type]}
              </button>
            ))}
          </div>
        </Dialog>
      )}
      {addingBatch && <BatchDialog onClose={() => setAddingBatch(false)} onSaved={async batch => {
        assign(batch._id);
        await batches.reload();
      }} />}
      {pasting && (
        <ImportQuestions initialMode={pasting} current={questions} onClose={() => setPasting(null)}
          onAdd={(rows, incomingLimits) => {
            const first = rows.findIndex(q => !questions.includes(q));
            update(rows);
            setLimits(prev => ({ ...prev, ...incomingLimits }));
            go(1, Math.max(0, first));
          }}
        />
      )}
    </Page>
  );
}
