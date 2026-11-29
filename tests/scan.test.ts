import { describe, expect, it } from "vitest";
import { BarcodeFormat, BinaryBitmap, DecodeHintType, HybridBinarizer, MultiFormatReader, RGBLuminanceSource } from "@zxing/library";
import { classifyScan } from "@/lib/scan";
import { findImeis } from "@/lib/imei";

/* ---------- a small Code 128 encoder, to draw the barcodes a phone box carries ---------- */

// bar/space widths for values 0..105 (106 = stop)
const P =
  "212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232".split(" ");
const STOP = "2331112";

/** Values for a Code 128 symbol: digits use set C (pairs), like real IMEI stickers; anything else uses set B. */
function code128Values(text: string): number[] {
  if (/^\d+$/.test(text) && text.length >= 4) {
    const v = [105];
    let i = 0;
    for (; i + 1 < text.length; i += 2) v.push(Number(text.slice(i, i + 2)));
    if (i < text.length) v.push(100, text.charCodeAt(i) - 32); // switch to set B for an odd last digit
    return v;
  }
  return [104, ...[...text].map((c) => c.charCodeAt(0) - 32)];
}

/** One barcode as a row of modules (true = black), with quiet zones. */
function code128Modules(text: string): boolean[] {
  const v = code128Values(text);
  const check = (v[0] + v.slice(1).reduce((s, x, i) => s + x * (i + 1), 0)) % 103;
  const widths = [...v, check].map((x) => P[x]).join("") + STOP;
  const out: boolean[] = Array(12).fill(false);
  [...widths].forEach((w, i) => out.push(...Array(Number(w)).fill(i % 2 === 0)));
  out.push(...Array(12).fill(false));
  return out;
}

/** A grayscale picture of barcodes stacked like a box sticker. `scale` = pixels per module (camera sharpness). */
function sticker(values: string[], scale = 3, barHeight = 60, gap = 40) {
  const rows = values.map(code128Modules);
  const width = Math.max(...rows.map((r) => r.length)) * scale + 40;
  const height = values.length * (barHeight + gap) + gap;
  const px = new Uint8ClampedArray(width * height).fill(255);
  rows.forEach((mods, k) => {
    const top = gap + k * (barHeight + gap);
    for (let y = top; y < top + barHeight; y++)
      mods.forEach((black, m) => {
        if (!black) return;
        for (let s = 0; s < scale; s++) px[y * width + 20 + m * scale + s] = 0;
      });
  });
  return { px, width, height };
}

/** The same reader settings the app's scanner uses on iPhones and desktops. */
function read(img: { px: Uint8ClampedArray; width: number; height: number }) {
  const reader = new MultiFormatReader();
  reader.setHints(
    new Map<DecodeHintType, unknown>([
      [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.CODE_128, BarcodeFormat.CODE_39, BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.ITF, BarcodeFormat.QR_CODE, BarcodeFormat.DATA_MATRIX]],
      [DecodeHintType.TRY_HARDER, true],
    ]),
  );
  return reader.decode(new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(img.px, img.width, img.height)))).getText();
}

const IMEI = "356938035643809";

describe("reading a real IMEI barcode", () => {
  it("reads an IMEI barcode the way box stickers print it (Code 128, set C)", () => {
    expect(read(sticker([IMEI]))).toBe(IMEI);
  });

  it("reads it even when the picture is less sharp (2 pixels per bar)", () => {
    expect(read(sticker([IMEI], 2))).toBe(IMEI);
  });

  it("reads the serial and product barcodes too, so it can say which one it saw", () => {
    expect(read(sticker(["F2LXK0QJN72J"]))).toBe("F2LXK0QJN72J");
    expect(read(sticker(["0194253401236"]))).toBe("0194253401236");
  });

  it("the whole loop: serial and product code are skipped with a hint, the IMEI ends the scan", () => {
    const seen = [read(sticker(["F2LXK0QJN72J"])), read(sticker(["0194253401236"])), read(sticker([IMEI]))];
    const results = seen.map(classifyScan);
    expect(results[0]).toMatchObject({ hint: expect.stringMatching(/serial/) });
    expect(results[1]).toMatchObject({ hint: expect.stringMatching(/product barcode/) });
    expect(results[2]).toEqual({ imei: IMEI });
  });
});

describe("deciding what a scanned code is", () => {
  it("only a valid 15-digit IMEI counts", () => {
    expect(classifyScan(IMEI)).toEqual({ imei: IMEI });
    expect(classifyScan("356938035643808")).toMatchObject({ hint: expect.stringMatching(/isn't a valid IMEI/) }); // one digit off
    expect(classifyScan("3569380356438091")).toMatchObject({ hint: expect.stringMatching(/IMEI SV/) });
    expect(classifyScan("SM-S931B")).toMatchObject({ hint: expect.stringMatching(/serial or model/) });
    expect(classifyScan("  ")).toBeNull();
  });

  it("finds the IMEI inside labelled text and QR codes that list both IMEIs", () => {
    expect(findImeis("IMEI:356938035643809")).toEqual([IMEI]);
    expect(findImeis("IMEI1 356938035643809 IMEI2 490154203237518")).toEqual([IMEI, "490154203237518"]);
    expect(findImeis("0194253401236 F2LXK0QJN72J")).toEqual([]);
    expect(findImeis("13569380356438090")).toEqual([]); // part of a longer number isn't an IMEI
  });
});
