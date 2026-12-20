import { bn } from './bn';

export type Answer = {
  question: string; choice: number | null; text: string; matches?: number[]; marks?: number | null;
};
export type Question = {
  _id: string; type: 'mcq' | 'blank' | 'truefalse' | 'matching' | 'short' | 'written';
  text: string; options: string[]; marks: number; prompts?: string[]; markSplit?: string;
  correct?: number | null; accepted?: string[]; matchKey?: number[];
};

export const titles = {
  mcq: 'বহুনির্বাচনী', blank: 'শূন্যস্থান পূরণ', truefalse: 'শুদ্ধ / অশুদ্ধ',
  matching: 'মিল করো', short: 'সংক্ষিপ্ত উত্তর', written: 'বর্ণনামূলক প্রশ্ন',
};

export const singleChoice = (q: Question) => q.type === 'mcq' || q.type === 'truefalse';

export function complete(q: Question, a?: Answer) {
  if (singleChoice(q)) return a?.choice != null;
  if (q.type === 'matching') return q.prompts!.every((_, i) => (a?.matches?.[i] ?? -1) >= 0);
  return !!a?.text.trim();
}

export function sections(exam: { shortLimit?: number; writtenLimit?: number }, questions: Question[], answers: Record<string, Answer>) {
  function section(type: 'short' | 'written', limit?: number) {
    const items = questions.filter((q) => q.type === type);
    if (!limit || limit >= items.length) return;
    const count = items.filter((q) => complete(q, answers[q._id])).length;
    return { limit, count, size: items.length, full: count >= limit };
  }
  const rules = { short: section('short', exam.shortLimit), written: section('written', exam.writtenLimit) };
  const rule = (q: Question) => q.type === 'short' || q.type === 'written' ? rules[q.type] : undefined;
  const optional = (q: Question) => !!rule(q)?.full && !complete(q, answers[q._id]);
  const required = questions.length - Object.values(rules).reduce((n, r) => n + (r ? r.size - r.limit : 0), 0);
  return { rule, optional, required };
}

export function MatchFields({ q, answer, onChange }: {
  q: Question; answer?: Answer; onChange: (matches: number[]) => void;
}) {
  const matches = q.prompts!.map((_, i) => answer?.matches?.[i] ?? -1);
  return (
    <div className="mt-3 space-y-3">
      <div className="rounded-xl bg-mist p-3">
        <p className="font-semibold">ডান পাশ</p>
        <ol className="mt-1 grid gap-1 sm:grid-cols-2">
          {q.options.map((o, i) => <li key={i}>{bn(i + 1)}. {o}</li>)}
        </ol>
      </div>
      <p className="text-base text-muted">বাম পাশের প্রতিটি অংশের জন্য ডান পাশ থেকে আলাদা উত্তর বেছে নিন।</p>
      {q.prompts!.map((prompt, i) => (
        <label key={i} className="grid items-center gap-2 sm:grid-cols-2">
          <span className="font-medium">{bn(i + 1)}. {prompt}</span>
          <select className="field" value={matches[i]} onChange={(e) => onChange(matches.with(i, Number(e.target.value)))}>
            <option value={-1}>উত্তর বেছে নিন</option>
            {q.options.map((o, j) => <option key={j} value={j} disabled={matches.includes(j) && matches[i] !== j}>{bn(j + 1)}. {o}</option>)}
          </select>
        </label>
      ))}
      <p className="text-base font-semibold text-navy">{bn(matches.filter((v) => v >= 0).length)} / {bn(matches.length)}টি মিলিয়েছেন</p>
    </div>
  );
}

export function MatchReview({ q, answer }: { q: Question; answer?: Answer }) {
  return (
    <ul className="mt-3 space-y-2">
      {q.prompts!.map((prompt, i) => {
        const picked = answer?.matches?.[i] ?? -1;
        const correct = q.matchKey![i];
        return (
          <li key={i} className={`rounded-xl p-3 ${picked === correct ? 'bg-mist' : 'bg-[#fbeaec]'}`}>
            <p>{prompt} → {q.options[picked] ?? 'উত্তর দেননি'}</p>
            {picked === correct ? <strong className="text-leaf">সঠিক মিল</strong> :
              <strong className="text-lamp">সঠিক মিল · {q.options[correct]}</strong>}
          </li>
        );
      })}
    </ul>
  );
}
