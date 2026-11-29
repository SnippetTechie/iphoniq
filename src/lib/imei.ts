/** IMEI helpers. An IMEI is 15 digits; the last digit is a Luhn check digit, so most typos are caught. */

export const cleanImei = (s: unknown) => String(s ?? "").replace(/\D/g, "");

export function luhnOk(imei: string) {
  if (!/^\d{15}$/.test(imei)) return false;
  let sum = 0;
  for (let i = 0; i < 15; i++) {
    let d = Number(imei[i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

/** Plain-words problem with an IMEI, or null when it's fine. */
export function imeiProblem(raw: unknown): string | null {
  const s = cleanImei(raw);
  if (!s) return "IMEI is missing";
  if (s.length !== 15) return `IMEI must be 15 digits (this has ${s.length})`;
  if (!luhnOk(s)) return "This IMEI isn't valid. Check the digits for a typo";
  return null;
}

/**
 * The valid IMEIs inside a scanned barcode's text. A box sticker also carries the product code (EAN/UPC),
 * the serial number and the model code; none of those is 15 digits with a correct check digit, so they're ignored.
 * Handles plain "356938035643809", "IMEI:356938035643809" and QR codes listing both IMEIs.
 */
export function findImeis(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/(?<!\d)\d{15}(?!\d)/g)) if (luhnOk(m[0]) && !out.includes(m[0])) out.push(m[0]);
  return out;
}

/** Make a valid IMEI from the first 14 digits (used for sample data). */
export function withCheckDigit(first14: string) {
  for (let d = 0; d <= 9; d++) if (luhnOk(first14 + d)) return first14 + d;
  return first14 + "0";
}

/** 35 123456 789012 3 → easier to read aloud */
export const prettyImei = (s: string) => (s.length === 15 ? `${s.slice(0, 2)} ${s.slice(2, 8)} ${s.slice(8, 14)} ${s.slice(14)}` : s);

/** The last 5 digits, shown big so staff can match a phone at a glance. */
export const imeiTail = (s: string) => s.slice(-5);
