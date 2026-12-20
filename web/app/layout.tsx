import type { Metadata, Viewport } from 'next';
import { Anek_Bangla } from 'next/font/google';
import './globals.css';

const anek = Anek_Bangla({ subsets: ['bengali', 'latin'], variable: '--font-anek' });

export const viewport: Viewport = { interactiveWidget: 'resizes-content' };
export const metadata: Metadata = {
  title: 'জ্ঞানদীপ ইংরেজি কোচিং সেন্টার',
  description: 'কাউনিয়া হাউজিং, বরিশাল। পরীক্ষা দিন, ফলাফল ও হাজিরা দেখুন।',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="bn" className={anek.variable}>
      <body className="text-lg leading-relaxed">{children}</body>
    </html>
  );
}
