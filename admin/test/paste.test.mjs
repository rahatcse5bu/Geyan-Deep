import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseQuestions, parseStudents } from '../lib/paste.ts';
import { parsePaper, planImport, questionPrompt } from '../lib/question-import.ts';

test('questions pasted from Word, in English and Bangla', () => {
  const q = parseQuestions(`
1. He ___ to school.
a) go   b) goes  c) going
Answer: b

প্রশ্ন ২। সঠিক বানান কোনটি?
ক) দীপ
খ) দিপ
উত্তর: ক

3) Write a paragraph:
My school
4. Past of "go"?
A. goed
B. went
Ans: went

Which is a noun?
(a) run (b) book
`);
  assert.deepEqual(q.map((x) => [x.type, x.text, x.options, x.correct]), [
    ['mcq', 'He ___ to school.', ['go', 'goes', 'going'], 1],
    ['mcq', 'সঠিক বানান কোনটি?', ['দীপ', 'দিপ'], 0],
    ['written', 'Write a paragraph:\nMy school', [], null],
    ['mcq', 'Past of "go"?', ['goed', 'went'], 1],
    ['mcq', 'Which is a noun?', ['run', 'book'], null],
  ]);
});

test('students pasted from Excel: heading skipped, lost zero restored', () => {
  assert.deepEqual(parseStudents('Name\tGuardian phone\nRina\t1712345678\tMr. Karim\nকরিম\t০১৮১২৩৪৫৬৭৮\t\t01911111111\n'), [
    { name: 'Rina', guardianPhone: '01712345678', guardianName: 'Mr. Karim', phone: '' },
    { name: 'করিম', guardianPhone: '01812345678', guardianName: '', phone: '01911111111' },
  ]);
  assert.deepEqual(parseStudents('Rina, 01712345678')[0].guardianPhone, '01712345678');
});

const example = (scope) => {
  const prompt = questionPrompt(scope);
  return JSON.parse(prompt.slice(prompt.indexOf('{\n')));
};
const types = ['mcq', 'blank', 'truefalse', 'matching', 'short', 'written'];

test('every prompt contains an importable example for exactly its question type', () => {
  for (const kind of types) {
    const { questions } = parsePaper(JSON.stringify(example(kind)));
    assert.deepEqual(questions.map((q) => q.type), [kind]);
  }
  const { questions } = parsePaper('```json\n' + JSON.stringify(example('all')) + '\n```');
  assert.deepEqual(questions.map((q) => q.type), types);
  assert.equal(questions[0].correct, 1);
  assert.deepEqual(questions[1].accepted, ['তিন', '৩']);
  assert.equal(questions[2].correct, 0);
  assert.deepEqual(questions[2].options, ['শুদ্ধ', 'অশুদ্ধ']);
  assert.deepEqual(questions[3].matchKey, [2, 0]);
  assert.equal(questions[3].options.length, 3);
  assert.equal(questions[4].correct, null);
  assert.equal(questions[5].markSplit, '2 + 6');
});

test('JSON imports preserve Bangla, false answers, source warnings and optional sections', () => {
  const { questions } = example('all');
  questions[2].answer = false;
  questions[5].markSplit = '২ + ৬';
  questions.push({ ...questions[5], text: 'পরিবেশ কী?\nউদাহরণ দাও।' });
  const paper = parsePaper(JSON.stringify({ questions, writtenLimit: 1, warnings: ['Page 2 is unclear'] }));
  assert.equal(paper.questions[2].correct, 1);
  assert.equal(paper.questions[5].markSplit, '2 + 6');
  assert.equal(paper.questions[6].text, questions[6].text);
  assert.deepEqual(planImport([], paper).limits, { written: 1 });
  assert.deepEqual(paper.warnings, ['Page 2 is unclear']);
  assert.deepEqual(parsePaper('{"questions": [], "warnings": ["No legible questions"]}').questions, []);
});

test('reject malformed JSON, unsupported keys and invalid answers without a partial import', () => {
  assert.throws(() => parsePaper('{"questions":'), /Invalid JSON/);
  assert.throws(() => parsePaper('{"questions":[],"batches":[]}'), /Unexpected field/);
  assert.throws(() => parsePaper('{"questions":[]}'), /empty/);
  const [mcq, blank, truth, matching, short, written] = example('all').questions;
  for (const bad of [
    { ...short, type: 'other' }, { ...mcq, answer: 0 }, { ...mcq, answer: 4 }, { ...mcq, options: ['A', 'A'] },
    { ...blank, accepted: [' '] }, { ...truth, answer: 'false' }, { ...matching, matches: [2, 2] },
    { ...matching, matches: [1] }, { ...matching, matches: [3, 4] }, { ...short, _id: 'old' },
    { ...written, markSplit: '2+5' }, { ...short, marks: 0 }, { ...short, marks: '3' }, { ...short, text: '   ' },
  ]) {
    assert.throws(() => parsePaper(JSON.stringify({ questions: [mcq, bad] })), /Question 2/);
  }
  assert.throws(() => parsePaper(JSON.stringify({ questions: [short], shortLimit: 2 })), /shortLimit/);
  assert.throws(() => parsePaper(JSON.stringify({ questions: [short, { ...short, marks: 4 }], shortLimit: 1 })), /equal marks/);
});

test('import fills only untouched matching slots and preserves existing work and section settings', () => {
  const paper = parsePaper(JSON.stringify(example('all')));
  const [mcq, , , matching, short] = paper.questions;
  const slot = { ...mcq, text: '', emptySlot: true };
  const edited = { ...mcq, text: 'My own question', key: 'draft' };
  const template = [edited, slot, { ...matching, emptySlot: true }, short];
  const plan = planImport(template, { ...paper, shortLimit: 1 });
  assert.equal(plan.filled, 2);
  assert.equal(plan.rows[0], edited);
  assert.equal(plan.rows[1], mcq);
  assert.equal(plan.rows[2], matching);
  assert.equal(plan.rows[3], short);
  assert.deepEqual(plan.limits, {});
  assert.equal(plan.warnings.length, 1);
  assert.equal(template[1], slot);
  assert.deepEqual(planImport([slot], paper).rows, paper.questions);
  assert.throws(() => planImport(Array(299).fill(edited), paper), /maximum is 300/);
});
