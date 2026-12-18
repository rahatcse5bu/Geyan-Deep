import type { Types } from 'mongoose';
import type { Answer, Exam, Question } from './schemas.js';

type Given = { question: Types.ObjectId | string; choice?: number | null; text?: string; marks?: number | null };

/** Marks MCQs, keeps a teacher's marks on written answers, and totals the result. A total never goes below zero. */
export function grade({ questions, negativeMarks = 0 }: Pick<Exam, 'questions' | 'negativeMarks'>, given: Given[]) {
  const byQuestion = new Map(given.map((a) => [String(a.question), a]));
  let score = 0;
  let graded = true;
  const answers: Answer[] = questions.map((q) => {
    const a = byQuestion.get(String(q._id));
    const text = a?.text ?? '';
    let marks: number | null;
    if (q.type === 'mcq') marks = a?.choice == null ? 0 : a.choice === q.correct ? q.marks : 0 - negativeMarks;
    else marks = text.trim() ? (a?.marks ?? null) : 0;
    if (marks === null) graded = false;
    else score += marks;
    return { question: q._id, choice: a?.choice ?? null, text, marks };
  });
  return { answers, score: Math.max(0, Math.round(score * 100) / 100), graded };
}

export const totalMarks = (questions: Question[]) => questions.reduce((sum, q) => sum + q.marks, 0);
