'use client';

import { useState } from 'react';
import { api } from './api';
import { batchLabel } from './batch';
import { downloadCsv } from './csv';
import { Icon } from './icons';
import { loginMessage } from './messages';
import { Dialog, toast } from './overlays';
import { parseStudents } from './paste';
import type { Batch, Login, Student } from './types';
import { Field, FormDialog, Loading, useApi } from './ui';
import { SendMany, WhatsApp, type Letter } from './whatsapp';

export const showPhone = (phone = '') => (phone.startsWith('880') ? phone.slice(2) : phone && `+${phone}`);

const NoBatch = ({ onClose }: { onClose: () => void }) => (
  <Dialog title="Add a batch first" onClose={onClose}>
    <p className="mb-4">Every student belongs to a batch, and there are none yet.</p>
    <a className="btn btn-main" href="/batches">Go to batches</a>
  </Dialog>
);

const BatchSelect = ({ batches, value }: { batches: Batch[]; value?: string }) => (
  <Field label="Batch">
    <select name="batch" className="field" defaultValue={value ?? ''} required>
      <option value="" disabled>Choose a batch</option>
      {batches.map((b) => <option key={b._id} value={b._id}>{batchLabel(b)}</option>)}
    </select>
  </Field>
);

export function StudentForm({ student, batch, onClose, onSaved }: {
  student?: Student; batch?: string; onClose: () => void; onSaved: (created?: Login) => void;
}) {
  const { data: batches, error } = useApi<Batch[]>('/batches');
  if (!batches) return <Dialog title="Student" onClose={onClose}><Loading error={error} /></Dialog>;
  if (!batches.length) return <NoBatch onClose={onClose} />;
  return (
    <FormDialog
      title={student ? 'Edit student' : 'Add student'} save={student ? 'Save changes' : 'Add student'} onClose={onClose}
      onSave={async (v) => {
        if (student) {
          await api(`/students/${student._id}`, 'PUT', v);
          toast('Changes saved');
          onSaved();
        } else onSaved(await api<Login>('/students', 'POST', v));
      }}
    >
      <Field label="Student name"><input name="name" className="field" defaultValue={student?.name} maxLength={100} required /></Field>
      <BatchSelect batches={batches} value={student?.batch?._id ?? batch} />
      <Field label="Guardian name (optional)"><input name="guardianName" className="field" defaultValue={student?.guardianName} maxLength={100} /></Field>
      <Field label="Guardian WhatsApp number" hint="01XXXXXXXXX, or +country code for a guardian abroad">
        <input name="guardianPhone" type="tel" className="field" defaultValue={showPhone(student?.guardianPhone)} required />
      </Field>
      <Field label="Student phone (optional)"><input name="phone" type="tel" className="field" defaultValue={showPhone(student?.phone)} /></Field>
    </FormDialog>
  );
}

export function PasteStudents({ batch, onClose, onSaved }: { batch?: string; onClose: () => void; onSaved: (created: Login[]) => void }) {
  const { data: batches, error } = useApi<Batch[]>('/batches');
  const [text, setText] = useState('');
  const rows = parseStudents(text);
  if (!batches) return <Dialog title="Add from Excel" onClose={onClose}><Loading error={error} /></Dialog>;
  if (!batches.length) return <NoBatch onClose={onClose} />;
  return (
    <FormDialog
      title="Add students from Excel" save={rows.length ? `Add ${rows.length} students` : 'Add students'} wide onClose={onClose}
      onSave={async (v) => {
        if (!rows.length) throw new Error('Paste at least one student');
        onSaved(await api<Login[]>('/students/bulk', 'POST', { batch: v.batch, students: rows }));
      }}
    >
      <BatchSelect batches={batches} value={batch} />
      <Field label="Students, one per line" hint="Columns in this order: name, guardian phone, guardian name, student phone. The last two can be empty.">
        <textarea
          className="field whitespace-pre" rows={6} spellCheck={false} required value={text} onChange={(e) => setText(e.target.value)}
          placeholder={'Rina Akter, 01712345678, Abdul Karim\nHasan Ali, 01812345678'}
        />
      </Field>
      {!!rows.length && (
        <div className="max-h-56 overflow-auto rounded-md border border-line">
          <table className="w-full text-left">
            <caption className="sr-only">Students that will be added</caption>
            <thead className="sticky top-0 bg-mist"><tr>{['Row', 'Name', 'Guardian phone', 'Guardian', 'Student phone'].map((h) => <th key={h} scope="col" className="px-3 py-2 font-semibold whitespace-nowrap">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">
              {rows.map((r, i) => (
                <tr key={i}>
                  <td className="px-3 py-2 tabular-nums">{i + 1}</td>
                  <td className="px-3 py-2">{r.name || <strong className="text-lamp">Missing</strong>}</td>
                  <td className="px-3 py-2 tabular-nums">{r.guardianPhone || <strong className="text-lamp">Missing</strong>}</td>
                  <td className="px-3 py-2">{r.guardianName}</td>
                  <td className="px-3 py-2 tabular-nums">{r.phone}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </FormDialog>
  );
}

const loginLetter = (l: Login): Letter => ({ id: `login:${l._id}:${l.pin}`, name: l.name, phone: l.guardianPhone, text: loginMessage(l, l.pin) });

/** New PINs, for one student or a whole class. They exist only here, so the box stays until Done is pressed. */
export function LoginDetails({ logins, onClose }: { logins: Login[]; onClose: () => void }) {
  const [only] = logins;
  const many = logins.length > 1;
  return (
    <Dialog title={many ? `${logins.length} students added` : `Login for ${only.name}`} keep wide={many} onClose={onClose}>
      {many ? (
        <ul className="max-h-64 divide-y divide-line overflow-y-auto rounded-md border border-line">
          {logins.map((l) => (
            <li key={l._id} className="flex flex-wrap justify-between gap-x-4 px-3 py-2"><strong>{l.name}</strong><span className="tabular-nums">ID {l.code}, PIN {l.pin}</span></li>
          ))}
        </ul>
      ) : (
        <dl className="grid grid-cols-[auto_1fr] gap-x-5 rounded-lg bg-mist p-4 text-2xl tabular-nums">
          <dt>ID</dt><dd className="font-bold">{only.code}</dd>
          <dt>PIN</dt><dd className="font-bold">{only.pin}</dd>
        </dl>
      )}
      <p className="my-4">Send or save the {many ? 'PINs' : 'PIN'} now. {many ? 'They are' : 'It is'} not shown again, but you can make a new one for a student any time.</p>
      <div className="flex flex-wrap justify-end gap-2">
        {many ? (
          <>
            <button
              type="button" className="btn"
              onClick={() => downloadCsv('Student logins', [['Name', 'ID', 'PIN', 'Guardian phone'], ...logins.map((l) => [l.name, l.code, l.pin, showPhone(l.guardianPhone)])])}
            >
              <Icon name="download" /> Save as file
            </button>
            <SendMany label="Send on WhatsApp" title="Send logins" letters={logins.map(loginLetter)} main />
          </>
        ) : <WhatsApp letter={loginLetter(only)} label="Send on WhatsApp" main />}
        <button type="button" className="btn" onClick={onClose}>Done</button>
      </div>
    </Dialog>
  );
}
