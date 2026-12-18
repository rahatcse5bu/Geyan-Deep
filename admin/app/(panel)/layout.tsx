'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { Icon, type IconName } from '@/lib/icons';
import { ask, Overlays, unsaved } from '@/lib/overlays';

const LINKS: [string, string, IconName][] = [
  ['/', 'Today', 'today'],
  ['/students', 'Students', 'students'],
  ['/batches', 'Batches', 'batches'],
  ['/sessions', 'Sessions', 'sessions'],
  ['/exams', 'Exams', 'exams'],
];

export default function Panel({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();

  const logout = () => ask({
    title: 'Log out?', action: 'Log out',
    run: async () => {
      await api('/admin/logout', 'POST');
      window.location.assign('/login');
    },
  });

  return (
    <div className="md:flex">
      <a href="#content" className="btn sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-40">Skip to content</a>
      <header className="flex items-center justify-between bg-plum px-4 py-3 text-white md:hidden">
        <Brand />
        <button className="flex size-11 items-center justify-center rounded-md hover:bg-white/15" aria-label="Log out" onClick={logout}><Icon name="logout" /></button>
      </header>
      {/* A bar along the bottom on phones, within thumb reach; a column on the left on wider screens. */}
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 flex border-t border-white/10 bg-plum pb-[env(safe-area-inset-bottom)] text-white md:sticky md:top-0 md:h-dvh md:w-48 lg:w-60 md:overflow-y-auto md:shrink-0 md:flex-col md:gap-2 md:p-4">
        <div className="mb-4 hidden border-b border-white/15 px-2 pt-3 pb-7 md:block"><Brand /></div>
        {LINKS.map(([href, label, icon]) => {
          const active = href === '/' ? path === '/' : path.startsWith(href);
          return (
            <Link
              key={href} href={href} aria-current={active ? 'page' : undefined}
              onNavigate={(e) => {
                if (!unsaved.current) return;
                e.preventDefault();
                ask({ title: 'Leave without saving?', body: 'The changes on this page will be lost.', action: 'Leave', danger: true, run: () => router.push(href) });
              }}
              className={`flex min-h-16 flex-1 flex-col items-center justify-center gap-0.5 text-[.8125rem] font-semibold md:min-h-12 md:flex-none md:flex-row md:justify-start md:gap-3 md:rounded-xl md:px-3 md:text-base ${active ? 'bg-mist text-navy' : 'text-white/85 hover:bg-white/10 hover:text-white'}`}
            >
              <Icon name={icon} /> {label}
            </Link>
          );
        })}
        <button className="hidden min-h-11 items-center gap-3 rounded-md px-3 font-medium hover:bg-white/15 md:mt-auto md:flex" onClick={logout}>
          <Icon name="logout" /> Log out
        </button>
      </nav>
      <div id="content" tabIndex={-1} className="min-w-0 grow outline-none">{children}</div>
      <Overlays />
    </div>
  );
}

const Brand = () => (
  <span className="flex items-center gap-2 text-2xl font-bold">
    <span className="shrink-0 rounded-xl bg-white p-1"><Image unoptimized src="/lamp.png" alt="" width={34} height={34} /></span>
    <span className="leading-none"><span lang="bn">জ্ঞানদীপ</span><span className="mt-1 block text-xs font-medium tracking-[0.15em] text-white/80 uppercase">Admin</span></span>
  </span>
);
