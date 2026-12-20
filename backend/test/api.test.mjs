import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';

let mongo, app, server, base;
const day = 86_400_000;
const iso = (ms) => new Date(Date.now() + ms).toISOString();

/** A browser-like client with its own cookies. */
function client() {
  const cookies = new Map();
  return async (method, path, body) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json', cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join('; ') },
      body: body && JSON.stringify(body),
    });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      cookies.set(pair.slice(0, pair.indexOf('=')), pair.slice(pair.indexOf('=') + 1));
    }
    return { status: res.status, body: await res.json(), cache: res.headers.get('cache-control') };
  };
}

const admin = client();
const ok = async (promise) => {
  const r = await promise;
  assert.ok(r.status < 300, JSON.stringify(r));
  return r.body;
};
const mcq = { type: 'mcq', text: 'Past of go?', options: ['goed', 'went'], correct: 1, marks: 2 };
const written = { type: 'written', text: 'Write a sentence.', options: [], correct: null, marks: 5 };
const examBody = (extra) => ({
  title: 'Tense', instructions: '', batches: [], openLink: false,
  startsAt: iso(-day), endsAt: iso(day), durationMinutes: 30, negativeMarks: 0, shuffle: false, questions: [mcq, written], ...extra,
});
const schedule = { days: [6, 1, 3], startTime: '17:00', endTime: '18:30' };
let batchA, batchB, rina, karim;

before(async () => {
  mongo = await MongoMemoryServer.create();
  Object.assign(process.env, {
    MONGO_URL: mongo.getUri('test'), JWT_SECRET: 'x'.repeat(32), ADMIN_EMAIL: 'admin@test.local', ADMIN_PASSWORD: 'test-password',
    PIN_EXPORT_KEY: 'ab'.repeat(32),
  });
  // Exercise the same default HTTP handler that Vercel loads.
  const { default: handler, getApp } = await import('../dist/app.js');
  assert.equal(typeof handler, 'function');
  app = await getApp();
  server = createServer(handler).listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}/api`;

  await ok(admin('POST', '/admin/login', { email: 'Admin@test.local', password: 'test-password' }));
  batchA = await ok(admin('POST', '/batches', { name: 'A', schedule }));
  batchB = await ok(admin('POST', '/batches', { name: 'B', schedule }));
  const s = { phone: '', guardianName: '', guardianPhone: '০১৭১২-৩৪৫৬৭৮' };
  rina = await ok(admin('POST', '/students', { ...s, name: 'Rina', batch: batchA._id }));
  karim = await ok(admin('POST', '/students', { ...s, name: 'Karim', batch: batchB._id }));
});
after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await app?.close();
  await mongo?.stop();
});

const login = async (s) => {
  const c = client();
  await ok(c('POST', '/portal/login', { code: String(s.code), pin: s.pin }));
  return c;
};

test('the API handler recognizes the admin login cookie', async () => {
  assert.deepEqual(await ok(admin('GET', '/admin/me')), { email: 'admin@test.local' });
});

test('admin routes refuse visitors and students', async () => {
  const student = await login(rina);
  for (const c of [client(), student]) {
    for (const path of ['/students', '/batches', '/exams', `/students/${rina._id}`, '/admin/me']) {
      assert.equal((await c('GET', path)).status, 401, path);
    }
  }
});

test('phones are stored ready for WhatsApp and bad ones are refused', async () => {
  assert.equal(rina.guardianPhone, '8801712345678');
  const bad = await admin('POST', '/students', { name: 'X', phone: '', guardianName: '', guardianPhone: '12345', batch: batchA._id });
  assert.equal(bad.status, 400);
  const abroad = { name: 'Rina', phone: '', guardianName: '', guardianPhone: '+966501234567', batch: batchA._id };
  assert.equal((await ok(admin('PUT', `/students/${rina._id}`, abroad))).guardianPhone, '966501234567');
});

test('exam assignments follow batch changes and reject missing or duplicate batches', async () => {
  const missing = '000000000000000000000001';
  const body = (...batches) => examBody({ batches });
  assert.equal((await admin('POST', '/exams', body(missing))).status, 400);
  assert.equal((await admin('POST', '/exams', body(batchA._id, batchA._id))).status, 400);
  const exam = await ok(admin('POST', '/exams', body(batchA._id, batchB._id)));
  const path = `/exams/${exam._id}`;
  const a = await login(rina);
  const b = await login(karim);
  const visible = async (student) => (await ok(student('GET', '/portal/me'))).exams.some((e) => e._id === exam._id);
  assert.ok(await visible(a) && await visible(b));
  await ok(admin('PUT', path, body(batchB._id)));
  assert.equal((await admin('PUT', path, body(missing))).status, 400);
  assert.deepEqual((await ok(admin('GET', path))).batches, [batchB._id]);
  assert.equal(await visible(a), false);
  assert.equal(await visible(b), true);
  assert.equal((await a('POST', `/portal${path}/start`, {})).status, 403);
  await ok(admin('DELETE', path));
});

test('exam: batch access, hidden answers, marking, answer key fix', async () => {
  const exam = await ok(admin('POST', '/exams', examBody({ batches: [batchA._id] })));
  const path = `/portal/exams/${exam._id}`;
  assert.equal((await client()('POST', `${path}/start`, {})).status, 401);
  assert.equal((await (await login(karim))('POST', `${path}/start`, {})).status, 403);

  const c = await login(rina);
  assert.equal((await ok(c('GET', path))).questions, null, 'questions stay hidden until the exam is started');
  const started = await ok(c('POST', `${path}/start`, {}));
  assert.ok(started.questions.every((q) => !('correct' in q)), 'the answer key must not reach the student');

  const [q1, q2] = started.questions;
  const answers = [{ question: q1._id, choice: 0 }, { question: q2._id, text: 'I went home.' }];
  assert.equal((await c('PUT', `${path}/answers`, { answers: [{ ...answers[1], marks: 5 }] })).status, 400, 'students cannot mark themselves');
  const done = await ok(c('POST', `${path}/submit`, { answers }));
  assert.deepEqual([done.attempt.score, done.attempt.graded, done.questions], [0, false, null]);
  await ok(c('POST', `${path}/submit`, { answers: [{ question: q1._id, choice: 1 }] }));

  let r = await ok(admin('GET', `/exams/${exam._id}/results`));
  assert.equal(r.attempts[0].score, 0, 'a second submit changes nothing');
  const id = r.attempts[0]._id;
  assert.equal((await admin('PUT', `/attempts/${id}/marks`, { marks: [{ question: q2._id, marks: 6 }] })).status, 400);
  await ok(admin('PUT', `/attempts/${id}/marks`, { marks: [{ question: q2._id, marks: 4.5 }] }));

  const saved = await ok(admin('GET', `/exams/${exam._id}`));
  const edit = (questions) => admin('PUT', `/exams/${exam._id}`, examBody({ batches: [batchA._id], questions }));
  assert.equal((await edit([saved.questions[0]])).status, 409, 'questions cannot be removed after someone started');
  await ok(edit([{ ...saved.questions[0], correct: 0 }, saved.questions[1]]));
  r = await ok(admin('GET', `/exams/${exam._id}/results`));
  assert.deepEqual([r.attempts[0].score, r.attempts[0].graded], [6.5, true], 'fixing the key re-marks and keeps teacher marks');
});

test('open link: guests need a name and phone, once per phone', async () => {
  const exam = await ok(admin('POST', '/exams', examBody({ openLink: true })));
  const path = `/portal/exams/${exam._id}`;
  const guest = client();
  assert.equal((await guest('POST', `${path}/start`, { name: 'Guest' })).status, 403);
  const s = await ok(guest('POST', `${path}/start`, { name: 'Guest', phone: '01812345678' }));
  assert.equal((await client()('POST', `${path}/start`, { name: 'Guest', phone: '+8801812345678' })).status, 409);
  assert.equal((await client()('POST', `${path}/submit`, { answers: [] })).status, 403, 'a stranger cannot submit for the guest');
  const done = await ok(guest('POST', `${path}/submit`, { answers: [{ question: s.questions[0]._id, choice: 1 }] }));
  assert.deepEqual([done.attempt.score, done.attempt.graded], [2, true]);
});

test('time limits: closed windows refuse, expired attempts are marked on saved answers', async () => {
  const early = await ok(admin('POST', '/exams', examBody({ openLink: true, startsAt: iso(day), endsAt: iso(2 * day) })));
  const late = await ok(admin('POST', '/exams', examBody({ openLink: true, startsAt: iso(-2 * day), endsAt: iso(-day) })));
  for (const e of [early, late]) {
    assert.equal((await client()('POST', `/portal/exams/${e._id}/start`, { name: 'G', phone: '01812345678' })).status, 403);
  }

  const exam = await ok(admin('POST', '/exams', examBody({ openLink: true })));
  const path = `/portal/exams/${exam._id}`;
  const guest = client();
  const s = await ok(guest('POST', `${path}/start`, { name: 'G', phone: '01912345678' }));
  await ok(guest('PUT', `${path}/answers`, { answers: [{ question: s.questions[0]._id, choice: 1 }] }));
  const { default: mongoose } = await import('mongoose');
  const db = await mongoose.createConnection(process.env.MONGO_URL).asPromise();
  await db.collection('attempts').updateOne({ guestPhone: '8801912345678' }, { $set: { deadline: new Date(Date.now() - 60_000) } });
  await db.close();
  assert.equal((await guest('PUT', `${path}/answers`, { answers: [] })).status, 403);
  const view = await ok(guest('GET', path));
  assert.ok(view.attempt.submittedAt);
  assert.equal(view.attempt.score, 2);
});

test('attendance is saved, reported, and protects its batch from deletion', async () => {
  const session = await ok(admin('POST', '/sessions', { batch: batchA._id, date: '2026-12-17', time: '16:00', topic: 'Tense' }));
  await ok(admin('PUT', `/sessions/${session._id}/attendance`, { records: [{ student: rina._id, status: 'absent' }] }));
  const report = await ok(admin('GET', `/students/${rina._id}`));
  assert.equal(report.attendance[0].status, 'absent');
  assert.equal(report.exams.length, 1);
  assert.equal((await ok((await login(rina))('GET', '/portal/me'))).attendance.length, 1);
  assert.equal((await admin('DELETE', `/batches/${batchA._id}`)).status, 409);
});

const exportPins = (ids, password = 'test-password', send = admin) => send('POST', '/students/export-pins', { ids, password });

test('PIN exports require admin reauthentication, respect filters and never leak into normal student responses', async () => {
  for (const send of [client(), await login(rina)]) {
    assert.equal((await exportPins([rina._id], 'test-password', send)).status, 401);
  }
  assert.equal((await exportPins([rina._id], 'incorrect')).status, 403);
  assert.equal((await exportPins([])).status, 400);
  const response = await exportPins([rina._id]);
  assert.equal(response.cache, 'private, no-store');
  assert.deepEqual(response.body, { [rina._id]: rina.pin });
  for (const path of ['/students', `/students/${rina._id}`]) {
    assert.doesNotMatch(JSON.stringify(await ok(admin('GET', path))), /"(pin|pinHash|encryptedPin)":/);
  }
});

test('older or damaged PIN records export as unavailable and their logins still work', async () => {
  const students = app.get('StudentModel');
  const record = await students.findById(rina._id).select('+encryptedPin').lean();
  assert.equal(Buffer.from(record.encryptedPin, 'base64').length, 34);
  for (const encryptedPin of [null, Buffer.alloc(34).toString('base64')]) {
    await students.updateOne({ _id: rina._id }, { encryptedPin });
    assert.deepEqual(await ok(exportPins([rina._id])), { [rina._id]: null });
    await login(rina);
  }
  await students.updateOne({ _id: rina._id }, { encryptedPin: record.encryptedPin });
  const { encryptPin, readPin } = await import('../dist/pin-export.js');
  const encrypted = encryptPin('001234', 'original');
  assert.equal(readPin(encrypted, 'original'), '001234');
  assert.equal(readPin(encrypted, 'changed'), null);
});

test('a list of students is added whole or not at all, and each login works', async () => {
  const row = (name, guardianPhone) => ({ name, guardianPhone, guardianName: '', phone: '' });
  const add = (...students) => admin('POST', '/students/bulk', { batch: batchB._id, students });
  const before = (await ok(admin('GET', '/students'))).length;
  for (const [rows, says] of [
    [[row('Asha', '01711111111'), row('Bina', '123')], /row 2 \(Bina\) guardian phone/],
    [[row('Asha', '01711111111'), row('asha', '+8801711111111')], /row 2 .*already/],
    [[row('karim', '01712345678')], /already/],
  ]) {
    const r = await add(...rows);
    assert.equal(r.status, 400);
    assert.match(r.body.message, says);
  }
  assert.equal((await ok(admin('GET', '/students'))).length, before);
  const added = await ok(add(row('Asha', '01711111111'), row('Bina', '01811111111')));
  assert.equal(added[1].code, added[0].code + 1);
  assert.deepEqual(await ok(exportPins(added.map(s => s._id))), Object.fromEntries(added.map(s => [s._id, s.pin])));
  for (const s of added) await login(s);
});

test('a weekly routine makes one session per chosen day and never doubles up', async () => {
  // 2027-01-03 is a Sunday.
  const body = { batch: batchB._id, date: '2027-01-03', until: '2027-01-16', days: [0, 2], time: '17:00', topic: '' };
  assert.deepEqual(await ok(admin('POST', '/sessions/repeat', body)), { added: 4, skipped: 0 });
  assert.deepEqual(await ok(admin('POST', '/sessions/repeat', { ...body, until: '2027-01-17' })), { added: 1, skipped: 4 });
  const list = await ok(admin('GET', '/sessions?from=2027-01-01&to=2027-01-31'));
  assert.deepEqual(list.map((s) => s.date).reverse(), ['2027-01-03', '2027-01-05', '2027-01-10', '2027-01-12', '2027-01-17']);
  assert.equal((await admin('POST', '/sessions/repeat', { ...body, until: '2026-01-01' })).status, 400);
});

test('students who keep missing classes are listed until they attend again', async () => {
  const s = await ok(admin('POST', '/students', { name: 'Nila', phone: '', guardianName: '', guardianPhone: '01911111111', batch: batchB._id }));
  const mark = async (daysAgo, status) => {
    const date = iso(-daysAgo * day).slice(0, 10);
    const session = await ok(admin('POST', '/sessions', { batch: batchB._id, date, time: '10:00', topic: '' }));
    await ok(admin('PUT', `/sessions/${session._id}/attendance`, { records: [{ student: s._id, status }] }));
  };
  const missed = async () => (await ok(admin('GET', '/students/follow-up'))).find((x) => x._id === s._id)?.missed;
  await mark(9, 'absent');
  await mark(8, 'present');
  await mark(7, 'absent');
  assert.equal(await missed(), undefined);
  await mark(6, 'absent');
  assert.equal(await missed(), 2);
  const row = (await ok(admin('GET', '/students'))).find((x) => x._id === s._id);
  assert.deepEqual([row.marked, row.attended], [4, 1]);
  await mark(5, 'late');
  assert.equal(await missed(), undefined);
});

test('negative marking cuts wrong answers only, and shuffled questions keep their order and marks', async () => {
  const questions = Array.from({ length: 12 }, (_, i) => ({ ...mcq, text: `Q${i}` }));
  const exam = await ok(admin('POST', '/exams', examBody({ openLink: true, negativeMarks: 0.33, shuffle: true, questions })));
  const path = `/portal/exams/${exam._id}`;
  const order = (view) => view.questions.map((q) => q.text).join();
  const sit = async (phone, pick) => {
    const c = client();
    const s = await ok(c('POST', `${path}/start`, { name: 'G', phone }));
    assert.equal(order(await ok(c('GET', path))), order(s), 'a reload keeps the order');
    const done = await ok(c('POST', `${path}/submit`, { answers: s.questions.slice(0, pick.length).map((q, i) => ({ question: q._id, choice: pick[i] })) }));
    return [order(s), done.attempt.score];
  };
  const [first, score] = await sit('01511111111', [1, 1, 0]);
  assert.equal(score, 3.67);
  const [second, floor] = await sit('01611111111', [0]);
  assert.equal(floor, 0, 'a total never goes below zero');
  assert.notEqual(first, second);
});

test('repeated wrong PINs are blocked, and a reset PIN replaces the old one', async () => {
  const { pin } = await ok(admin('POST', `/students/${rina._id}/pin`));
  assert.deepEqual(await ok(exportPins([rina._id])), { [rina._id]: pin });
  if (pin !== rina.pin) assert.equal((await client()('POST', '/portal/login', { code: rina.code, pin: rina.pin })).status, 401);
  await login({ code: rina.code, pin });
  const wrong = karim.pin === '000000' ? '000001' : '000000';
  for (let i = 0; i < 10; i++) await client()('POST', '/portal/login', { code: karim.code, pin: wrong });
  assert.equal((await client()('POST', '/portal/login', { code: karim.code, pin: karim.pin })).status, 429);
});

test('deleting a student removes their records', async () => {
  await ok(admin('DELETE', `/students/${rina._id}`));
  const exams = await ok(admin('GET', '/exams'));
  assert.equal(exams.reduce((n, e) => n + e.submitted, 0), 4, 'only the four guest attempts remain');
});

test('batches store the class separately and keep legacy names intact', async () => {
  const details = { name: 'Evening', schedule };
  for (const classLevel of [0, 13, 1.5, null]) {
    assert.equal((await admin('POST', '/batches', { ...details, classLevel })).status, 400);
  }
  const created = await ok(admin('POST', '/batches', { ...details, classLevel: 10 }));
  assert.equal(created.name, details.name);
  assert.equal(created.classLevel, 10);
  const path = `/batches/${created._id}`;
  await ok(admin('PUT', path, { ...details, classLevel: 11 }));
  const list = await ok(admin('GET', '/batches'));
  const updated = list.find((b) => b._id === created._id);
  assert.equal(updated.classLevel, 11);
  assert.equal(updated.name, details.name);
  assert.deepEqual(updated.schedule, details.schedule);
  assert.equal(list.find((b) => b._id === batchA._id).name, 'A');
  await ok(admin('DELETE', path));
});

test('a weekly batch schedule needs distinct weekdays and a valid same-day time range', async () => {
  const path = `/batches/${batchB._id}`;
  for (const invalid of [
    undefined, '', 'Sat at 5 PM', null, [], {}, { ...schedule, days: [] }, { ...schedule, days: [1, 1] },
    { ...schedule, days: [7] }, { ...schedule, days: [1.5] }, { ...schedule, startTime: '17:60' },
    { ...schedule, endTime: '24:00' }, { ...schedule, endTime: '17:00' }, { ...schedule, endTime: '16:00' },
  ]) {
    const body = { name: 'B', schedule: invalid };
    assert.equal((await admin('POST', '/batches', body)).status, 400);
    assert.equal((await admin('PUT', path, body)).status, 400);
  }
  const batches = await ok(admin('GET', '/batches'));
  assert.deepEqual(batches.find((b) => b._id === batchB._id).schedule, schedule);
});

test('an old schedule remains readable until replaced by explicit days and times', async () => {
  const { default: mongoose } = await import('mongoose');
  const db = await mongoose.createConnection(process.env.MONGO_URL).asPromise();
  const old = 'Sat at 5 PM';
  try {
    await db.collection('batches').updateOne({ _id: new mongoose.Types.ObjectId(batchA._id) }, { $set: { schedule: old } });
  } finally {
    await db.close();
  }
  const read = async () => (await ok(admin('GET', '/batches'))).find((b) => b._id === batchA._id);
  assert.equal((await read()).schedule, old);
  await ok(admin('PUT', `/batches/${batchA._id}`, { name: 'A', classLevel: 9, schedule }));
  assert.deepEqual((await read()).schedule, schedule);
});

const blankQuestion = { ...written, type: 'blank', text: 'পানির ___ অবস্থা।', accepted: ['তিন', '৩'], marks: 1 };
const truth = { ...written, type: 'truefalse', text: 'Light travels in straight lines.', correct: 0, marks: 1 };
const matching = {
  ...written,
  type: 'matching',
  text: 'মিল করো',
  prompts: ['A', 'B', 'C', 'D'],
  options: ['One', 'Two', 'Three', 'Four', 'Five', 'Six'],
  matchKey: [2, 3, 5, 1],
  marks: 8,
};
const short = { ...written, type: 'short', marks: 3 };
const long = { ...written, markSplit: '2 + 6', marks: 8 };

test('six-section paper totals 90, resumes partial matches and protects answer keys through closing', async () => {
  const pupil = await ok(
    admin('POST', '/students', {
      name: 'Paper tester',
      batch: batchA._id,
      guardianPhone: '01712345678',
      guardianName: '',
      phone: '',
    }),
  );
  const repeat = (q, n) => Array(n).fill(q);
  const body = examBody({
    batches: [batchA._id],
    shortLimit: 10,
    writtenLimit: 4,
    negativeMarks: 0.5,
    questions: [
      ...repeat({ ...mcq, marks: 1 }, 10),
      ...repeat(blankQuestion, 5),
      ...repeat(truth, 5),
      matching,
      ...repeat(short, 12),
      ...repeat(long, 6),
    ],
  });
  const exam = await ok(admin('POST', '/exams', body));
  const path = '/exams/' + exam._id;
  const c = await login(pupil);
  assert.equal((await ok(c('GET', '/portal/me'))).exams.find((e) => e._id === exam._id).total, 90);
  const start = await ok(c('POST', '/portal' + path + '/start', {}));
  assert.equal(start.total, 90);
  assert.ok(start.questions.every((q) => !('correct' in q || 'accepted' in q || 'matchKey' in q)));
  const id = (i) => start.questions[i]._id;
  const match = { question: id(20), matches: [2, -1, 5, 0] };
  const send = (answers) => c('PUT', '/portal' + path + '/answers', { answers });
  assert.equal((await send([{ ...match, matches: [2, 2] }])).status, 400);
  assert.equal((await send([{ ...match, matches: [6] }])).status, 400);
  assert.equal((await send(Array.from({ length: 11 }, (_, i) => ({ question: id(i + 21), text: 'a' })))).status, 400);
  await ok(send([match]));
  const resume = await ok(c('GET', '/portal' + path));
  assert.deepEqual(resume.attempt.answers[0].matches, match.matches);
  assert.equal(
    (
      await c('POST', '/portal' + path + '/submit', {
        answers: Array.from({ length: 5 }, (_, i) => ({ question: id(i + 33), text: 'a' })),
      })
    ).status,
    400,
  );
  const answers = [
    match,
    { question: id(0), choice: 1 },
    { question: id(10), text: ' 3 ' },
    { question: id(11), text: 'তিন' },
    { question: id(15), choice: 0 },
    { question: id(16), choice: 1 },
    { question: id(21), text: 'short' },
    { question: id(33), text: 'long' },
  ];
  const submitted = await ok(c('POST', '/portal' + path + '/submit', { answers }));
  assert.equal(submitted.questions, null);
  assert.deepEqual(submitted.attempt.answers, []);
  const results = await ok(admin('GET', path + '/results'));
  assert.equal(results.total, 90);
  const [a] = results.attempts;
  assert.equal(a.graded, false);
  assert.equal(a.score, 8);
  assert.equal(a.answers[20].marks, 4);
  await ok(
    admin('PUT', '/attempts/' + a._id + '/marks', {
      marks: [
        { question: id(21), marks: 2 },
        { question: id(33), marks: 7 },
      ],
    }),
  );
  const edit = { ...body, questions: exam.questions, endsAt: iso(-1000) };
  assert.equal((await admin('PUT', path, { ...edit, shortLimit: 9 })).status, 409);
  edit.questions[10].accepted = ['তিন'];
  await ok(admin('PUT', path, edit));
  const result = await ok(c('GET', '/portal' + path));
  assert.equal(result.attempt.graded, true);
  assert.equal(result.attempt.score, 16);
  assert.deepEqual(result.questions[20].matchKey, matching.matchKey);
  assert.deepEqual(result.questions[10].accepted, ['তিন']);
  assert.equal((await ok(admin('GET', '/students/' + pupil._id))).exams.find((e) => e.examId === exam._id).total, 90);
});

test('reject invalid keys, inconsistent optional marks, and invalid mark splits', async () => {
  for (const questions of [
    [{ ...blankQuestion, accepted: [' '] }],
    [{ ...truth, correct: 2 }],
    [{ ...matching, matchKey: [0, 1, 2, 2] }],
    [{ ...long, markSplit: '2 + 5' }],
  ]) {
    assert.equal((await admin('POST', '/exams', examBody({ questions }))).status, 400);
  }
  assert.equal(
    (await admin('POST', '/exams', examBody({ questions: [short, { ...short, marks: 4 }], shortLimit: 1 }))).status,
    400,
  );
});
