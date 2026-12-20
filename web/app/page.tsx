'use client';

import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { Brand } from '@/lib/brand';
import { LoginForm } from '@/lib/login';
import { Icon } from '@/lib/ui';

const phone = 'tel:+8801650077319';
const whatsapp = 'https://wa.me/8801650077319';

export default function Home() {
  const router = useRouter();
  return (
    <div className="welcome flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-7xl items-center justify-between gap-2 px-3 py-3 sm:px-6 sm:py-5 lg:px-10 lg:py-7">
        <Brand />
        <address className="flex items-center gap-2 font-semibold not-italic sm:gap-6">
          <a className="btn-quiet px-3 sm:text-lg" href={phone} aria-label="কল করুন ০১৬৫০০৭৭৩১৯">
            <Icon name="phone" /><span className="hidden sm:inline">০১৬৫০০৭৭৩১৯</span>
          </a>
          <a className="btn rounded-full border-navy/30 bg-transparent px-3 text-navy shadow-none sm:px-5" href={whatsapp} aria-label="হোয়াটসঅ্যাপে লিখুন">
            <Icon name="message" className="size-5" /><span className="hidden sm:inline">হোয়াটসঅ্যাপ</span>
          </a>
        </address>
      </header>
      <main className="mx-auto grid w-full max-w-[1192px] grow content-center items-center justify-items-center gap-5 px-4 pt-2 pb-10 sm:px-10 md:grid-cols-[1.1fr_1fr] md:gap-8 lg:gap-20 lg:pb-16">
        <div className="w-full text-center">
          <Image src="/study.svg" width={600} height={375} alt="" unoptimized preload className="mx-auto w-[min(12rem,22dvh)] sm:w-60 md:w-full" />
          <h1 className="mt-3 text-3xl leading-tight font-extrabold sm:text-4xl lg:text-5xl xl:text-[3.4rem]">
            <span className="relative inline-block text-navy">জ্ঞানদীপে
              <svg aria-hidden viewBox="0 0 200 14" className="absolute -bottom-1 left-0 w-full fill-gold">
                <path d="M2 11Q80-7 198 8Q86 5 3 14Z" />
              </svg>
            </span> স্বাগতম!
          </h1>
          <ul className="mt-6 hidden flex-wrap justify-center gap-x-5 gap-y-2 font-medium md:flex lg:gap-7 lg:text-xl">
            <li><Icon name="paper" className="inline size-6 text-navy" /> অনলাইন পরীক্ষা</li>
            <li><Icon name="chart" className="inline size-6 text-navy" /> ফলাফল</li>
            <li><Icon name="calendar" className="inline size-6 text-navy" /> হাজিরা</li>
          </ul>
        </div>
        <section className="signin max-w-[468px] pb-4 sm:pb-6 md:p-6 lg:p-10 lg:pb-6">
          <div className="mb-5 hidden size-14 items-center justify-center rounded-2xl bg-mist text-navy md:flex"><Icon name="cap" className="size-8" /></div>
          <h2 className="text-[1.75rem] leading-tight font-bold sm:text-[2rem]">শিক্ষার্থী লগইন</h2>
          <p className="mt-1 mb-4 text-base text-muted sm:mt-2 sm:mb-6 sm:text-lg">আইডি ও পিন দিয়ে প্রবেশ করুন।</p>
          <LoginForm onDone={() => router.replace('/dashboard')} />
          <details className="mt-5 border-t border-line pt-3 text-center text-base">
            <summary className="inline-flex min-h-11 items-center gap-2 font-semibold text-navy hover:underline"><Icon name="help" /> আইডি বা পিন ভুলে গেছেন?</summary>
            <p>নতুন পিন বা আইডির জন্য কোচিং সেন্টারে যোগাযোগ করুন।</p>
            <div className="mt-2 flex flex-wrap justify-center gap-2">
              <a className="btn" href={phone}>কল করুন</a>
              <a className="btn" href={whatsapp}>হোয়াটসঅ্যাপে লিখুন</a>
            </div>
          </details>
        </section>
      </main>
      <footer className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-center gap-x-8 gap-y-1 px-5 py-5 text-base text-muted sm:justify-between sm:px-10 sm:py-7">
        <p>© জ্ঞানদীপ ইংরেজি কোচিং সেন্টার</p>
        <p className="flex items-center gap-1.5"><Icon name="location" className="size-4" /> কাউনিয়া হাউজিং, বরিশাল</p>
      </footer>
    </div>
  );
}
