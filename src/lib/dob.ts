/**
 * Dates of birth are stored as "YYYY-MM-DD" but always shown and typed as
 * "MM-DD-YYYY" — the US order, whatever language the browser is set to.
 */

/** "1990-05-14" → "05-14-1990". Anything else comes back unchanged. */
export function formatDob(iso: string | null | undefined): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? "");
  return match ? `${match[2]}-${match[3]}-${match[1]}` : (iso ?? "");
}

/** True for a real calendar day ("02-30-1990" is not one). */
function realDay(year: number, month: number, day: number): boolean {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** "05-14-1990" → "1990-05-14"; "" unless it is a complete, real date. */
export function parseDob(text: string): string {
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(text.trim());
  if (!match) return "";
  const [month, day, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  return realDay(year, month, day) ? `${match[3]}-${match[1]}-${match[2]}` : "";
}

/**
 * What the field shows while someone types: digits only, dashes put in for
 * them, at most MM-DD-YYYY. A whole date pasted or autofilled in another
 * shape ("1990-05-14", "5/14/1990") is turned into MM-DD-YYYY.
 */
export function maskDob(raw: string): string {
  const value = raw.trim();
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(value);
  if (iso) return `${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}-${iso[1]}`;
  const us = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(value);
  if (us) return `${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}-${us[3]}`;

  const digits = value.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}-${digits.slice(2)}`;
  return `${digits.slice(0, 2)}-${digits.slice(2, 4)}-${digits.slice(4)}`;
}
