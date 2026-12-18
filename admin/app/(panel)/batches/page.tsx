'use client';

import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Icon } from '@/lib/icons';
import { Notice } from '@/lib/notice';
import { toast } from '@/lib/overlays';
import { batchLabel, classLevels } from '@/lib/batch';
import type { Batch } from '@/lib/types';
import { DeleteButton, Empty, Field, FormDialog, Loading, Page, Quiet, Search, Share, useApi } from '@/lib/ui';

export default function Batches() {
  const { data, error, reload } = useApi<Batch[]>('/batches');
  const [editing, setEditing] = useState<Partial<Batch> | null>(null);
  const [notice, setNotice] = useState<Batch | null>(null);
  const [search, setSearch] = useState('');
  const shown = data?.filter((b) => `${batchLabel(b)} ${b.schedule}`.toLowerCase().includes(search.trim().toLowerCase()));
  const add = <button className="btn btn-main" onClick={() => setEditing({})}><Icon name="plus" /> Add batch</button>;
  return (
    <Page title="Batches" note={data?.length ? `${data.length} class groups` : undefined} action={!!data?.length && add}>
      {!!data?.length && <div className="mb-5 max-w-md"><Search label="Search class, batch or schedule" value={search} onChange={setSearch} /></div>}
      {!data ? <Loading error={error} /> : !data.length ? (
        <Empty title="No batches yet"><p>Choose a class and give the batch a name, such as “Evening”.</p>{add}</Empty>
      ) : !shown?.length ? <Empty title="No batches match"><button className="btn" onClick={() => setSearch('')}>Clear search</button></Empty> : (
        <ul className="records">
          {shown.map((b) => (
            <li key={b._id}>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                <div className="grow basis-56">
                  <p className="text-xl leading-snug font-bold">{batchLabel(b)}</p>
                  <p className="text-muted">{b.schedule}</p>
                </div>
                <div>
                  <p className="text-sm">Attendance</p>
                  {b.marked ? <Share part={b.attended} whole={b.marked} low={75} /> : <p>Not taken yet</p>}
                </div>
                <Link className="btn" href={`/students?batch=${b._id}`}><Icon name="students" /> {b.studentCount} {b.studentCount === 1 ? 'student' : 'students'}</Link>
              </div>
              <div className="flex flex-wrap gap-x-2">
                <Quiet icon="message" disabled={!b.studentCount} onClick={() => setNotice(b)}>Message guardians</Quiet>
                <Quiet icon="edit" onClick={() => setEditing(b)}>Edit</Quiet>
                <DeleteButton path={`/batches/${b._id}`} title={`Delete batch “${batchLabel(b)}”?`} done="Batch deleted" onDone={reload} />
              </div>
            </li>
          ))}
        </ul>
      )}
      {notice && <Notice batch={notice} onClose={() => setNotice(null)} />}
      {editing && (
        <FormDialog
          title={editing._id ? 'Edit batch' : 'Add batch'} save={editing._id ? 'Save changes' : 'Add batch'} onClose={() => setEditing(null)}
          onSave={async (v) => {
            const body = { ...v, classLevel: Number(v.classLevel) };
            await (editing._id ? api(`/batches/${editing._id}`, 'PUT', body) : api('/batches', 'POST', body));
            await reload();
            toast(editing._id ? 'Changes saved' : 'Batch added');
          }}
        >
          <Field label="Class">
            <select name="classLevel" className="field" defaultValue={editing.classLevel ?? ''} required>
              <option value="" disabled>Choose a class</option>
              {classLevels.map((level) => <option key={level} value={level}>Class {level}</option>)}
            </select>
          </Field>
          <Field label="Batch name"><input name="name" className="field" defaultValue={editing.name} placeholder="e.g. Evening" maxLength={100} required /></Field>
          <Field label="Schedule (optional)"><input name="schedule" className="field" defaultValue={editing.schedule} placeholder="Sat, Mon, Wed at 5 PM" maxLength={200} /></Field>
        </FormDialog>
      )}
    </Page>
  );
}
