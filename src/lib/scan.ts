import { findImeis } from "@/lib/imei";

/**
 * What to do with one barcode the camera read.
 * A box sticker has several barcodes; only a valid IMEI ends the scan. For the others, say which one it was,
 * so the person moves to the right barcode instead of thinking the scanner is broken.
 */
export function classifyScan(text: string): { imei: string } | { hint: string } | null {
  const t = text.trim();
  if (!t) return null;
  const imeis = findImeis(t);
  if (imeis.length) return { imei: imeis[0] };
  const digits = t.replace(/\D/g, "");
  if (/^\d{12,13}$/.test(t)) return { hint: `That was the product barcode (${t}), not the IMEI. Point at the barcode labelled IMEI.` };
  if (/^\d{15}$/.test(t)) return { hint: `Read ${t}, but it isn't a valid IMEI. Hold steady and try again.` };
  if (/^\d{16}$/.test(t)) return { hint: `That looks like the IMEI SV (16 digits). Use the barcode labelled IMEI.` };
  if (digits.length === 0 || /[A-Z]/i.test(t)) return { hint: `That was another barcode (${t.slice(0, 20)}), probably the serial or model number. Point at the one labelled IMEI.` };
  return { hint: `That barcode (${t.slice(0, 20)}) isn't an IMEI. Point at the one labelled IMEI.` };
}

/** The barcode formats used on phone boxes and our own labels. */
export const SCAN_FORMATS = ["code_128", "code_39", "ean_13", "ean_8", "upc_a", "itf", "qr_code", "data_matrix"] as const;
