export const bn = (n: number | string) => String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);

const partOfDay = (hour: number) =>
  hour < 4 ? 'রাত' : hour < 6 ? 'ভোর' : hour < 12 ? 'সকাল' : hour < 15 ? 'দুপুর' : hour < 18 ? 'বিকাল' : hour < 20 ? 'সন্ধ্যা' : 'রাত';

/** ১৮ ডিসেম্বর সন্ধ্যা ৭:০০ */
export function dateTime(iso: string) {
  const d = new Date(iso);
  const day = d.toLocaleDateString('bn-BD', { day: 'numeric', month: 'long' });
  const time = `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`;
  return `${day} ${partOfDay(d.getHours())} ${bn(time)}`;
}

export const date = (day: string) =>
  new Date(`${day}T00:00`).toLocaleDateString('bn-BD', { day: 'numeric', month: 'long' });

/** "16:00" as বিকাল ৪:০০ */
export const clock = (time: string) => {
  if (!time) return '';
  const [hour, minute] = time.split(':');
  return `${partOfDay(Number(hour))} ${bn(`${Number(hour) % 12 || 12}:${minute}`)}`;
};

/** ২ দিন ৩ ঘণ্টা, or ৪:০৫ in the last hour. */
export function countdown(ms: number) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const [days, hours, minutes] = [Math.floor(seconds / 86_400), Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60];
  if (days) return bn(`${days} দিন ${hours} ঘণ্টা`);
  if (hours) return bn(`${hours} ঘণ্টা ${minutes} মিনিট`);
  return bn(`${minutes}:${String(seconds % 60).padStart(2, '0')}`);
}
