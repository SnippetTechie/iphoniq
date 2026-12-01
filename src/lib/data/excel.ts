"use client";

import * as XLSX from "xlsx";
import type { Cell } from "./import-parse";

/** Save a list of plain objects as an .xlsx file. */
export function downloadSheet(filename: string, rows: Record<string, unknown>[], sheet = "Sheet1") {
  const ws = XLSX.utils.json_to_sheet(rows);
  const keys = Object.keys(rows[0] ?? {});
  ws["!cols"] = keys.map((k) => ({ wch: Math.max(10, k.length + 2, ...rows.slice(0, 200).map((r) => String(r[k] ?? "").length + 1)) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheet);
  XLSX.writeFile(wb, filename);
}

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** Build an .xlsx file in memory: optional title line on top, then the header row and the rows. */
export function sheetFile(filename: string, rows: Record<string, unknown>[], sheet = "Sheet1", title?: string): File {
  const keys = Object.keys(rows[0] ?? {});
  const head: unknown[][] = title ? [[title], []] : [];
  const ws = XLSX.utils.aoa_to_sheet([...head, keys, ...rows.map((r) => keys.map((k) => r[k] ?? ""))]);
  ws["!cols"] = keys.map((k) => ({ wch: Math.min(60, Math.max(8, k.length + 2, ...rows.slice(0, 200).map((r) => String(r[k] ?? "").length + 1))) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheet.slice(0, 31));
  const out = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  return new File([out], filename, { type: XLSX_TYPE });
}

/** Save a file to the device's downloads. */
export function saveFile(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Can this browser hand a file to WhatsApp & co. (phones mostly)? */
export const canShareFiles = (file?: File) =>
  typeof navigator !== "undefined" && typeof navigator.share === "function" && typeof navigator.canShare === "function" && navigator.canShare({ files: [file ?? new File([""], "x.xlsx", { type: XLSX_TYPE })] });

/** Open the phone's share sheet with the file. Returns false if the person closed it. */
export async function shareFile(file: File, text: string) {
  try {
    await navigator.share({ files: [file], title: file.name, text });
    return true;
  } catch {
    return false;
  }
}

/**
 * Every row of the first sheet as plain cells.
 * Raw values, so a 15-digit IMEI typed as a number stays exact instead of turning into "3.56789E+14".
 */
export async function readSheetRows(file: File): Promise<{ rows: Cell[][]; sheetName: string; sheets: string[] }> {
  const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true });
  // use the first sheet that actually has data
  const sheetName = wb.SheetNames.find((n) => (XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1 }) as unknown[]).length > 1) ?? wb.SheetNames[0];
  // keep blank rows so "Row N" on screen is the same row number staff see in Excel
  const rows = XLSX.utils.sheet_to_json<Cell[]>(wb.Sheets[sheetName], { header: 1, raw: true, defval: "", blankrows: true });
  return { rows, sheetName, sheets: wb.SheetNames };
}

/** The client's own column layout, with two example rows, so staff fill it in the way the importer expects. */
export function downloadTemplate() {
  const ws = XLSX.utils.aoa_to_sheet([
    ["Sl.no", "Date", "Brand", "Model", "Variant", "Colour", "Imei", "BH", "Buying price", "Selling price", "Status", "Age of device", "Remarks", "Grade", "Condition remarks", "Supplier"],
    [1, "29th Nov 26", "Apple", "iPhone 15", "128", "Blue", "356789012345672", "86", 41000, 45500, "Pre-owned", "10 months", "Box & Cable", "A", "Light scratch on back, screen clean", "SP Road Market"],
    [2, "29th Nov 26", "Apple", "iPhone 17", "256", "Lavender", "353456789012348", "", 74000, 78500, "Sealed", "", "", "", "", "Mobile Hub Distributors"],
  ]);
  // the IMEI column as text, so Excel never rounds it
  for (let r = 1; r <= 2; r++) {
    const cell = ws[XLSX.utils.encode_cell({ r, c: 6 })];
    if (cell) cell.t = "s";
  }
  ws["!cols"] = [6, 12, 9, 16, 8, 12, 18, 6, 12, 12, 12, 13, 14, 7, 34, 22].map((wch) => ({ wch }));
  const notes = XLSX.utils.aoa_to_sheet([
    ["How to fill this sheet"],
    ["Imei", "15 digits. Format the column as Text in Excel so it isn't rounded (3.56E+14)."],
    ["Status", "Sealed / Seal open / Activated / Pre-owned"],
    ["Remarks", "What comes with it: Box & Cable, Box only, Only device"],
    ["BH", "Battery health %, for used phones"],
    ["Age of device", "e.g. 6 months, 1 year"],
    ["Grade", "A, B or C. B and C need a Condition remark saying why."],
    ["Missing details", "Rows can come in with details missing; they're marked 'Needs details' and can't be sold until filled in."],
  ]);
  notes["!cols"] = [{ wch: 18 }, { wch: 90 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Stock");
  XLSX.utils.book_append_sheet(wb, notes, "How to fill");
  XLSX.writeFile(wb, "iphoniq-stock-sheet.xlsx");
}
