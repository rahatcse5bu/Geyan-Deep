import type { Metadata } from 'next';
import { Anek_Bangla } from 'next/font/google';
import './globals.css';

const anek = Anek_Bangla({ subsets: ['bengali', 'latin'], variable: '--font-anek' });

export const metadata: Metadata = { title: 'জ্ঞানদীপ Admin', robots: { index: false } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={anek.variable}>
      <body>{children}</body>
    </html>
  );
}
