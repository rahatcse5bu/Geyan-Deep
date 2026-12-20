import Image from 'next/image';

export function Brand() {
  return (
    <span className="inline-flex items-center gap-1.5 text-left whitespace-nowrap min-[375px]:gap-2.5">
      <Image unoptimized src="/lamp.png" alt="" width={52} height={52} className="size-9 shrink-0 mix-blend-multiply min-[375px]:size-11 sm:size-14" />
      <span>
        <strong className="block text-2xl leading-none font-extrabold min-[375px]:text-3xl sm:text-4xl">জ্ঞানদীপ</strong>
        <span className="block text-sm leading-tight font-medium text-muted sm:text-base">ইংরেজি কোচিং সেন্টার</span>
      </span>
    </span>
  );
}
