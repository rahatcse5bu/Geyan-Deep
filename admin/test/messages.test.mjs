import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  attendanceMessage, examLink, examShareMessage, followUpMessage, loginMessage,
  missedExamMessage, noticeMessage, reportMessage, scoreMessage,
} from '../lib/messages.ts';

const student = { name: 'রিমা', code: 1001 };
const site = 'https://gyandeep.online';

test('guardian WhatsApp messages include the public student site once', () => {
  for (const message of [
    loginMessage(student, '001234'),
    attendanceMessage(student, '2026-12-20', 'Grammar', 'present'),
    followUpMessage(student, 2),
    scoreMessage(student, 'Grammar', 8, 10),
    missedExamMessage(student, 'Grammar'),
    reportMessage(student, [], []),
    noticeMessage('আগামীকাল ক্লাস হবে।'),
    noticeMessage(`পরীক্ষা দিন ${site}/exam/abc`),
  ]) {
    assert.equal(message.split(site).length, 2);
    assert.doesNotMatch(message, /localhost|vercel\.app/);
  }
  assert.equal(noticeMessage('https://www.gyandeep.online').split('gyandeep.online').length, 2);
});

test('copied links and WhatsApp invites open the specific exam on the public site', () => {
  assert.equal(examLink('abc'), `${site}/exam/abc`);
  for (const openLink of [true, false]) {
    const message = examShareMessage({
      _id: 'abc', title: 'Grammar', openLink, durationMinutes: 30,
      startsAt: '2026-12-20T10:00:00Z', endsAt: '2026-12-20T11:00:00Z',
    });
    assert.equal(message.split('\n').at(-1), examLink('abc'));
  }
});
