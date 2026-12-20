import type { Status } from './types';

// Shared links always go to the public student site, even from a preview build.
export const WEB_URL = 'https://gyandeep.online';
export const examLink = (id: string) => `${WEB_URL}/exam/${id}`;

type Person = { name: string; code: number };
const bn = (n: number) => String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);
const day = (date: string) =>
  new Date(`${date}T00:00`).toLocaleDateString('bn-BD', { day: 'numeric', month: 'long', year: 'numeric' });
// The browser's own Bangla time reads "এ ৮:০০ PM", so the part of the day is written out.
const moment = (iso: string) => {
  const d = new Date(iso);
  const h = d.getHours();
  const part = h < 4 ? 'রাত' : h < 6 ? 'ভোর' : h < 12 ? 'সকাল' : h < 15 ? 'দুপুর' : h < 18 ? 'বিকাল' : h < 20 ? 'সন্ধ্যা' : 'রাত';
  const time = `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`.replace(/\d/g, (c) => bn(Number(c)));
  return `${d.toLocaleDateString('bn-BD', { day: 'numeric', month: 'long' })} ${part} ${time}`;
};
const letter = (...lines: string[]) => {
  const footer = ['জ্ঞানদীপ ইংরেজি কোচিং সেন্টার', '01650077319'];
  if (!lines.some(line => line.includes(WEB_URL) || line.includes('https://www.gyandeep.online'))) footer.push(WEB_URL);
  return ['সম্মানিত অভিভাবক,', ...lines.filter(Boolean), '', ...footer].join('\n');
};
const who = (p: Person) => `${p.name} (আইডি ${bn(p.code)})`;

const ATTENDED: Record<Status, string> = {
  present: 'ক্লাসে উপস্থিত ছিল।',
  late: 'ক্লাসে দেরিতে উপস্থিত হয়েছে।',
  absent: 'ক্লাসে অনুপস্থিত ছিল।',
};

export const attendanceMessage = (p: Person, date: string, topic: string, status: Status) =>
  letter(`${who(p)} ${day(date)} তারিখের ${ATTENDED[status]}`, topic && `ক্লাসের বিষয়: ${topic}`);

/** place is given only once the exam is over and fully marked, because it can still change before that. */
export const scoreMessage = (p: Person, title: string, score: number, total: number, place?: { at: number; of: number }) =>
  letter(
    `${who(p)} "${title}" পরীক্ষায় ${bn(total)} এর মধ্যে ${bn(score)} নম্বর পেয়েছে।`,
    place ? `অবস্থান: ${bn(place.of)} জনের মধ্যে ${bn(place.at)}` : '',
  );

export const followUpMessage = (p: Person, missed: number) =>
  letter(`${who(p)} পরপর ${bn(missed)}টি ক্লাসে অনুপস্থিত। অনুগ্রহ করে কারণ জানাবেন।`);

export const noticeMessage = (text: string) => letter('', text.trim());

export const examShareMessage = (e: { _id: string; title: string; startsAt: string; endsAt: string; durationMinutes: number; openLink: boolean }) =>
  [
    `পরীক্ষা: ${e.title}`, `শুরু: ${moment(e.startsAt)}`, `শেষ: ${moment(e.endsAt)}`, `সময়: ${bn(e.durationMinutes)} মিনিট`,
    e.openLink ? 'লিংকে ঢুকে পরীক্ষা দিন:' : 'আইডি ও পিন দিয়ে লগইন করে পরীক্ষা দিন:', examLink(e._id),
  ].join('\n');

export const missedExamMessage = (p: Person, title: string) => letter(`${who(p)} "${title}" পরীক্ষায় অংশ নেয়নি।`);

export const reportMessage = (
  p: Person,
  attendance: { status: Status }[],
  exams: { title: string; score: number; total: number; graded: boolean }[],
) =>
  letter(
    `${who(p)} এর রিপোর্ট`,
    attendance.length
      ? `হাজিরা: ${bn(attendance.length)}টি ক্লাসের মধ্যে ${bn(attendance.filter((a) => a.status !== 'absent').length)}টিতে উপস্থিত`
      : '',
    ...exams.filter((e) => e.graded).slice(0, 5).map((e) => `${e.title}: ${bn(e.score)}/${bn(e.total)}`),
  );

export const loginMessage = (p: Person, pin: string) =>
  letter(`${p.name} এর অনলাইন পরীক্ষার লগইন:`, `ওয়েবসাইট: ${WEB_URL}`, `আইডি: ${p.code}`, `পিন: ${pin}`);
