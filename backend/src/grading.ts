import type { Types } from 'mongoose';
import type { Answer, Exam, Question } from './schemas.js';
import { asciiDigits } from './text.js';

type Given = { question: Types.ObjectId | string; choice?: number | null; text?: string; marks?: number | null; matches?: number[] };
const normalize = (text: string) => asciiDigits(text).normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
const round = (value: number) => Math.round(value * 100) / 100;

/** Written answers keep teacher marks. Negative marks apply only to multiple choice. */
export function grade({ questions, negativeMarks = 0 }: Pick<Exam, 'questions' | 'negativeMarks'>, given: Given[]) {
  const byQuestion = new Map(given.map((a) => [String(a.question), a]));
  let score = 0;
  let graded = true;
  const answers: Answer[] = questions.map((q) => {
    const a = byQuestion.get(String(q._id));
    const text = a?.text ?? '';
    let marks: number | null;
    switch (q.type) {
      case 'mcq':
        marks = a?.choice == null ? 0 : a.choice === q.correct ? q.marks : 0 - negativeMarks;
        break;
      case 'truefalse':
        marks = a?.choice === q.correct ? q.marks : 0;
        break;
      case 'blank':
        marks = q.accepted?.some((key) => normalize(key) === normalize(text)) ? q.marks : 0;
        break;
      case 'matching': {
        const key = q.matchKey!;
        const correct = key.filter((option, i) => option === a?.matches?.[i]).length;
        marks = round(q.marks * correct / key.length);
        break;
      }
      default:
        marks = text.trim() ? (a?.marks ?? null) : 0;
    }
    if (marks === null) graded = false;
    else score += marks;
    return { question: q._id, choice: a?.choice ?? null, text, matches: a?.matches, marks };
  });
  return { answers, score: Math.max(0, round(score)), graded };
}

export function totalMarks({ questions, shortLimit, writtenLimit }: Pick<Exam, 'questions' | 'shortLimit' | 'writtenLimit'>) {
  const remaining = { short: shortLimit || Infinity, written: writtenLimit || Infinity };
  return round(questions.reduce((sum, q) => {
    if ((q.type === 'short' || q.type === 'written') && remaining[q.type]-- <= 0) return sum;
    return sum + q.marks;
  }, 0));
}
