export const DAYS = [[6, 'Sat'], [0, 'Sun'], [1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri']] as const;

/** An ISO time as the local "YYYY-MM-DDTHH:mm" that datetime-local inputs use. */
export const toLocalInput = (time: string | number) => {
  const d = new Date(time);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

export const dayFromNow = (days: number) => toLocalInput(Date.now() + days * 86_400_000).slice(0, 10);

export const showDay = (date: string) =>
  new Date(`${date}T00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

export const showTime = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });

/** "16:00" as "4:00 PM". */
export const showClock = (time: string) => {
  if (!time) return '';
  const [hour, minute] = time.split(':');
  return `${Number(hour) % 12 || 12}:${minute} ${Number(hour) < 12 ? 'AM' : 'PM'}`;
};
