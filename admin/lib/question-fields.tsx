'use client';

import { Icon } from './icons';
import type { Question } from './types';
import { Field, Quiet } from './ui';

export const labels = {
  mcq: 'Multiple choice', blank: 'Fill in the blank', truefalse: 'True / false',
  matching: 'Matching', short: 'Short answer', written: 'Descriptive answer',
};
export const kinds = Object.keys(labels) as Question['type'][];
export type Row = Question & { key: string; emptySlot?: boolean };

export function blank(type: Question['type']): Row {
  const marks = { mcq: 1, blank: 1, truefalse: 1, matching: 8, short: 3, written: 8 };
  const row: Row = { key: crypto.randomUUID(), emptySlot: true, type, text: '', options: [], correct: null, marks: marks[type] };
  if (type === 'mcq') row.options = ['', '', '', ''];
  if (type === 'truefalse') row.options = ['শুদ্ধ', 'অশুদ্ধ'];
  if (type === 'matching') {
    row.text = 'বাম পাশের সঙ্গে ডান পাশের সঠিক মিল খুঁজে বের করো।';
    row.prompts = Array(4).fill('');
    row.options = Array(6).fill('');
    row.matchKey = Array(4).fill(-1);
  }
  return row;
}

export function sampleLayout() {
  const counts = { mcq: 10, blank: 5, truefalse: 5, matching: 1, short: 12, written: 6 };
  const splits = ['2 + 6', '2 + 6', '2 + 6', '2 + 6', '1 + 1 + 6', '1 + 2 + 5'];
  return kinds.flatMap((type) => Array.from({ length: counts[type] }, (_, i) => ({
    ...blank(type), markSplit: type === 'written' ? splits[i] : undefined,
  })));
}

export const isEmpty = (q: Row) => !q.text.trim() && !q.accepted?.some((s) => s.trim()) &&
  !q.prompts?.some((s) => s.trim()) && (q.type === 'truefalse' || q.options.every((o) => !o.trim()));

type Props = { q: Row; locked: boolean; patch: (change: Partial<Row>) => void };

export function QuestionFields({ q, locked, patch }: Props) {
  if (q.type === 'matching') return <Matching q={q} locked={locked} patch={patch} />;
  if (q.type === 'truefalse') return (
    <fieldset className="mt-3">
      <legend className="mb-1 font-semibold">Correct answer</legend>
      <div className="grid grid-cols-2 gap-2">
        {q.options.map((label, i) => (
          <label key={i} className="btn px-1 has-checked:border-navy has-checked:bg-mist">
            <input type="radio" name={q.key} required checked={q.correct === i} onChange={() => patch({ correct: i })} className="size-5 accent-navy" />
            {i ? 'False' : 'True'} · {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
  if (q.type === 'blank') return (
    <div className="mt-3">
      <Field label="Accepted answers" hint="One per line. Capitalization, extra spaces and Bangla or English digits are treated alike.">
        <textarea className="field" rows={2} required placeholder="তিন" value={q.accepted?.join('\n') ?? ''}
          onChange={(e) => patch({ accepted: e.target.value.split('\n') })} />
      </Field>
    </div>
  );
  if (q.type === 'short' || q.type === 'written') return (
    <div className="mt-3">
      <Field label="Part marks (optional)" hint="Write the parts in the question above. Students give one combined answer, and you award one total.">
        <input className="field max-w-56" maxLength={100} placeholder="e.g. 2 + 6" value={q.markSplit ?? ''}
          onChange={(e) => patch({ markSplit: e.target.value })} />
      </Field>
    </div>
  );
  return null;
}

function Matching({ q, locked, patch }: Props) {
  const { options, prompts = [], matchKey = [] } = q;
  return (
    <div className="mt-4 space-y-3">
      <div className="rounded-xl bg-mist p-3">
        <h3 className="font-semibold">Right column · answer choices</h3>
        <p className="mb-2 text-sm text-muted">Include extra choices if needed. Students see this order.</p>
        {options.map((option, i) => (
          <div key={i} className="mt-2 flex items-center gap-2">
            <span className="w-5 text-center font-semibold">{i + 1}</span>
            <input aria-label={`Right choice ${i + 1}`} required maxLength={1000} className="field" value={option}
              onChange={(e) => patch({ options: options.with(i, e.target.value) })} />
            {!locked && options.length > prompts.length && (
              <button type="button" className="btn-quiet size-11 shrink-0" aria-label={`Remove choice ${i + 1}`}
                onClick={() => patch({ options: options.toSpliced(i, 1), matchKey: matchKey.map((n) => n === i ? -1 : n > i ? n - 1 : n) })}>
                <Icon name="close" />
              </button>
            )}
          </div>
        ))}
        {!locked && options.length < 30 && <Quiet icon="plus" onClick={() => patch({ options: [...options, ''] })}>Add choice</Quiet>}
      </div>
      <h3 className="font-semibold">Left column · choose the correct match for each row</h3>
      {prompts.map((prompt, i) => (
        <div key={i} className="flex items-center gap-2">
          <div className="grid min-w-0 grow gap-2 sm:grid-cols-2">
            <input aria-label={`Left prompt ${i + 1}`} className="field" placeholder={`Prompt ${i + 1}`} required maxLength={1000}
              value={prompt} onChange={(e) => patch({ prompts: prompts.with(i, e.target.value) })} />
            <select aria-label={`Correct match ${i + 1}`} className="field" required value={matchKey[i] < 0 ? '' : matchKey[i]}
              onChange={(e) => patch({ matchKey: matchKey.with(i, e.target.value === '' ? -1 : Number(e.target.value)) })}>
              <option value="">Choose a match</option>
              {options.map((o, n) => <option key={n} value={n} disabled={matchKey.includes(n) && matchKey[i] !== n}>{n + 1}. {o}</option>)}
            </select>
          </div>
          {!locked && prompts.length > 2 && (
            <button type="button" className="btn-quiet size-11 shrink-0" aria-label={`Remove prompt ${i + 1}`}
              onClick={() => patch({ prompts: prompts.toSpliced(i, 1), matchKey: matchKey.toSpliced(i, 1) })}><Icon name="close" /></button>
          )}
        </div>
      ))}
      {!locked && prompts.length < 30 && <Quiet icon="plus" onClick={() => patch({
        prompts: [...prompts, ''], matchKey: [...matchKey, -1],
        options: prompts.length === options.length ? [...options, ''] : options,
      })}>Add row</Quiet>}
      <p className="text-sm text-muted">Total marks are shared equally across {prompts.length} matches. Each correct match earns credit.</p>
    </div>
  );
}
