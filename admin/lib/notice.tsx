'use client';

import { useState } from 'react';
import { batchLabel } from './batch';
import { noticeMessage } from './messages';
import { Dialog } from './overlays';
import type { BatchRef, Student } from './types';
import { Field, Loading, useApi } from './ui';
import { SendQueue } from './whatsapp';

const READY = [
  ['Class cancelled', 'আগামীকাল ক্লাস হবে না। পরবর্তী ক্লাসের সময় জানিয়ে দেওয়া হবে।'],
  ['Exam reminder', 'আগামী ক্লাসে পরীক্ষা হবে। অনুগ্রহ করে প্রস্তুতি নিশ্চিত করুন।'],
  ['Fee reminder', 'চলতি মাসের বেতন পরিশোধ করার জন্য অনুরোধ করা হলো।'],
] as const;

/** One message, written once, to the guardians of a batch (or of everyone). */
export function Notice({ batch, matches, onClose }: { matches?: string[]; batch?: BatchRef; onClose: () => void }) {
  const { data, error } = useApi<Student[]>('/students');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const to = data?.filter((s) => (!batch || s.batch?._id === batch._id) && (!matches || matches.includes(s._id)));
  const title = matches ? 'Message matching guardians' : batch ? `Message guardians of ${batchLabel(batch)}` : 'Message all guardians';
  if (sending && to) {
    const message = noticeMessage(text);
    return (
      <SendQueue title={title} letters={to.map((s) => ({ id: `notice:${s._id}:${message}`, name: s.name, phone: s.guardianPhone, text: message }))} onClose={onClose} />
    );
  }
  return (
    <Dialog title={title} wide onClose={onClose}>
      {!to ? <Loading error={error} /> : !to.length ? <p>There are no students here yet.</p> : (
        <form onSubmit={(e) => { e.preventDefault(); setSending(true); }}>
          <p className="mb-3 text-muted">{to.length} {to.length === 1 ? 'recipient' : 'recipients'} · {to.slice(0, 3).map((s) => s.name).join(', ')}{to.length > 3 && '…'}</p>
          <div className="mb-3 flex flex-wrap gap-2">
            {READY.map(([label, words]) => <button key={label} type="button" className="btn" onClick={() => setText(words)}>{label}</button>)}
          </div>
          <Field label="Message" hint="We add the greeting, coaching center name, phone number and website for you.">
            <textarea lang="bn" className="field" rows={4} maxLength={1000} required value={text} onChange={(e) => setText(e.target.value)} />
          </Field>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className="btn" onClick={onClose}>Cancel</button>
            <button className="btn btn-leaf" disabled={!text.trim()}>Review {to.length} {to.length === 1 ? 'message' : 'messages'}</button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
