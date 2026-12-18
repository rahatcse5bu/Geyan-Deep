import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseQuestions, parseStudents } from '../lib/paste.ts';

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
