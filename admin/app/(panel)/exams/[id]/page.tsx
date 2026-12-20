'use client';

import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { toLocalInput } from '@/lib/dates';
import { Icon } from '@/lib/icons';
import { ask, Dialog, toast, useUnsaved } from '@/lib/overlays';
import { blank, isEmpty, kinds, labels, QuestionFields, sampleLayout, type Row } from '@/lib/question-fields';
import { parseQuestions } from '@/lib/paste';
import { batchLabel } from '@/lib/batch';
import { BatchDialog } from '@/lib/batch-form';
import type { Batch, Exam, Question } from '@/lib/types';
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
  const [pasting, setPasting] = useState(false);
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
  const untouched = questions.length === 1 && isEmpty(questions[0]) && questions[0].type === 'mcq' && questions[0].correct == null;

  function assign(id: string) {
    setAssigned((ids) => ids.includes(id) ? ids : [...ids, id]);
    setChanged(true);
  }

  const update = (change: (all: Row[]) => Row[]) => {
    setQuestions(change);
    setChanged(true);
  };
  const patch = (key: string, change: Partial<Row>) => update((all) => all.map((q) => (q.key === key ? { ...q, ...change } : q)));
  const move = (at: number, by: 1 | -1) => update((all) => {
    const next = [...all];
    [next[at], next[at + by]] = [next[at + by], next[at]];
    return next;
  });

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !batches.data || invalidBatch || unequal) return;
    const form = new FormData(e.currentTarget);
    const body = {
      title: form.get('title'),
      instructions: form.get('instructions'),
      batches: assigned,
      openLink,
      startsAt: new Date(opens).toISOString(),
      endsAt: new Date(closes).toISOString(),
      durationMinutes: Number(form.get('durationMinutes')),
      negativeMarks: Number(form.get('negativeMarks')),
      shuffle: form.has('shuffle'),
      shortLimit: sections[0].limit,
      writtenLimit: sections[1].limit,
      questions: questions.map(({ key, ...q }) => q),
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
      setBusy(false);
    }
  }

  return (
    <Page title={exam._id ? 'Edit exam' : 'Create exam'}>
      <form onSubmit={save} onChange={() => setChanged(true)} className="max-w-4xl">
        {exam.started && (
          <p className="mb-5 rounded-md bg-[#fbefd9] px-4 py-3">
            Students have started this exam. You can still fix wording, correct answers and negative marks, and everyone is re-marked when you save.
          </p>
        )}
        <div className="card space-y-4 p-4 sm:p-6">
          <h2 className="flex items-center gap-2 text-xl font-bold"><Icon name="exams" /> Exam details</h2>
          <Field label="Title"><input name="title" className="field" placeholder="e.g. English grammar · Weekly test" defaultValue={exam.title} maxLength={200} required /></Field>
          <Field label="Instructions (optional)"><textarea name="instructions" className="field" rows={2} defaultValue={exam.instructions} maxLength={5000} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Opens"><input name="startsAt" type="datetime-local" className="field" value={opens} onChange={(e) => setOpens(e.target.value)} required /></Field>
            <Field label="Closes" hint="Correct answers appear to students after this"><input name="endsAt" type="datetime-local" className="field" value={closes} onChange={(e) => setCloses(e.target.value)} required /></Field>
            <Field label="Time limit, minutes"><input name="durationMinutes" type="number" min={1} max={600} className="field" defaultValue={exam.durationMinutes} required /></Field>
            <Field label="Marks cut for a wrong answer" hint="0 for no negative marking. Multiple choice only">
              <input name="negativeMarks" type="number" min={0} max={100} step={0.01} className="field" defaultValue={exam.negativeMarks ?? 0} required />
            </Field>
          </div>
          {opens && closes && opens >= closes && <p className="error" role="alert">Choose a closing time after the opening time.</p>}
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" name="shuffle" defaultChecked={exam.shuffle} disabled={exam.started} className="size-5 accent-navy" />
            Show the questions in a different order to each student
          </label>
          {/* A disabled box is left out of the form, so its value is sent this way. */}
          {exam.started && exam.shuffle && <input type="hidden" name="shuffle" value="on" />}
        </div>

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

        <div className="mt-8 mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-bold">Questions</h2>
          {!exam.started && <button type="button" className="btn px-2.5 sm:order-last sm:px-4" onClick={() => setPasting(true)}><Icon name="paste" /> Paste questions</button>}
          {questions.length > 1 && (
            <select aria-label="Jump to question" className="field sm:max-w-56" value="" onChange={(e) => {
              const target = document.getElementById(e.target.value);
              target?.scrollIntoView({ block: 'start' });
              target?.querySelector('textarea')?.focus({ preventScroll: true });
            }}>
              <option disabled value="">Jump to question</option>
              {questions.map((q, i) => <option key={q.key} value={q.key}>{i + 1}. {q.text.slice(0, 45) || 'Untitled'}</option>)}
            </select>
          )}
        </div>
        {untouched && !exam.started && (
          <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-navy/20 bg-mist p-4">
            <div className="grow basis-64">
              <h3 className="font-bold">Six-section paper · 90 marks</h3>
              <p className="text-sm">10 MCQs, 5 blanks, 5 true or false, 4 matches, any 10 of 12 short answers and 4 of 6 descriptive answers.</p>
            </div>
            <button type="button" className="btn" onClick={() => {
              update(sampleLayout);
              setLimits({ short: 10, written: 4 });
            }}>Use blank template</button>
          </div>
        )}
        {sections.some((s) => s.rows.length > 1) && (
          <div className="card mb-4 grid gap-3 p-4 sm:grid-cols-2">
            {sections.map(({ type, rows, limit, unequal }) => rows.length > 1 && (
              <Field key={type} label={labels[type] + 's'} hint={limit && !unequal ? `${limit} × ${rows[0].marks} = ${limit * rows[0].marks} marks` : undefined}>
                <select className="field" disabled={exam.started} value={limit} onChange={(e) => setLimits({ ...limits, [type]: Number(e.target.value) })}>
                  <option value={0}>Answer all {rows.length}</option>
                  {rows.slice(1).map((q, n) => <option key={q.key} value={n + 1}>Answer any {n + 1} of {rows.length}</option>)}
                </select>
                {unequal && <span role="alert" className="text-lamp">Give all questions in this section the same marks.</span>}
              </Field>
            ))}
          </div>
        )}
        <ol className="space-y-4">
          {questions.map((q, i) => (
            <li key={q.key} id={q.key} className="card p-4 sm:p-6">
              <fieldset>
                <legend className={`float-left mb-3 font-bold ${!exam.started ? 'max-w-[calc(100%-5rem)]' : ''}`}>Question {i + 1} · {labels[q.type]}</legend>
                {!exam.started && (
                  <div className="float-right -mt-2.5 -mr-2.5 flex">
                    <button type="button" className="btn-quiet px-3" aria-label={`Move question ${i + 1} up`} disabled={!i} onClick={() => move(i, -1)}><Icon name="up" /></button>
                    <button type="button" className="btn-quiet px-3" aria-label={`Move question ${i + 1} down`} disabled={i === questions.length - 1} onClick={() => move(i, 1)}><Icon name="down" /></button>
                  </div>
                )}
                {!exam.started && (
                  <select aria-label={`Question ${i + 1} type`} className="field clear-both mb-3 sm:max-w-64" value={q.type}
                    onChange={(e) => {
                      const next = blank(e.target.value as Question['type']);
                      const change = () => update((all) => all.with(i, { ...next, text: q.text || next.text, key: q.key, _id: q._id }));
                      if (q.correct != null || q.accepted?.some(Boolean) || q.prompts?.some(Boolean) || q.markSplit ||
                          (q.type !== 'truefalse' && q.options.some(Boolean))) {
                        ask({ title: 'Change question type?', body: 'The question text will stay. Choices, answer keys and marks will reset.', action: 'Change type', run: change });
                      } else change();
                    }}>
                    {kinds.map((type) => <option key={type} value={type}>{labels[type]}</option>)}
                  </select>
                )}
                <textarea
                  className="field clear-both" rows={2} placeholder={q.type === 'blank' ? 'Use ___ for the missing word' : 'Type the question here'} aria-label={`Question ${i + 1} text`} required maxLength={5000}
                  value={q.text} onChange={(e) => patch(q.key, { text: e.target.value })}
                />
                <QuestionFields q={q} locked={exam.started} patch={(fields) => patch(q.key, fields)} />
                {q.type === 'mcq' && (
                  <div className="mt-3 space-y-2">
                    <p className={q.correct === null ? 'font-semibold text-amber' : ''}>{q.correct === null ? 'Select the correct option' : 'The selected option is correct'}</p>
                    {q.options.map((option, n) => (
                      <div key={n} className="-mx-2 flex items-center gap-1 sm:mx-0 sm:gap-2">
                        <label className="flex size-11 shrink-0 items-center justify-center">
                          <input
                            type="radio" name={`correct-${q.key}`} className="size-5 accent-leaf" aria-label={`Option ${n + 1} is correct`}
                            checked={q.correct === n} onChange={() => patch(q.key, { correct: n })} required
                          />
                        </label>
                        <input
                          className={`field ${q.correct === n ? 'border-leaf bg-mist' : ''}`} placeholder={`Option ${n + 1}`} aria-label={`Option ${n + 1}`} required maxLength={1000} value={option}
                          onChange={(e) => patch(q.key, { options: q.options.map((o, x) => (x === n ? e.target.value : o)) })}
                        />
                        {!exam.started && q.options.length > 2 && (
                          <button
                            type="button" className="btn-quiet px-3" aria-label={`Remove option ${n + 1}`}
                            onClick={() => patch(q.key, {
                              options: q.options.filter((_, x) => x !== n),
                              correct: q.correct === null || q.correct === n ? null : q.correct > n ? q.correct - 1 : q.correct,
                            })}
                          >
                            <Icon name="close" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <label className="mr-2 flex items-center gap-2">
                    Marks
                    <input
                      type="number" min={0.25} max={1000} step={0.25} className="field w-24" required disabled={exam.started}
                      value={Number.isNaN(q.marks) ? '' : q.marks} onChange={(e) => patch(q.key, { marks: e.target.valueAsNumber })}
                    />
                  </label>
                  {!exam.started && (
                    <>
                      {q.type === 'mcq' && q.options.length < 8 && (
                        <Quiet icon="plus" onClick={() => patch(q.key, { options: [...q.options, ''] })}>Add option</Quiet>
                      )}
                      <Quiet icon="copy" onClick={() => update((all) => all.toSpliced(i + 1, 0, { ...q, _id: undefined, key: crypto.randomUUID() }))}>Duplicate</Quiet>
                      {questions.length > 1 && (
                        <button type="button" className="btn-quiet text-lamp" onClick={() => {
                          const remove = () => update((all) => all.filter((x) => x.key !== q.key));
                          if (isEmpty(q)) remove();
                          else ask({ title: `Remove question ${i + 1}?`, body: q.text, action: 'Remove', danger: true, run: remove });
                        }}>
                          <Icon name="trash" /> Remove
                        </button>
                      )}
                    </>
                  )}
                </div>
              </fieldset>
            </li>
          ))}
        </ol>
        {!exam.started && (
          <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {kinds.map((type) => (
              <button key={type} type="button" className="btn px-1 sm:px-3" onClick={() => {
                const row = blank(type);
                update((all) => untouched && type !== 'mcq' ? [row] : [...all, row]);
                requestAnimationFrame(() => document.getElementById(row.key)?.scrollIntoView({ block: 'start' }));
              }}><Icon name="plus" /> {labels[type]}</button>
            ))}
          </div>
        )}
        {error && <p role="alert" className="error mt-5">{error}</p>}
        <div className="savebar">
          <p className="grow font-medium" aria-live="polite">{questions.length} {questions.length === 1 ? 'question' : 'questions'}, {unequal ? 'Check section marks' : `${Number(total.toFixed(2))} ${total === 1 ? 'mark' : 'marks'}`}</p>
          <button className="btn btn-main" disabled={busy || !batches.data || invalidBatch || unequal || !!(opens && closes && opens >= closes)}>{busy ? 'Saving…' : exam._id ? 'Save changes' : 'Create exam'}</button>
        </div>
      </form>
      {addingBatch && <BatchDialog onClose={() => setAddingBatch(false)} onSaved={async (batch) => {
        assign(batch._id);
        await batches.reload();
      }} />}
      {pasting && (
        <PasteQuestions
          onClose={() => setPasting(false)}
          onAdd={(added) => update((all) => [...all.filter((q) => !isEmpty(q)), ...added.map((q) => ({ ...q, key: crypto.randomUUID() }))])}
        />
      )}
    </Page>
  );
}

const EXAMPLE = `1. He ___ to school every day.
a) go
b) goes
Answer: b

২. সঠিক বানান কোনটি?
ক) দীপ  খ) দিপ
উত্তর: ক

3. Write five sentences about your school.`;

function PasteQuestions({ onAdd, onClose }: { onAdd: (questions: Question[]) => void; onClose: () => void }) {
  const [text, setText] = useState('');
  const found = parseQuestions(text);
  const noAnswer = found.filter((q) => q.type === 'mcq' && q.correct === null).length;
  return (
    <Dialog title="Paste questions" wide onClose={onClose}>
      <Field label="Copy them from Word or anywhere, and paste here">
        <textarea className="field" rows={10} spellCheck={false} placeholder={EXAMPLE} value={text} onChange={(e) => setText(e.target.value)} />
      </Field>
      <p className="mt-2 text-sm">Number each question. Start options with a) b) c) or ক) খ) গ). Add “Answer: b” or “উত্তর: খ” if you have it. Questions without choices start as descriptive answers. You can change their type in the editor.</p>
      <p role="status" className="mt-3 font-semibold">
        {!!found.length && `Found ${found.filter((q) => q.type === 'mcq').length} multiple choice and ${found.filter((q) => q.type === 'written').length} written.`}
        {!!noAnswer && <span className="text-amber"> {noAnswer} still need the correct option chosen.</span>}
      </p>
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button
          type="button" className="btn btn-main" disabled={!found.length}
          onClick={() => {
            onAdd(found);
            toast(`${found.length} questions added. Check them before saving`);
            onClose();
          }}
        >
          Add {found.length || ''} questions
        </button>
      </div>
    </Dialog>
  );
}
