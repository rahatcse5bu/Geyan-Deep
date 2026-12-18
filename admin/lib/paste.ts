import type { Question } from './types';

export type StudentRow = { name: string; guardianPhone: string; guardianName: string; phone: string };

export const ascii = (text: string) => text.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6));
/** Excel drops the first 0 of a phone number. */
const phone = (cell = '') => ascii(cell).trim().replace(/^(?=1[3-9]\d{8}$)/, '0');

/** Cells copied from Excel or Google Sheets (tabs), or typed with commas: name, guardian phone, guardian name, student phone. */
export function parseStudents(text: string): StudentRow[] {
  const rows = text.split(/\r?\n/).filter((line) => line.trim()).map((line) => line.split(line.includes('\t') ? '\t' : ',').map((c) => c.trim()));
  // A heading row has words where the phone number should be.
  if (rows.length && rows[0][1] && !/\d/.test(ascii(rows[0][1]))) rows.shift();
  return rows.map(([name = '', guardian, guardianName = '', own]) => ({ name, guardianPhone: phone(guardian), guardianName, phone: phone(own) }));
}

const LETTERS = 'কখগঘঙচছজ';
const LETTER = `[a-h${LETTERS}]`;
const position = (letter: string) => (LETTERS.includes(letter) ? LETTERS.indexOf(letter) : letter.toLowerCase().charCodeAt(0) - 97);
const NUMBERED = /^(?:(?:q|question|প্রশ্ন)\s*)?[\d০-৯]+\s*[.)।:]\s*(.*)$/i;
const OPTION = new RegExp(`^\\(?(${LETTER})[.)]\\s*(.+)$`, 'i');
const ANSWER = /^(?:correct answer|answer|ans|সঠিক উত্তর|উত্তর)\s*[:.\-–=]\s*(.+)$/i;

/**
 * Questions copied from Word or typed plainly:
 *   1. He ___ to school.
 *   a) go   b) goes        (one line or several; ক) খ) গ) ঘ) also work)
 *   Answer: b
 * A question without options becomes a written one. A missing answer is left for the teacher to pick.
 */
export function parseQuestions(text: string): Question[] {
  const found: (Question & { letters: number[] })[] = [];
  let gap = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      gap = true;
      continue;
    }
    const last = found.at(-1);
    const parts = OPTION.test(line) ? line.split(new RegExp(`\\s+(?=\\(?${LETTER}\\)\\s*\\S)`, 'i')) : [];
    const answer = ANSWER.exec(line);
    const numbered = NUMBERED.exec(line);
    if (last && parts.length) {
      for (const part of parts) {
        const [, letter, option] = OPTION.exec(part)!;
        last.letters.push(position(letter));
        last.options.push(option.trim());
      }
    } else if (last && answer) {
      const given = answer[1].trim();
      const letter = new RegExp(`^\\(?(${LETTER})[.)]*(?:\\s|$)`, 'i').exec(given);
      const index = letter ? last.letters.indexOf(position(letter[1])) : last.options.findIndex((o) => o.toLowerCase() === given.toLowerCase());
      last.correct = index < 0 ? null : index;
    } else if (numbered || !last || (gap && last.options.length)) {
      found.push({ type: 'written', text: numbered ? numbered[1] : line, options: [], correct: null, marks: 5, letters: [] });
    } else if (last.options.length) last.options[last.options.length - 1] += ` ${line}`;
    else last.text += `${last.text && '\n'}${line}`;
    gap = false;
  }
  return found.map(({ letters, ...q }) =>
    q.options.length ? { ...q, type: 'mcq', marks: 1, options: (q.options.length === 1 ? [...q.options, ''] : q.options).slice(0, 8) } : q);
}
