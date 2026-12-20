'use client';

import { Icon } from './icons';
import { ask } from './overlays';
import { blank, kinds, labels, QuestionFields, type Row } from './question-fields';
import { Quiet } from './ui';

type Props = {
  q: Row;
  index: number;
  count: number;
  locked: boolean;
  issue: string;
  patch: (change: Partial<Row>) => void;
  replace: (row: Row) => void;
  move: (by: 1 | -1) => void;
  duplicate: () => void;
  remove: () => void;
};

export function QuestionEditor({ q, index, count, locked, issue, patch, replace, move, duplicate, remove }: Props) {
  const number = index + 1;
  function changeType(type: Row['type']) {
    const next = blank(type);
    const text = q.emptySlot ? next.text : q.text || next.text;
    const change = () => replace({ ...next, emptySlot: q.emptySlot, text, key: q.key, _id: q._id });
    if (!q.emptySlot && (q.correct != null || q.accepted?.some(Boolean) || q.prompts?.some(Boolean) || q.markSplit ||
        (q.type !== 'truefalse' && q.options.some(Boolean)) || q.marks !== blank(q.type).marks)) {
      ask({ title: 'Change question type?', body: 'The question text will stay. Choices, answer keys and marks will reset.', action: 'Change type', run: change });
    } else change();
  }

  return (
    <fieldset className="card p-3.5 sm:p-5">
      <legend className="sr-only">Question {number}</legend>
      <div className="mb-3 grid grid-cols-[minmax(0,1fr)_5rem] gap-3 sm:grid-cols-[1fr_7rem]">
        <label className="font-semibold">Question type
          <select aria-label={`Question ${number} type`} className="field mt-1 px-2 font-normal" disabled={locked}
            value={q.type} onChange={e => changeType(e.target.value as Row['type'])}>
            {kinds.map(type => <option key={type} value={type}>{labels[type]}</option>)}
          </select>
        </label>
        <label className="font-semibold">Marks
          <input type="number" inputMode="decimal" min={0.25} max={1000} step={0.25} className="field mt-1 px-2 font-normal" required disabled={locked}
            value={Number.isNaN(q.marks) ? '' : q.marks} onChange={e => patch({ marks: e.target.valueAsNumber })} />
        </label>
      </div>
      <label className="block font-semibold">Question {number}
        <textarea className="field mt-1 max-h-72 [field-sizing:content] min-h-[4.25rem] font-normal" rows={2} required maxLength={5000}
          placeholder={q.type === 'blank' ? 'Use ___ for the missing word' : 'Type or paste the question here'}
          aria-label={`Question ${number} text`} value={q.text} onChange={e => patch({ text: e.target.value })} />
      </label>
      <QuestionFields q={q} locked={locked} patch={patch} />
      {q.type === 'mcq' && (
        <div className="mt-3 space-y-2">
          <p className="font-semibold">Answer choices</p>
          <p className="-mt-1 text-sm text-muted">Tap a letter to mark the correct answer.</p>
          {q.options.map((option, n) => (
            <div key={n} className="flex items-center gap-2">
              <label className="relative flex size-11 shrink-0 items-center justify-center rounded-xl border border-line font-bold has-checked:border-leaf has-checked:bg-leaf has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-flame">
                <input type="radio" name={`correct-${q.key}`} className="absolute inset-0 size-full cursor-pointer opacity-0"
                  aria-label={`Option ${n + 1} is correct`} checked={q.correct === n} onChange={() => patch({ correct: n })} required />
                {q.correct === n ? <Icon name="check" /> : String.fromCharCode(65 + n)}
              </label>
              <input className={`field px-2.5 ${q.correct === n ? 'border-leaf bg-mist' : ''}`} placeholder={`Option ${n + 1}`}
                aria-label={`Option ${n + 1}`} required maxLength={1000} value={option}
                onChange={e => patch({ options: q.options.with(n, e.target.value) })} />
              {!locked && q.options.length > 2 && (
                <button type="button" className="btn-quiet size-11 shrink-0" aria-label={`Remove option ${n + 1}`}
                  onClick={() => patch({
                    options: q.options.toSpliced(n, 1),
                    correct: q.correct === null || q.correct === n ? null : q.correct > n ? q.correct - 1 : q.correct,
                  })}>
                  <Icon name="close" />
                </button>
              )}
            </div>
          ))}
          {!locked && q.options.length < 8 && (
            <Quiet icon="plus" onClick={() => patch({ options: [...q.options, ''] })}>Add option</Quiet>
          )}
        </div>
      )}
      {issue && <p className="error mt-3" role="alert">{issue}</p>}
      {!locked && (
        <div className="-mx-1 mt-3 flex flex-wrap items-center justify-between gap-1 border-t border-line pt-2">
          {count > 1 && <div className="flex gap-1">
            <button type="button" className="btn-quiet size-11" aria-label={`Move question ${number} up`} disabled={!index} onClick={() => move(-1)}><Icon name="up" /></button>
            <button type="button" className="btn-quiet size-11" aria-label={`Move question ${number} down`} disabled={number === count} onClick={() => move(1)}><Icon name="down" /></button>
          </div>}
          <Quiet icon="copy" disabled={count >= 300} onClick={duplicate}>Duplicate</Quiet>
          {count > 1 && <button type="button" className="btn-quiet text-lamp max-sm:px-2" onClick={remove}>
            <Icon name="trash" /> Remove
          </button>}
        </div>
      )}
    </fieldset>
  );
}
