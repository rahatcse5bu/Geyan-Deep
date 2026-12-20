import type { Question } from './types';

export function setupIssue(title: string, opens: string, closes: string, duration: string, penalty: string) {
  if (!title.trim()) return 'Enter an exam title.';
  if (!opens || !closes) return 'Choose opening and closing times.';
  if (!(new Date(opens) < new Date(closes))) return 'Choose a closing time after the opening time.';
  if (!Number.isInteger(+duration) || +duration < 1 || +duration > 600) return 'Set a time limit of 1 to 600 whole minutes.';
  if (!penalty || !(+penalty >= 0 && +penalty <= 100) || Number((+penalty).toFixed(2)) !== +penalty)
    return 'Enter a deduction from 0 to 100 with up to two decimal places.';
  return '';
}

// Check every row, including the questions that aren't mounted in the mobile editor.
export function questionIssue(q: Question): string {
  if (!q.text.trim()) return 'Enter the question text.';
  if (q.text.length > 5000) return 'Shorten the question to 5,000 characters.';
  if (!(q.marks >= 0.25 && q.marks <= 1000 && Number.isInteger(q.marks * 4))) return 'Use 0.25 to 1,000 marks in steps of 0.25.';
  if (q.type === 'short' || q.type === 'written') {
    if (q.markSplit?.trim()) {
      const parts = q.markSplit.replace(/[০-৯]/g, d => String(d.charCodeAt(0) - 0x09e6)).split('+').map(Number);
      if (parts.length < 2 || parts.some(n => !(n > 0)) || Math.abs(parts.reduce((a,b) => a + b, 0) - q.marks) > 0.00001)
        return `Part marks must add up to ${q.marks}.`;
    }
    return '';
  }
  if (q.type === 'blank') {
    if (!q.accepted?.some(a => a.trim())) return 'Enter an accepted answer.';
    if (q.accepted.length > 20 || q.accepted.some(a => a.length > 500)) return 'Use up to 20 answers of 500 characters each.';
    return '';
  }
  const options = q.options.map(o => o.trim());
  if (options.length < 2 || options.some(o => !o)) return 'Fill in each choice or remove unused ones.';
  if (q.options.some(o => o.length > 1000)) return 'Shorten each choice to 1,000 characters.';
  if (q.type === 'matching') {
    if (new Set(options).size !== options.length) return 'Use distinct right-side choices.';
    if (!q.prompts?.length || q.prompts.some(p => !p.trim())) return 'Fill in each left-side prompt.';
    if (q.matchKey?.length !== q.prompts.length || new Set(q.matchKey).size !== q.prompts.length ||
        q.matchKey.some(n => n < 0 || n >= options.length)) return 'Choose a different match for each prompt.';
    return '';
  }
  return q.correct == null || !options[q.correct] ? 'Select the correct answer.' : '';
}
