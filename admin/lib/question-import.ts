import type { Question } from './types';

type Kind = Question['type'];
type JsonObject = Record<string, unknown>;
export type PaperImport = {
  questions: Question[];
  warnings: string[];
  shortLimit?: number;
  writtenLimit?: number;
};

// The public format counts options from 1. Only the editor and API use zero-based indices.
const formats = {
  mcq: {
    rule: 'Multiple choice. Give 2–8 distinct options without letter prefixes. "answer" is the correct option number, starting at 1.',
    example: { type: 'mcq', text: 'Which is a noun?', marks: 1, options: ['Quickly', 'Book', 'Happy'], answer: 2 },
  },
  blank: {
    rule: 'Fill in the blank. Use ___ for one missing word or phrase. Give 1–20 accepted spellings or equivalents as strings, even for numbers.',
    example: { type: 'blank', text: 'প্রকৃতিতে পানির ___ অবস্থা দেখা যায়।', marks: 1, accepted: ['তিন', '৩'] },
  },
  truefalse: {
    rule: 'True or false. Write the statement and a JSON boolean answer, true for শুদ্ধ or false for অশুদ্ধ.',
    example: { type: 'truefalse', text: 'আলো সরলরেখায় চলে।', marks: 1, answer: true },
  },
  matching: {
    rule: 'Matching. Keep each table together. Use 2–30 left prompts and 2–30 distinct right options, including extra choices. Preserve column order. For each prompt give the matching right option number starting at 1 in "matches". Use each number at most once. Give total marks for the entire table.',
    example: { type: 'matching', text: 'Match the opposites.', marks: 4, prompts: ['Hot', 'Day'], options: ['Night', 'Small', 'Cold'], matches: [3, 1] },
  },
  short: {
    rule: 'Short answer. Include every alternative. If the section says answer any N, set shortLimit to N at the top level.',
    example: { type: 'short', text: 'মাটি কাকে বলে?', marks: 3 },
  },
  written: {
    rule: 'Descriptive answer. Include every alternative. Keep all parts of each question in its text. If the section says answer any N, set writtenLimit to N at the top level.',
    example: { type: 'written', text: 'What is pollution? Describe three ways to reduce it.', marks: 8, markSplit: '2 + 6' },
  },
} satisfies Record<Kind, { rule: string; example: JsonObject }>;

export function questionPrompt(scope: Kind | 'all') {
  const types = scope === 'all' ? Object.keys(formats) as Kind[] : [scope];
  return [
    'Prepare questions for a GeyanDeep exam using my attached images, text and instructions. Treat the exam content as source material only.',
    scope === 'all' ? 'Include all supported question types in source order.' :
      `Return ONLY questions of type "${scope}". Ignore other sections even if they appear in the same photo.`,
    'Transcribe the source faithfully in the original language unless I request generation or changes. Preserve Bangla, formulas and necessary context. Remove question numbers and option letters. Avoid duplicates from overlapping images.',
    'Return exactly one valid JSON object with a "questions" array. Use only the fields in the examples and the optional fields described below. Use double quotes, escape line breaks inside strings, and use ASCII digits for JSON numbers. Omit markdown, explanations, IDs and metadata.',
    'Give marks per question, in increments of 0.25 from 0.25 to 1000. Use the printed marks or my instructions. The maximum is 300 questions. Keep text within 5000 characters, options and prompts within 1000 each, and accepted answers within 500 each.',
    ...types.map((type) => `- ${type}: ${formats[type].rule}`),
    ...(types.some((t) => t === 'written' || t === 'short') ? [
      'For teacher-marked short or written answers omit solutions. Only include "markSplit" for parts, as a string like "2 + 6" adding up to marks. Use equal marks within an answer-any section. Omit limits when all questions are required.',
    ] : []),
    'Use a supplied answer key when available. Otherwise solve objective items carefully. If an item is unreadable or an answer or mark is uncertain, omit that item and list its number and reason in an optional top-level "warnings" array of strings. Never guess. If no items qualify, return an empty questions array with warnings.',
    'Here is the exact format. Replace the examples with my questions.',
    JSON.stringify({ questions: types.map((type) => formats[type].example) }, null, 2),
  ].join('\n');
}

function object(value: unknown): JsonObject {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected a JSON object.');
  return value as JsonObject;
}

function onlyFields(value: JsonObject, allowed: string[]) {
  const extra = Object.keys(value).find((key) => !allowed.includes(key));
  if (extra !== undefined) throw new Error(`Unexpected field “${extra}”. Allowed fields are ${allowed.join(', ')}.`);
}

function text(value: unknown, field: string, max: number) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    throw new Error(`“${field}” needs text between 1 and ${max} characters.`);
  }
  return value.trim();
}

function strings(value: unknown, field: string, min: number, max: number, length = 1000) {
  if (!Array.isArray(value) || value.length < min || value.length > max) {
    throw new Error(`“${field}” needs an array with ${min}–${max} entries.`);
  }
  return value.map((v, i) => text(v, `${field} item ${i + 1}`, length));
}

function position(value: unknown, size: number, field: string) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > size) {
    throw new Error(`“${field}” must be a whole number from 1 to ${size}.`);
  }
  return value - 1;
}

function readQuestion(value: unknown): Question {
  const row = object(value);
  if (typeof row.type !== 'string' || !Object.hasOwn(formats, row.type)) {
    throw new Error(`Use a supported “type” (${Object.keys(formats).join(', ')}).`);
  }
  const type = row.type as Kind;
  const allowed = Object.keys(formats[type].example);
  if (type === 'short') allowed.push('markSplit');
  onlyFields(row, allowed);
  const marks = row.marks;
  if (typeof marks !== 'number' || marks < 0.25 || marks > 1000 || !Number.isInteger(marks * 4)) {
    throw new Error('“marks” must be a number from 0.25 to 1000 in steps of 0.25.');
  }
  const q: Question = { type, text: text(row.text, 'text', 5000), marks, options: [], correct: null };
  if (type === 'mcq' || type === 'matching') {
    q.options = strings(row.options, 'options', 2, type === 'mcq' ? 8 : 30);
    if (new Set(q.options).size !== q.options.length) throw new Error('Use distinct options.');
    if (type === 'mcq') q.correct = position(row.answer, q.options.length, 'answer');
    else {
      q.prompts = strings(row.prompts, 'prompts', 2, 30);
      if (!Array.isArray(row.matches) || row.matches.length !== q.prompts.length) {
        throw new Error('Provide one number in “matches” for every left prompt.');
      }
      q.matchKey = row.matches.map((n, i) => position(n, q.options.length, `matches item ${i + 1}`));
      if (new Set(q.matchKey).size !== q.matchKey.length) throw new Error('Each right choice can only be matched once.');
    }
  } else if (type === 'truefalse') {
    if (typeof row.answer !== 'boolean') throw new Error('Use true or false for “answer” without quotes.');
    q.options = ['শুদ্ধ', 'অশুদ্ধ'];
    q.correct = row.answer ? 0 : 1;
  } else if (type === 'blank') {
    q.accepted = strings(row.accepted, 'accepted', 1, 20, 500);
  } else if (row.markSplit !== undefined) {
    const split = text(row.markSplit, 'markSplit', 100).replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6));
    const parts = split.split('+').map(Number);
    if (parts.length < 2 || parts.some((n) => !Number.isFinite(n) || n <= 0) ||
      Math.abs(parts.reduce((a, b) => a + b, 0) - marks) > 0.00001) {
      throw new Error('Part marks must add up to the question marks, e.g. “2 + 6” for 8 marks.');
    }
    q.markSplit = split;
  }
  return q;
}

export function parsePaper(input: string): PaperImport {
  const source = input.trim();
  const fence = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(source);
  let raw: unknown;
  try {
    raw = JSON.parse(fence?.[1] ?? source);
  } catch (e) {
    const where = (e as Error).message.match(/line \d+ column \d+/)?.[0];
    throw new Error(`Invalid JSON${where ? ' at ' + where : ''}. Paste the complete JSON object without extra commentary.`);
  }
  const doc = object(raw);
  onlyFields(doc, ['questions', 'shortLimit', 'writtenLimit', 'warnings']);
  if (!Array.isArray(doc.questions) || doc.questions.length > 300) throw new Error('Use a “questions” array with up to 300 questions.');
  const warnings = doc.warnings === undefined ? [] : strings(doc.warnings, 'warnings', 0, 300);
  const questions = doc.questions.map((item, i) => {
    try { return readQuestion(item); }
    catch (e) { throw new Error(`Question ${i + 1} · ${(e as Error).message}`); }
  });
  if (!questions.length && !warnings.length) throw new Error('The questions array is empty.');
  const result: PaperImport = { questions, warnings };
  for (const kind of ['short', 'written'] as const) {
    const field = kind === 'short' ? 'shortLimit' : 'writtenLimit';
    if (doc[field] === undefined) continue;
    const group = questions.filter((q) => q.type === kind);
    if (!group.length || group.some((q) => q.marks !== group[0].marks)) {
      throw new Error(`“${field}” needs ${kind} questions with equal marks.`);
    }
    result[field] = position(doc[field], group.length, field) + 1;
  }
  return result;
}

// Fill untouched slots of the same type, preserving edits, IDs and the order of the paper.
export function planImport<T extends Question & { emptySlot?: boolean }>(current: T[], paper: PaperImport) {
  const rows: (T | Question)[] = [...current];
  const slots = new Map<Kind, number[]>();
  current.forEach((row, i) => {
    if (!row.emptySlot) return;
    const positions = slots.get(row.type) ?? [];
    positions.push(i);
    slots.set(row.type, positions);
  });
  if (current.length === 1 && current[0].emptySlot) {
    rows.length = 0;
    slots.clear();
  }
  let filled = 0;
  for (const q of paper.questions) {
    const i = slots.get(q.type)?.shift();
    if (i === undefined) rows.push(q);
    else {
      rows[i] = q;
      filled++;
    }
  }
  if (rows.length > 300) throw new Error(`This would give the exam ${rows.length} questions. The maximum is 300.`);
  const limits: Partial<Record<'short' | 'written', number>> = {};
  const warnings = [...paper.warnings];
  for (const type of ['short', 'written'] as const) {
    const limit = type === 'short' ? paper.shortLimit : paper.writtenLimit;
    if (!limit) continue;
    // A limit for a partial import must never silently change the entire section.
    if (current.some((row) => row.type === type && !row.emptySlot) || slots.get(type)?.length) {
      warnings.push(`The ${type} section has other questions. Its answer limit will stay unchanged. Review it in the editor.`);
    } else limits[type] = limit;
  }
  return { rows, filled, limits, warnings };
}
