'use client';

import { Brand } from '@/lib/brand';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { bn, countdown, dateTime } from '@/lib/bn';
import { LoginForm } from '@/lib/login';
import { Chip, Failed, Icon, Loading, Share } from '@/lib/ui';

type Answer = { question: string; choice: number | null; text: string; marks?: number | null };
type Question = { _id: string; type: 'mcq' | 'written'; text: string; options: string[]; marks: number; correct?: number | null };
type Exam = {
  _id: string; title: string; instructions: string; startsAt: string; endsAt: string; durationMinutes: number;
  questionCount: number; total: number; negativeMarks: number; now: string; access: 'ok' | 'guest' | 'login' | 'denied'; name: string | null;
  attempt: { deadline: string; submittedAt: string | null; score?: number; graded?: boolean; answers: Answer[] } | null;
  questions: Question[] | null;
};

export default function ExamPage() {
  const { id } = useParams<{ id: string }>();
  const [exam, setExam] = useState<Exam | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    setError('');
    api<Exam>(`/portal/exams/${id}`).then(setExam, (e) => setError(e.message));
  }, [id]);
  useEffect(load, [load]);

  if (error) return <Failed error={error} retry={load} />;
  if (!exam) return <Loading />;
  if (exam.attempt?.submittedAt) return <Result exam={exam} reload={load} />;
  if (exam.attempt && exam.questions) return <Paper exam={exam} questions={exam.questions} onDone={setExam} />;
  return <Cover exam={exam} onStart={setExam} reload={load} />;
}

function Title({ exam }: { exam: Exam }) {
  return (
    <header>
      <Link href="/dashboard" className="mb-6 inline-flex"><Brand /></Link>
      <div className="rounded-2xl bg-plum p-5 text-white sm:p-7">
        <h1 className="text-3xl leading-tight font-bold text-balance">{exam.title}</h1>
        <dl className="mt-5 grid grid-cols-3 gap-3 border-t border-white/20 pt-4">
          <div><dt className="text-base text-mist">প্রশ্ন</dt><dd className="text-xl font-semibold">{bn(exam.questionCount)}টি</dd></div>
          <div><dt className="text-base text-mist">পূর্ণমান</dt><dd className="text-xl font-semibold">{bn(exam.total)}</dd></div>
          <div><dt className="text-base text-mist">সময়</dt><dd className="text-xl font-semibold">{bn(exam.durationMinutes)} মিনিট</dd></div>
        </dl>
      </div>
    </header>
  );
}

/** Counts down on the server's clock and opens the exam by itself when the time comes. */
function Waiting({ exam, reload }: { exam: Exam; reload: () => void }) {
  const [start] = useState(() => Date.now() + Date.parse(exam.startsAt) - Date.parse(exam.now));
  const [left, setLeft] = useState(() => start - Date.now());
  useEffect(() => {
    const timer = setInterval(() => setLeft(start - Date.now()), 500);
    return () => clearInterval(timer);
  }, [start]);
  const due = left <= 0;
  useEffect(() => {
    if (!due) return;
    reload();
    const retry = setInterval(reload, 3000);
    return () => clearInterval(retry);
  }, [due, reload]);
  return (
    <div className="rounded-lg bg-mist p-6">
      <p>পরীক্ষা শুরু হতে বাকি</p>
      <p className="text-4xl leading-tight font-bold tabular-nums" role="timer">{countdown(left)}</p>
      <p className="mt-2">শুরু হবে {dateTime(exam.startsAt)}। সময় হলে এই পাতা নিজেই খুলে যাবে।</p>
    </div>
  );
}

function Cover({ exam, onStart, reload }: { exam: Exam; onStart: (e: Exam) => void; reload: () => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [login, setLogin] = useState(false);
  const before = exam.now < exam.startsAt;
  const closed = exam.now >= exam.endsAt;

  async function start(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      onStart(await api<Exam>(`/portal/exams/${exam._id}/start`, 'POST', { name: form.get('name') ?? '', phone: form.get('phone') ?? '' }));
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-6 sm:px-8">
      <Title exam={exam} />
      {exam.instructions && <p className="mt-5 whitespace-pre-wrap">{exam.instructions}</p>}
      <div className="card mt-5 p-5 sm:p-7">
        {before ? (
          <Waiting exam={exam} reload={reload} />
        ) : closed ? (
          <p className="text-xl font-semibold">এই পরীক্ষার সময় শেষ হয়েছে {dateTime(exam.endsAt)}</p>
        ) : exam.access === 'login' || (login && exam.access === 'guest') ? (
          <div className="mx-auto max-w-md">
            <p className="mb-4 font-semibold">এই পরীক্ষা দিতে লগইন করুন</p>
            <LoginForm onDone={reload} />
            {login && <button type="button" className="btn-quiet mt-3 -ml-2.5" onClick={() => setLogin(false)}>আইডি নেই, নাম দিয়ে পরীক্ষা দিন</button>}
          </div>
        ) : exam.access === 'denied' ? (
          <p className="error">এই পরীক্ষা আপনার ব্যাচের জন্য নয়। ভুল মনে হলে শিক্ষককে জানান।</p>
        ) : (
          <form onSubmit={start} className="space-y-5">
            {exam.access === 'guest' ? (
              <>
                {/* Without this a student of the center would sit as a guest, and be counted as missing. */}
                <div className="rounded-lg border border-line p-4">
                  <p>জ্ঞানদীপের স্টুডেন্ট হলে আইডি ও পিন দিয়ে লগইন করুন।</p>
                  <button type="button" className="btn mt-2" onClick={() => setLogin(true)}>লগইন করে পরীক্ষা দিন</button>
                </div>
                <label className="block">আপনার নাম<input name="name" className="field mt-1" autoComplete="name" maxLength={100} required /></label>
                <label className="block">মোবাইল নম্বর<input name="phone" type="tel" className="field mt-1" autoComplete="tel" maxLength={30} required /></label>
              </>
            ) : (
              <p>পরীক্ষার্থী: <strong>{exam.name}</strong></p>
            )}
            <ul className="list-disc space-y-1 rounded-lg bg-mist py-4 pr-4 pl-9 marker:text-gold">
              <li>শুরু করলে সময় গণনা থামানো যাবে না।</li>
              <li className="font-semibold">পরীক্ষা বন্ধ হবে {dateTime(exam.endsAt)}। এরপর আর উত্তর দেওয়া যাবে না।</li>
              <li>পরীক্ষা একবারই দেওয়া যাবে।</li>
              <li>উত্তর নিজে থেকেই সংরক্ষণ হয়। সময় শেষ হলে খাতা নিজেই জমা হবে।</li>
              {exam.negativeMarks > 0 && <li><strong>বহুনির্বাচনী প্রশ্নের প্রতিটি ভুল উত্তরে {bn(exam.negativeMarks)} নম্বর কাটা যাবে।</strong> না জানলে খালি রাখুন।</li>}
            </ul>
            {error && <p role="alert" className="error">{error}</p>}
            <button className="btn btn-leaf w-full text-xl" disabled={busy}>{busy ? 'শুরু হচ্ছে…' : 'পরীক্ষা শুরু করুন'}</button>
          </form>
        )}
      </div>
      <Link className="btn-quiet mt-4" href="/dashboard"><Icon name="arrow" className="size-5 rotate-180" /> প্রথম পাতায় যান</Link>
    </main>
  );
}

function Paper({ exam, questions, onDone }: { exam: Exam; questions: Question[]; onDone: (e: Exam) => void }) {
  const [answers, setAnswers] = useState<Record<string, Answer>>(() =>
    Object.fromEntries(exam.attempt!.answers.map((a) => [a.question, a])),
  );
  const [saved, setSaved] = useState<'saved' | 'saving' | 'failed'>('saved');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Phone clocks are often wrong, so time is measured against the server's clock.
  const [deadline] = useState(() => Date.now() + Date.parse(exam.attempt!.deadline) - Date.parse(exam.now));
  const [left, setLeft] = useState(() => deadline - Date.now());
  // Questions to look at again. Only a note for the student, so it stays on this phone.
  const flagKey = `flags:${exam._id}:${exam.attempt!.deadline}`;
  const [flags, setFlags] = useState<string[]>(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(flagKey) ?? '[]');
      return Array.isArray(stored) ? questions.map((q) => q._id).filter((id) => stored.includes(id)) : [];
    } catch { return []; }
  });
  const [listing, setListing] = useState(false);
  const [checking, setChecking] = useState(false);
  const dirty = useRef(false);
  const saving = useRef(false);
  const submitting = useRef(false);
  const latest = useRef(answers);
  latest.current = answers;

  const body = () => ({ answers: Object.values(latest.current).map(({ question, choice, text }) => ({ question, choice, text })) });

  const submit = useCallback(async () => {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError('');
    try {
      onDone(await api<Exam>(`/portal/exams/${exam._id}/submit`, 'POST', body()));
    } catch (err) {
      submitting.current = false;
      setError((err as Error).message);
      setBusy(false);
    }
  }, [exam._id, onDone]);

  useEffect(() => {
    const timer = setInterval(() => setLeft(deadline - Date.now()), 500);
    return () => clearInterval(timer);
  }, [deadline]);

  const timeUp = left <= 0;
  useEffect(() => {
    if (!timeUp) return;
    submit();
    const retry = setInterval(submit, 5000);
    return () => clearInterval(retry);
  }, [timeUp, submit]);

  // Saves every few seconds while there are changes, and keeps trying through a dropped connection.
  useEffect(() => {
    if (timeUp || busy) return;
    const timer = setInterval(async () => {
      if (!dirty.current || saving.current || submitting.current) return;
      saving.current = true;
      dirty.current = false;
      try {
        await api(`/portal/exams/${exam._id}/answers`, 'PUT', body());
        if (!dirty.current) setSaved('saved');
      } catch {
        dirty.current = true;
        setSaved('failed');
      } finally {
        saving.current = false;
      }
    }, 2500);
    return () => clearInterval(timer);
  }, [exam._id, timeUp, busy]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => (dirty.current || saving.current || submitting.current) && e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  function change(question: string, patch: Partial<Answer>) {
    dirty.current = true;
    setSaved('saving');
    setAnswers((all) => ({ ...all, [question]: { ...(all[question] ?? { question, choice: null, text: '' }), ...patch } }));
  }

  function toggleFlag(question: string) {
    const next = flags.includes(question) ? flags.filter((f) => f !== question) : [...flags, question];
    setFlags(next);
    try { localStorage.setItem(flagKey, JSON.stringify(next)); } catch { /* Private browsing can block storage. */ }
  }

  function goTo(question: string) {
    setListing(false);
    setChecking(false);
    // After the submit box has gone: nothing behind an open dialog can take focus.
    setTimeout(() => {
      const target = document.getElementById(question);
      target?.scrollIntoView({ block: 'start' });
      target?.focus({ preventScroll: true });
    });
  }

  const isAnswered = (q: Question) => (q.type === 'mcq' ? answers[q._id]?.choice != null : !!answers[q._id]?.text.trim());
  const answered = questions.filter(isAnswered).length;
  const blank = questions.filter((q) => !isAnswered(q));
  const seconds = Math.max(0, Math.ceil(left / 1000));
  const warning = timeUp ? 'সময় শেষ, খাতা জমা হচ্ছে' : seconds <= 60 ? '১ মিনিটের কম সময় বাকি' : seconds <= 300 && exam.durationMinutes > 5 ? '৫ মিনিটের কম সময় বাকি' : '';
  const share = Math.min(1, Math.max(0, left / (exam.durationMinutes * 60_000)));

  return (
    <main className="mx-auto max-w-3xl px-4 pb-16 sm:px-8">
      <div className="sticky top-0 z-10 -mx-4 rounded-b-2xl border border-line bg-white px-4 pt-3 pb-4 shadow-card">
        <div className="flex items-center justify-between gap-2">
          <p className={`text-2xl font-bold tabular-nums ${seconds <= 60 ? 'text-lamp' : warning ? 'text-amber' : ''}`} role="timer">
            <span className="sr-only">বাকি সময় </span>
            {bn(Math.floor(seconds / 60))}:{bn(String(seconds % 60).padStart(2, '0'))}
          </p>
          <p role="status" className={`grow text-base ${saved === 'failed' ? 'font-semibold text-lamp' : ''}`}>
            {saved === 'failed' ? 'সংরক্ষণ হয়নি, আবার চেষ্টা চলছে' : saved === 'saving' ? 'সংরক্ষণ হচ্ছে…' : answered ? 'উত্তর সংরক্ষিত' : 'বাকি সময়'}
          </p>
          <button type="button" className="btn px-3 text-base" aria-expanded={listing} aria-controls="question-list" onClick={() => setListing(!listing)}>
            <Icon name={listing ? 'close' : 'list'} /> <span><span className="sr-only">প্রশ্ন তালিকা, উত্তর দিয়েছেন </span>{bn(answered)}/{bn(questions.length)}</span>
          </button>
        </div>
        <p role="alert" className={warning ? `text-base font-semibold ${seconds <= 60 ? 'text-lamp' : 'text-amber'}` : 'sr-only'}>{warning}</p>
        <div className="wick mt-3" aria-hidden><div style={{ width: `${share * 100}%` }} /></div>
        <div id="question-list" hidden={!listing} className="max-h-[52dvh] overflow-y-auto px-2 pt-4">
          <Numbers questions={questions} shown={questions} isAnswered={isAnswered} flags={flags} goTo={goTo} />
          <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-base">
            <span className="flex items-center gap-2"><span className="size-4 rounded bg-leaf" /> উত্তর দিয়েছেন</span>
            <span className="flex items-center gap-2"><span className="size-4 rounded border border-[#8fa39c]" /> বাকি</span>
            <span className="flex items-center gap-1 text-amber"><Icon name="flag" className="size-4" /> আবার দেখবেন</span>
          </p>
          <button type="button" className="btn btn-main mt-3 w-full" disabled={busy} onClick={() => { setListing(false); setChecking(true); }}>খাতা জমা দিন</button>
        </div>
        {error && <p role="alert" className="error mt-3">{error}</p>}
      </div>

      <h1 className="mt-7 text-2xl leading-tight font-bold">{exam.title}</h1>
      {exam.instructions && <p className="mt-2 whitespace-pre-wrap">{exam.instructions}</p>}

      <ol className="my-5 space-y-5">
        {questions.map((q, i) => (
          <li key={q._id} id={q._id} tabIndex={-1} className="question outline-offset-4">
            <fieldset disabled={timeUp || busy}>
              <legend className="flex w-full gap-3 text-xl leading-snug font-semibold">
                <span className="shrink-0">{bn(i + 1)}.</span>
                <span className="grow whitespace-pre-wrap">{q.text}</span>
                <span className="text-base font-normal whitespace-nowrap">নম্বর {bn(q.marks)}</span>
              </legend>
              {q.type === 'mcq' ? (
                <div className="mt-4 space-y-2">
                  {q.options.map((option, n) => (
                    <label key={n} className="flex items-center gap-3 rounded-xl border border-line px-4 py-3 hover:border-navy has-checked:border-leaf has-checked:bg-mist">
                      <input
                        type="radio" name={q._id} className="size-5 shrink-0 accent-leaf"
                        checked={answers[q._id]?.choice === n} onChange={() => change(q._id, { choice: n })}
                      />
                      <span className="whitespace-pre-wrap">{option}</span>
                    </label>
                  ))}
                </div>
              ) : (
                <textarea
                  className="field mt-4 min-h-40" placeholder="এখানে উত্তর লিখুন…" aria-label={`প্রশ্ন ${bn(i + 1)} এর উত্তর`} maxLength={20000} spellCheck={false}
                  value={answers[q._id]?.text ?? ''} onChange={(e) => change(q._id, { text: e.target.value })}
                />
              )}
              <div className="mt-2 -ml-2.5 flex flex-wrap items-center gap-x-2">
                <button type="button" aria-pressed={flags.includes(q._id)} className="btn-quiet aria-pressed:bg-[#fbefd9] aria-pressed:text-[#6f470d]" onClick={() => toggleFlag(q._id)}>
                  <Icon name="flag" /> {flags.includes(q._id) ? 'আবার দেখবেন' : 'পরে আবার দেখব'}
                </button>
                {q.type === 'mcq' && answers[q._id]?.choice != null && (
                  <button type="button" className="btn-quiet" onClick={() => change(q._id, { choice: null })}><Icon name="close" /> উত্তর মুছুন</button>
                )}
                {q.type === 'written' && !!answers[q._id]?.text.trim() && <span className="px-2.5 text-base">{bn(answers[q._id].text.trim().split(/\s+/).length)} শব্দ</span>}
              </div>
            </fieldset>
          </li>
        ))}
      </ol>

      <button className="btn btn-leaf w-full text-xl" disabled={busy} onClick={() => setChecking(true)}>{busy ? 'জমা হচ্ছে…' : 'খাতা জমা দিন'}</button>

      {checking && !busy && (
        <SubmitBox onClose={() => setChecking(false)} onSubmit={() => { setChecking(false); submit(); }}>
          {!blank.length && !flags.length && <p>সব প্রশ্নের উত্তর দিয়েছেন।</p>}
          {!!blank.length && (
            <>
              <p className="mb-2 font-semibold">{bn(blank.length)}টি প্রশ্নের উত্তর দেননি</p>
              <Numbers questions={questions} shown={blank} isAnswered={isAnswered} flags={flags} goTo={goTo} />
            </>
          )}
          {!!flags.length && (
            <>
              <p className="mt-4 mb-2 font-semibold">{bn(flags.length)}টি প্রশ্ন আবার দেখবেন বলে রেখেছেন</p>
              <Numbers questions={questions} shown={questions.filter((q) => flags.includes(q._id))} isAnswered={isAnswered} flags={flags} goTo={goTo} />
            </>
          )}
          <p className="mt-4">জমা দিলে আর বদলানো যাবে না।</p>
        </SubmitBox>
      )}
    </main>
  );
}

/** Numbered buttons that jump to a question. */
function Numbers({ questions, shown, isAnswered, flags, goTo }: {
  questions: Question[]; shown: Question[]; isAnswered: (q: Question) => boolean; flags: string[]; goTo: (id: string) => void;
}) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-2">
      {shown.map((q) => {
        const number = questions.indexOf(q) + 1;
        const flagged = flags.includes(q._id);
        return (
          <li key={q._id}>
            <button
              type="button" onClick={() => goTo(q._id)}
              aria-label={`প্রশ্ন ${bn(number)}, ${isAnswered(q) ? 'উত্তর দিয়েছেন' : 'বাকি'}${flagged ? ', আবার দেখবেন' : ''}`}
              className={`relative flex min-h-11 w-full items-center justify-center rounded-md border font-semibold ${isAnswered(q) ? 'border-leaf bg-leaf text-white' : 'border-[#8fa39c] bg-white'}`}
            >
              {bn(number)}
              {flagged && <span className="absolute -top-1.5 -right-1.5 rounded-full border border-amber bg-[#fbefd9] p-0.5 text-amber"><Icon name="flag" className="size-3" /></span>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function SubmitBox({ onClose, onSubmit, children }: { onClose: () => void; onSubmit: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="submit-title" className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-3xl p-6 text-ink shadow-float backdrop:bg-ink/50 backdrop:backdrop-blur-xs">
      <h2 id="submit-title" className="mb-3 text-2xl font-bold">খাতা জমা দেবেন?</h2>
      {children}
      <div className="mt-6 flex flex-wrap gap-2">
        <button type="button" className="btn grow" onClick={onClose}>ফিরে যান</button>
        <button type="button" className="btn btn-leaf grow" onClick={onSubmit}>জমা দিন</button>
      </div>
    </dialog>
  );
}

function Result({ exam, reload }: { exam: Exam; reload: () => void }) {
  useEffect(() => {
    window.scrollTo(0, 0);
    if (exam.questions) return;
    const timer = setTimeout(reload, Math.min(Date.parse(exam.endsAt) - Date.parse(exam.now) + 250, 2_147_483_647));
    return () => clearTimeout(timer);
  }, [exam, reload]);
  const [wrongOnly, setWrongOnly] = useState(false);
  const attempt = exam.attempt!;
  const rows = exam.questions?.map((q, i) => {
    const a = attempt.answers.find((x) => x.question === q._id);
    const blank = q.type === 'mcq' ? a?.choice == null : !a?.text.trim();
    return { q, a, number: i + 1, blank, wrong: q.type === 'mcq' && !blank && a?.choice !== q.correct };
  });
  const mcq = rows?.filter((r) => r.q.type === 'mcq') ?? [];
  const missed = rows?.filter((r) => r.wrong || r.blank) ?? [];

  return (
    <main className="mx-auto max-w-3xl px-4 py-6 sm:px-8">
      <Title exam={exam} />
      <section className="card my-5 p-6">
        <p className="flex items-center gap-2 font-semibold text-leaf"><Icon name="check" /> {exam.name}, আপনার খাতা জমা হয়েছে।</p>
        {attempt.graded ? (
          <>
            <p className="mt-1 text-4xl font-bold">{bn(attempt.score!)} / {bn(exam.total)}</p>
            <div className="mt-2"><Share part={attempt.score!} whole={exam.total} /></div>
          </>
        ) : (
          <p className="mt-1 text-xl font-semibold">লিখিত উত্তর দেখা হলে এখানে নম্বর দেখতে পাবেন।</p>
        )}
        {!!mcq.length && (
          <p className="mt-4 flex flex-wrap gap-2">
            <Chip tone="leaf">সঠিক {bn(mcq.filter((r) => !r.wrong && !r.blank).length)}</Chip>
            <Chip tone="lamp">ভুল {bn(mcq.filter((r) => r.wrong).length)}</Chip>
            <Chip>উত্তর দেননি {bn(mcq.filter((r) => r.blank).length)}</Chip>
          </p>
        )}
        {!exam.questions && <p className="mt-3">সঠিক উত্তর দেখা যাবে {dateTime(exam.endsAt)} এর পর।</p>}
      </section>
      {rows && (
        <>
          {!!missed.length && missed.length < rows.length && (
            <div role="group" aria-label="কোন প্রশ্ন দেখবেন" className="flex flex-wrap gap-2">
              <button type="button" aria-pressed={!wrongOnly} className={`btn ${wrongOnly ? '' : 'btn-on'}`} onClick={() => setWrongOnly(false)}>সব প্রশ্ন {bn(rows.length)}</button>
              <button type="button" aria-pressed={wrongOnly} className={`btn ${wrongOnly ? 'btn-on' : ''}`} onClick={() => setWrongOnly(true)}>ভুল ও বাদ পড়া {bn(missed.length)}</button>
            </div>
          )}
          <ol className="mt-5 space-y-5">
            {(wrongOnly ? missed : rows).map(({ q, a, number, blank }) => (
              <li key={q._id} className="question">
                <p className="flex gap-3 font-semibold">
                  <span className="shrink-0">{bn(number)}.</span>
                  <span className="grow whitespace-pre-wrap">{q.text}</span>
                  <span className="font-normal whitespace-nowrap">{a?.marks == null ? 'দেখা হয়নি' : `${bn(a.marks)} / ${bn(q.marks)}`}</span>
                </p>
                {q.type === 'mcq' ? (
                  <ul className="mt-3 space-y-2">
                    {q.options.map((option, n) => {
                      const right = n === q.correct;
                      const picked = n === a?.choice;
                      return (
                        <li key={n} className={`flex flex-wrap items-center gap-3 rounded-xl border px-4 py-2 ${right ? 'border-leaf bg-mist' : picked ? 'border-lamp bg-[#fbeaec]' : 'border-line'}`}>
                          <span className="min-w-0 grow whitespace-pre-wrap">{option}</span>
                          {right && <span className="flex items-center gap-1 text-base font-semibold text-leaf"><Icon name="check" /> {picked ? 'আপনার উত্তর সঠিক' : 'সঠিক উত্তর'}</span>}
                          {picked && !right && <span className="flex items-center gap-1 text-base font-semibold text-lamp"><Icon name="close" /> আপনার উত্তর</span>}
                        </li>
                      );
                    })}
                  </ul>
                ) : !blank && <p className="mt-2 rounded-md bg-mist p-4 whitespace-pre-wrap">{a!.text}</p>}
                {blank && <p className="mt-2 text-base">উত্তর দেননি</p>}
              </li>
            ))}
          </ol>
        </>
      )}
      <Link className="btn mt-4" href="/dashboard">প্রথম পাতায় যান</Link>
    </main>
  );
}
