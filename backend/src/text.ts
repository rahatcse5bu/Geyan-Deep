/** Students often type with a Bangla keyboard: ০১৭ -> 017. */
export function asciiDigits(value: unknown): string {
  return String(value ?? '').replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6));
}

/** Returns digits with country code, as wa.me needs, or '' when the number is not usable. */
export function normalizePhone(value: unknown): string {
  const raw = asciiDigits(value).replace(/[\s().-]/g, '');
  const local = /^(?:\+?88)?(01[3-9]\d{8})$/.exec(raw);
  if (local) return `88${local[1]}`;
  // Guardians working abroad: accept any other country, but only written with a +.
  return /^\+(?!880)[1-9]\d{7,14}$/.test(raw) ? raw.slice(1) : '';
}

/** A calendar day in Bangladesh (UTC+6, no daylight saving) as YYYY-MM-DD, wherever the server runs. */
export const bdDay = (daysFromNow = 0) => new Date(Date.now() + 6 * 3_600_000 + daysFromNow * 86_400_000).toISOString().slice(0, 10);
