'use client';

import { Brand } from '@/lib/brand';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { bn, clock, date, dateTime } from '@/lib/bn';
import { Chip, Failed, Icon, Loading, Share } from '@/lib/ui';

type ExamRow = {
  _id: string; title: string; startsAt: string; endsAt: string; durationMinutes: number; total: number;
  attempt: { submittedAt: string | null; score: number; graded: boolean } | null;
};
type Me = {
  name: string;
  code: number;
  now: string;
  classes: { _id: string; date: string; time: string; topic: string }[];
  exams: ExamRow[];
  attendance: { _id: string; date: string; topic: string; status: 'present' | 'late' | 'absent' }[];
};

const STATUS = { present: 'উপস্থিত', late: 'দেরিতে', absent: 'অনুপস্থিত' };
const TONE = { present: 'leaf', late: 'amber', absent: 'lamp' } as const;

export default function Dashboard() {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState('');
  const [all, setAll] = useState(false);

  const load = useCallback(() => {
    setError('');
    api<Me>('/portal/me').then(setMe, (e: ApiError) => (e.status === 401 ? router.replace('/') : setError(e.message)));
  }, [router]);
  useEffect(load, [load]);

  // Recheck at the next opening or closing, using the server clock.
  useEffect(() => {
    if (!me) return;
    const next = me.exams.flatMap((e) => [e.startsAt, e.endsAt]).filter((t) => t > me.now).sort()[0];
    const timer = next && setTimeout(load, Math.min(Date.parse(next) - Date.parse(me.now) + 200, 2_147_483_647));
    const resume = () => { if (!document.hidden) load(); };
    document.addEventListener('visibilitychange', resume);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [me, load]);

  if (error) return <Failed error={error} retry={load} />;
  if (!me) return <Loading />;

  const isOpen = (e: ExamRow) => me.now >= e.startsAt && me.now < e.endsAt;
  const open = me.exams.filter((e) => isOpen(e) && !e.attempt?.submittedAt);
  const coming = me.exams.filter((e) => me.now < e.startsAt).reverse();
  const past = me.exams.filter((e) => e.attempt?.submittedAt || me.now >= e.endsAt);
  const count = (status: keyof typeof STATUS) => me.attendance.filter((a) => a.status === status).length;

  return (
    <>
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-3 sm:px-8 sm:py-4">
          <Brand />
          <button className="btn shrink-0 whitespace-nowrap max-sm:px-2.5 max-sm:text-base" onClick={() => api('/portal/logout', 'POST').then(() => router.replace('/'), (e) => setError(e.message))}>
            <Icon name="logout" /> লগআউট
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 pt-5 pb-16 sm:px-8 sm:pt-7">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 sm:mb-7 sm:gap-4">
          <div>
            <h1 className="text-3xl leading-tight font-bold">{me.name}</h1>
            <p className="text-muted">স্টুডেন্ট আইডি {bn(me.code)}</p>
          </div>
          <nav aria-label="দ্রুত দেখুন" className="flex flex-wrap gap-2 max-sm:w-full max-sm:[&>a]:grow">
            <a className="btn" href="#results"><Icon name="chart" /> ফলাফল</a>
            <a className="btn" href="#attendance"><Icon name="calendar" /> হাজিরা</a>
          </nav>
        </div>
        <div className="grid items-start gap-7 lg:grid-cols-[1.4fr_1fr]">
          <div className="min-w-0 space-y-7">
            {open.map((e) => (
              <section key={e._id} className="rounded-3xl bg-plum p-4 text-white sm:p-8">
                <p className="flex items-center gap-2 font-medium text-[#c9f8df]"><span className="size-2.5 rounded-full bg-[#78e9b2]" />{e.attempt ? 'আপনার পরীক্ষা চলছে' : 'এখন পরীক্ষা দেওয়া যাবে'}</p>
                <h2 className="mt-3 text-2xl leading-snug font-bold text-balance sm:text-3xl">{e.title}</h2>
                <p className="mt-1">সময় {bn(e.durationMinutes)} মিনিট · পূর্ণমান {bn(e.total)}</p>
                <p>শেষ হবে {dateTime(e.endsAt)}</p>
                <Link className="btn mt-5 max-sm:w-full" href={`/exam/${e._id}`}>{e.attempt ? 'পরীক্ষায় ফিরুন' : 'পরীক্ষা দিন'} <Icon name="arrow" /></Link>
              </section>
            ))}
            {(!!coming.length || !open.length) && (
              <section>
                <h2 className="section-title"><Icon name="paper" /> সামনের পরীক্ষা</h2>
                {coming.length ? (
                  <ul className="panel">
                    {coming.map((e) => (
                      <li key={e._id}>
                        <Link className="flex items-center justify-between gap-3 p-5 hover:bg-mist focus-visible:-outline-offset-4" href={`/exam/${e._id}`}>
                          <div>
                            <p className="text-xl leading-snug font-semibold">{e.title}</p>
                            <p className="text-base text-muted">{dateTime(e.startsAt)} · {bn(e.durationMinutes)} মিনিট</p>
                          </div>
                          <Icon name="arrow" className="size-5 text-navy" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : <p className="card p-5 text-muted">এখন কোনো পরীক্ষা নির্ধারিত নেই।</p>}
              </section>
            )}
            <section id="results">
              <h2 className="section-title"><Icon name="chart" /> ফলাফল</h2>
              {!past.length ? <p className="card p-5 text-muted">পরীক্ষা দিলে তার ফলাফল এখানে দেখা যাবে।</p> : (
                <ul className="panel">
                  {past.map((e) => {
                    const done = e.attempt?.submittedAt;
                    return (
                      <li key={e._id} className="flex flex-wrap items-center gap-x-4 gap-y-3 p-5">
                        <div className="min-w-0 grow basis-48">
                          <p className="text-xl leading-snug font-semibold">{e.title}</p>
                          <p className="text-base text-muted">{isOpen(e) ? `সঠিক উত্তর দেখা যাবে ${dateTime(e.endsAt)} এর পর` : `শেষ হয়েছে ${dateTime(e.endsAt)}`}</p>
                        </div>
                        {!done ? <Chip>অংশ নেননি</Chip> : !e.attempt!.graded ? <Chip tone="amber">খাতা দেখা হচ্ছে</Chip> : (
                          <span><strong className="text-xl tabular-nums">{bn(e.attempt!.score)} / {bn(e.total)}</strong><Share part={e.attempt!.score} whole={e.total} /></span>
                        )}
                        {done && !isOpen(e) && <Link className="btn" href={`/exam/${e._id}`}>উত্তর দেখুন</Link>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
          <div className="min-w-0 space-y-7">
            <section>
              <h2 className="section-title"><Icon name="cap" /> সামনের ক্লাস</h2>
              {me.classes.length ? (
                <ul className="panel">
                  {me.classes.map((c) => (
                    <li key={c._id} className="flex items-center gap-4 px-5 py-4">
                      <span className="shrink-0 rounded-xl bg-mist px-3 py-2 font-semibold text-navy">{date(c.date)}</span>
                      <div><strong>{c.topic}</strong><p className="text-base text-muted">{clock(c.time) || 'সময় নির্ধারিত হয়নি'}</p></div>
                    </li>
                  ))}
                </ul>
              ) : <p className="card p-5 text-muted">সামনের ক্লাসের সময় এখানেই জানানো হবে।</p>}
            </section>
            <section id="attendance">
              <h2 className="section-title"><Icon name="calendar" /> হাজিরা</h2>
              {me.attendance.length ? (
                <div className="panel">
                  <div className="p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                      <span>মোট {bn(me.attendance.length)}টি ক্লাস</span>
                      <Share part={me.attendance.length - count('absent')} whole={me.attendance.length} />
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Chip tone="leaf">উপস্থিত {bn(count('present'))}</Chip>
                      <Chip tone="amber">দেরিতে {bn(count('late'))}</Chip>
                      <Chip tone="lamp">অনুপস্থিত {bn(count('absent'))}</Chip>
                    </div>
                  </div>
                  <ul className="divide-y divide-line">
                    {me.attendance.slice(0, all ? undefined : 5).map((a) => (
                      <li key={a._id} className="flex items-center justify-between gap-4 px-5 py-3">
                        <div><p className="font-medium">{a.topic}</p><p className="text-base text-muted">{date(a.date)}</p></div>
                        <Chip tone={TONE[a.status]}>{STATUS[a.status]}</Chip>
                      </li>
                    ))}
                  </ul>
                  {me.attendance.length > 5 && <button className="btn-quiet w-full" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'কম দেখুন' : `সব ${bn(me.attendance.length)}টি ক্লাস দেখুন`}</button>}
                </div>
              ) : <p className="card p-5 text-muted">এখনো কোনো ক্লাসের হাজিরা নেওয়া হয়নি।</p>}
            </section>
          </div>
        </div>
      </main>
    </>
  );
}
