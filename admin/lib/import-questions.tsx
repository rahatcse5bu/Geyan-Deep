'use client';

import { useState } from 'react';
import { Icon } from './icons';
import { Dialog, toast } from './overlays';
import { parseQuestions } from './paste';
import { kinds, labels, type Row } from './question-fields';
import { parsePaper, planImport, questionPrompt, type PaperImport } from './question-import';
import type { Question } from './types';
import { copy, Field } from './ui';

const EXAMPLE = `1. He ___ to school every day.
a) go
b) goes
Answer: b

২. সঠিক বানান কোনটি?
ক) দীপ  খ) দিপ
উত্তর: ক

3. Write five sentences about your school.`;

export function PromptButtons({ onPaste }: { onPaste: () => void }) {
  return (
    <section className="card mb-4 p-4 sm:p-5" aria-label="Import with AI">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-bold">Copy an AI prompt</h3>
        <button type="button" className="btn-quiet" onClick={() => copy(questionPrompt('all'), 'Whole paper prompt copied')}>
          <Icon name="copy" /> Whole paper
        </button>
      </div>
      <p className="mt-1 text-sm text-muted">Choose a format. Send the copied prompt to your AI with your question images and instructions.</p>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {kinds.map((type) => (
          <button type="button" key={type} aria-label={`Copy AI prompt for ${labels[type]}`}
            className="btn justify-start gap-1.5 px-2 text-left text-sm sm:gap-2 sm:px-3 sm:text-base"
            onClick={() => copy(questionPrompt(type), `${labels[type]} prompt copied`)}>
            <Icon name="copy" className="size-4 text-navy" /> {labels[type]}
          </button>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
        <p className="grow text-sm text-muted">Paste the AI response here to review it.</p>
        <button type="button" className="btn btn-main max-sm:w-full" onClick={onPaste}><Icon name="paste" /> Paste AI JSON</button>
      </div>
    </section>
  );
}

function Preview({ q, number }: { q: Question; number: number }) {
  return (
    <li className="space-y-1 p-3">
      <p className="text-sm font-semibold text-navy">{number}. {labels[q.type]} · {q.markSplit && `${q.markSplit} = `}{q.marks} {q.marks === 1 ? 'mark' : 'marks'}</p>
      <p className="font-medium whitespace-pre-wrap">{q.text}</p>
      {(q.type === 'mcq' || q.type === 'truefalse') && (
        <ol className="space-y-0.5">
          {q.options.map((option, i) => <li key={i} className={i === q.correct ? 'font-semibold text-leaf' : 'text-muted'}>
            {i + 1}. {option}{i === q.correct && ' ✓'}
          </li>)}
        </ol>
      )}
      {q.type === 'blank' && <p className="text-leaf">Accepted · {q.accepted?.join(' / ')}</p>}
      {q.type === 'matching' && (
        <>
          {q.prompts?.map((prompt, i) => <p key={i}>{prompt} → <strong className="text-leaf">{q.options[q.matchKey![i]]}</strong></p>)}
          {q.options.length > q.prompts!.length && <p className="text-sm text-muted">Extra choices · {q.options.filter((_, n) => !q.matchKey!.includes(n)).join(' / ')}</p>}
        </>
      )}
    </li>
  );
}

function previewImport(text: string, json: boolean, current: Row[]) {
  if (!text.trim()) return null;
  try {
    const paper: PaperImport = json ? parsePaper(text) : { questions: parseQuestions(text), warnings: [] };
    const plan = planImport(current, paper);
    const missing = paper.questions.filter((q) => q.type === 'mcq' && q.correct === null).length;
    if (missing) plan.warnings.push(`Choose the correct option for ${missing} multiple-choice ${missing === 1 ? 'question' : 'questions'} in the editor.`);
    return { ...plan, questions: paper.questions };
  } catch (error) {
    return { error: (error as Error).message };
  }
}

export function ImportQuestions({ initialMode, current, onClose, onAdd }: {
  initialMode: 'text' | 'json';
  current: Row[];
  onClose: () => void;
  onAdd: (rows: Row[], limits: Partial<Record<'short' | 'written', number>>) => void;
}) {
  const [text, setText] = useState('');
  // JSON pasted into the original Word importer must never become a single written question.
  const json = initialMode === 'json' || /^(?:\{|\[\s*\{|```)/.test(text.trimStart()) || /"questions"\s*:/.test(text);
  const result = previewImport(text, json, current);
  const preview = result && 'questions' in result ? result : null;
  const count = preview?.questions.length ?? 0;

  function add() {
    if (!preview || !count) return;
    const rows = preview.rows.map((q) => 'key' in q ? q : { ...q, key: crypto.randomUUID() });
    onAdd(rows, preview.limits);
    onClose();
    toast(`${count} ${count === 1 ? 'question' : 'questions'} added to the draft`);
  }

  return (
    <Dialog title={json ? 'Import AI questions' : 'Paste questions'} wide onClose={onClose}>
      <Field label={json ? 'AI response (JSON)' : 'Paste questions from Word or an AI response'}>
        <textarea className="field" rows={json ? 6 : 9} spellCheck={false}
          placeholder={json ? 'Paste the full JSON response here…' : EXAMPLE} value={text} onChange={(e) => setText(e.target.value)} />
      </Field>
      {!json && <p className="mt-2 text-sm text-muted">Number each question. Start options with a) b) c) or ক) খ) গ). Questions without choices start as descriptive answers.</p>}
      {result && 'error' in result && <p role="alert" className="error mt-3">{result.error}</p>}
      {preview && (
        <div className="mt-3 space-y-3">
          <p role="status" className="font-semibold">{count} {count === 1 ? 'question' : 'questions'} found{preview.filled > 0 && ` · ${preview.filled} will fill blank slots`}</p>
          {!!preview.warnings.length && <ul className="list-disc rounded-xl bg-[#fbefd9] py-2 pr-3 pl-7 text-sm text-amber">
            {preview.warnings.map((warning, i) => <li key={i}>{warning}</li>)}
          </ul>}
          {(['short', 'written'] as const).map((type) => {
            const limit = preview.limits[type];
            if (!limit) return null;
            const total = preview.questions.filter((q) => q.type === type).length;
            return <p key={type}>{labels[type]}s · {limit === total ? 'Answer all' : `Answer any ${limit} of ${total}`}</p>;
          })}
          {!!count && <>
            <p className="text-sm text-muted">Check the wording, answer keys and marks. You can edit each question before saving the exam.</p>
            <ol className="panel" aria-label="Question preview">
              {preview.questions.map((q, i) => <Preview key={i} number={i + 1} q={q} />)}
            </ol>
          </>}
        </div>
      )}
      <div className="dialog-actions sticky -bottom-4 mt-4 border-t border-line bg-white pt-3 sm:-bottom-7 sm:pb-3">
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="button" className="btn btn-main" disabled={!count} onClick={add}>
          {count ? `Add ${count} ${count === 1 ? 'question' : 'questions'}` : 'Add questions'}
        </button>
      </div>
    </Dialog>
  );
}
