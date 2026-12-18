/** Saves rows as a file Excel opens correctly, Bangla included. */
export function downloadCsv(name: string, rows: (string | number)[][]) {
  const cell = (value: string | number) => {
    // Names can come from strangers (open exam links), and Excel runs text starting with these as a formula.
    const text = typeof value === 'string' && /^[=+\-@\t\r]/.test(value) ? `'${value}` : String(value);
    return `"${text.replaceAll('"', '""')}"`;
  };
  const blob = new Blob([`﻿${rows.map((r) => r.map(cell).join(',')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `${name.replace(/[\\/:*?"<>|]/g, ' ')}.csv` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
