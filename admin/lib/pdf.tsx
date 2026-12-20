'use client';

import { useState } from 'react';
import type { TDocumentDefinitions } from 'pdfmake/interfaces';
import { Icon } from './icons';

export type Report = {
  title: string;
  subtitle: string;
  summary: string;
  landscape?: boolean;
  // Fixed widths keep unbroken names from widening the table past the page edge.
  columns: [label: string, width: number][];
  rows: (string | number)[][];
};

const ink = '#133742';
const teal = '#006c65';
const muted = '#526b71';
const school = 'জ্ঞানদীপ ইংরেজি কোচিং সেন্টার';

// Keep names and titles to a single whitespace-separated paragraph, including pasted content.
const clean = (value: string | number) => String(value).replace(/\s+/g, ' ').trim();

function documentFor(report: Report): TDocumentDefinitions {
  const { title, subtitle, summary, columns, rows } = report;
  const date = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  return {
    info: { title: `${title} - ${subtitle}`, author: school },
    pageSize: 'A4',
    pageOrientation: report.landscape ? 'landscape' : 'portrait',
    pageMargins: [32, 58, 32, 44],
    defaultStyle: { font: 'Hind', fontSize: 10, color: ink },
    header: {
      margin: [32, 22, 32, 0],
      columns: [
        { text: school, bold: true, fontSize: 14, color: teal },
        { text: date, alignment: 'right', color: muted, marginTop: 3 },
      ],
    },
    footer: (page, total) => ({
      margin: [32, 12, 32, 0],
      columns: [{ text: title }, { text: `Page ${page} of ${total}`, alignment: 'right' }],
      fontSize: 9, color: muted,
    }),
    content: [
      { text: title, bold: true, fontSize: 20 },
      { text: clean(subtitle), fontSize: 13, color: teal, marginBottom: 3 },
      { text: summary, color: muted, marginBottom: 14 },
      {
        table: {
          headerRows: 1, dontBreakRows: true, keepWithHeaderRows: 1,
          widths: columns.map(([, width]) => width),
          body: [
            columns.map(([text]) => ({ text, bold: true, color: '#ffffff' })),
            ...rows.map((row) => row.map((cell) => clean(cell) || '—')),
          ],
        },
        layout: {
          fillColor: (index) => index === 0 ? teal : index % 2 ? '#f0f7f5' : '#ffffff',
          hLineWidth: () => 0, vLineWidth: () => 0,
          paddingLeft: () => 6, paddingRight: () => 6,
          paddingTop: () => 5, paddingBottom: () => 5,
        },
      },
    ],
  };
}

export async function downloadPdf(report: Report) {
  // Load the PDF engine and the two local font files only when exporting.
  const { default: pdf } = await import('pdfmake/build/pdfmake');
  pdf.setFonts({
    Hind: {
      normal: `${window.location.origin}/fonts/HindSiliguri-Regular.ttf`,
      bold: `${window.location.origin}/fonts/HindSiliguri-SemiBold.ttf`,
    },
  });
  const name = clean(`${report.title} - ${report.subtitle}`).replace(/[\\/:*?"<>|]/g, ' ').slice(0, 80);
  await pdf.createPdf(documentFor(report)).download(`${name}.pdf`);
}

export function PdfButton({ getReport, disabled, label = 'Download PDF' }: {
  getReport: () => Report;
  disabled?: boolean;
  label?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function download() {
    setBusy(true);
    setFailed(false);
    try {
      await downloadPdf(getReport());
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="btn btn-main" disabled={disabled || busy} aria-busy={busy} onClick={download}>
        <Icon name="download" /> {busy ? 'Preparing PDF…' : label}
      </button>
      {failed && <p role="alert" className="error basis-full">Could not create the PDF. Check your connection and try again.</p>}
    </>
  );
}
