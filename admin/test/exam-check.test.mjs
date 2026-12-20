import { test } from 'node:test';
import assert from 'node:assert/strict';
import { questionIssue, setupIssue } from '../lib/exam-check.ts';

test('review checks schedule, duration and marking settings', () => {
  const opens = '2027-01-01T10:00', closes = '2027-01-01T12:00';
  assert.equal(setupIssue('Math', opens, closes, '30', '0.25'), '');
  assert.ok(setupIssue(' ', opens, closes, '30', '0'));
  assert.ok(setupIssue('Math', closes, opens, '30', '0'));
  assert.ok(setupIssue('Math', opens, closes, '5.5', '0'));
  assert.ok(setupIssue('Math', opens, closes, '60', '-1'));
});

test('review checks all six question types before submission', () => {
  const q = { type: 'mcq', text: 'Test', options: ['A','B'], correct: 0, marks: 1 };
  for (const [question, invalid] of [
    [q, { options: ['A', ' '] }],
    [{ ...q, type: 'truefalse' }, { correct: null }],
    [{ ...q, type: 'blank', accepted: ['yes'] }, { accepted: [' '] }],
    [{ ...q, type: 'matching', prompts: ['x','y'], matchKey: [1,0] }, { matchKey: [0,0] }],
    [{ ...q, type: 'short' }, { text: ' ' }],
    [{ ...q, type: 'written', marks: 8, markSplit: '২ + ৬' }, { markSplit: '2 + 7' }],
  ]) {
    assert.equal(questionIssue(question), '');
    assert.ok(questionIssue({ ...question, ...invalid }));
    assert.ok(questionIssue({ ...question, marks: NaN }));
  }
});
