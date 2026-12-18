import Image from 'next/image';

export function Brand() {
  return (
    <span className="inline-flex items-center gap-2.5 text-left">
      <Image unoptimized src="/lamp.png" alt="" width={52} height={52} className="size-11 mix-blend-multiply sm:size-14" />
      <span>
        <strong className="block text-3xl leading-none font-extrabold sm:text-4xl">জ্ঞানদীপ</strong>
        <span className="block text-sm leading-tight font-medium text-muted sm:text-base">ইংরেজি কোচিং সেন্টার</span>
      </span>
    </span>
  );
}
