"use client";

import * as XLSX from "xlsx";
import { phoneProblems, monthsAgo, normalisePhone, type PhoneInput } from "./rules";
import { CONDITIONS, CONTENTS, STATUS, type Condition, type Contents, type Grade, type PhoneStatus } from "./types";
import type { ImportRow } from "@/server/service";
import { cleanImei } from "@/lib/imei";

/** Save a list of plain objects as an .xlsx file. */
export function downloadSheet(filename: string, rows: Record<string, unknown>[], sheet = "Sheet1") {
  const ws = XLSX.utils.json_to_sheet(rows);
  const keys = Object.keys(rows[0] ?? {});
  ws["!cols"] = keys.map((k) => ({ wch: Math.max(10, k.length + 2, ...rows.slice(0, 200).map((r) => String(r[k] ?? "").length + 1)) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheet);
  XLSX.writeFile(wb, filename);
}

export async function readSheet(file: File): Promise<Record<string, unknown>[]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { cellDates: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: "", raw: false });
}

/** The columns of the template. The shop's own sheet can use other names: see ALIASES. */
export const TEMPLATE_COLUMNS = [
  "IMEI",
  "IMEI 2",
  "Brand",
  "Model",
  "Storage (GB)",
  "Colour",
  "Status",
  "Box",
  "Grade",
  "Condition",
  "Remark",
  "Battery %",
  "Age (months)",
  "Buying price",
  "Selling price",
  "Supplier",
  "Location",
];

export function downloadTemplate() {
  downloadSheet("iphoniq-stock-template.xlsx", [
    {
      IMEI: "356789012345678",
      "IMEI 2": "",
      Brand: "Apple",
      Model: "iPhone 15",
      "Storage (GB)": 128,
      Colour: "Blue",
      Status: "Pre-owned",
      Box: "Only device",
      Grade: "B",
      Condition: "Light scratches",
      Remark: "Light scratch on back, screen clean",
      "Battery %": 86,
      "Age (months)": 10,
      "Buying price": 41000,
      "Selling price": 45500,
      Supplier: "SP Road Market",
      Location: "Shop",
    },
    {
      IMEI: "353456789012347",
      "IMEI 2": "",
      Brand: "Apple",
      Model: "iPhone 17",
      "Storage (GB)": 256,
      Colour: "Lavender",
      Status: "Sealed",
      Box: "",
      Grade: "",
      Condition: "",
      Remark: "",
      "Battery %": "",
      "Age (months)": "",
      "Buying price": 74000,
      "Selling price": 78500,
      Supplier: "Mobile Hub Distributors",
      Location: "Shop",
    },
  ], "Stock");
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const ALIASES: Record<string, string[]> = {
  imei1: ["imei", "imei1", "imeino", "imeinumber", "imei1no"],
  imei2: ["imei2", "imei2no", "secondimei"],
  brand: ["brand", "make", "company"],
  model: ["model", "modelname", "product", "productname", "phone", "device", "item"],
  storage: ["storage", "storagegb", "gb", "memory", "capacity", "rom", "variant"],
  colour: ["colour", "color"],
  status: ["status", "type", "seal", "sealstatus", "category"],
  contents: ["box", "contents", "accessories", "kit", "withbox"],
  grade: ["grade", "rating"],
  condition: ["condition", "devicecondition"],
  note: ["remark", "remarks", "note", "notes", "conditionnote", "comment"],
  battery: ["battery", "batteryhealth", "bh", "battery%", "batterypercent"],
  age: ["age", "agemonths", "months", "deviceage", "ageofdevice"],
  cost: ["buyingprice", "buying", "cost", "costprice", "purchaseprice", "buyrate", "buyingrate", "purchase", "pp"],
  price: ["sellingprice", "selling", "sp", "sellrate", "sellingrate", "mrp", "price", "rate", "saleprice"],
  supplier: ["supplier", "vendor", "from", "party", "dealer", "purchasedfrom"],
  location: ["location", "place", "kept"],
};

function pick(raw: Record<string, unknown>, key: keyof typeof ALIASES) {
  for (const [k, v] of Object.entries(raw)) if (ALIASES[key].includes(norm(k).replace(/%/g, ""))) return v;
  return undefined;
}

const num = (v: unknown) => {
  const n = Number(String(v ?? "").replace(/[₹,\s]/g, "").replace(/gb$/i, ""));
  return Number.isFinite(n) ? n : 0;
};
const text = (v: unknown) => String(v ?? "").trim();

function parseStatus(v: unknown): PhoneStatus | undefined {
  const s = norm(text(v));
  if (!s) return undefined;
  if (s.includes("preowned") || s.includes("used") || s.includes("second") || s.includes("pre")) return "pre_owned";
  if (s.includes("open") || s.includes("unseal") || s.includes("nonact")) return "seal_open";
  if (s.startsWith("act") || s.includes("activated")) return "activated";
  if (s.includes("seal") || s === "new") return "sealed";
  return (Object.keys(STATUS) as PhoneStatus[]).find((k) => norm(STATUS[k].label) === s);
}
function parseContents(v: unknown): Contents | undefined {
  const s = norm(text(v));
  if (!s) return undefined;
  if (s.includes("only") || s === "no" || s.includes("nobox") || s.includes("device")) return "device_only";
  if (s.includes("boxonly") || s === "box") return "box_only";
  if (s.includes("full") || s.includes("kit") || s.includes("acc") || s === "yes" || s.includes("charger")) return "full_kit";
  return (Object.keys(CONTENTS) as Contents[]).find((k) => norm(CONTENTS[k]) === s);
}
function parseCondition(v: unknown): Condition | undefined {
  const s = norm(text(v));
  if (!s) return undefined;
  return (Object.keys(CONDITIONS) as Condition[]).find((k) => norm(CONDITIONS[k]) === s || norm(k) === s) ?? (s.includes("scratch") ? (s.includes("light") ? "light_scratches" : "scratches") : s.includes("dent") ? "dent" : undefined);
}

function guessBrand(model: string) {
  const m = model.toLowerCase();
  if (m.includes("iphone")) return "Apple";
  if (m.includes("galaxy") || m.includes("samsung")) return "Samsung";
  if (m.includes("pixel")) return "Google";
  if (m.includes("oneplus") || m.includes("nord")) return "OnePlus";
  return "";
}

export type ParsedRow = { row: number; data?: ImportRow; problems: string[]; raw: Record<string, unknown> };

/** Read the shop's own sheet (any column order, common column names) into phones, with plain-words problems per row. */
export function parseImport(raws: Record<string, unknown>[]): ParsedRow[] {
  const seen = new Map<string, number>();
  return raws
    .map((raw, i) => ({ raw, i }))
    .filter(({ raw }) => Object.values(raw).some((v) => text(v)))
    .map(({ raw, i }) => {
      const model = text(pick(raw, "model"));
      const brand = text(pick(raw, "brand")) || guessBrand(model) || "Apple";
      const status = parseStatus(pick(raw, "status"));
      const grade = text(pick(raw, "grade")).toUpperCase().slice(0, 1) as Grade;
      const age = text(pick(raw, "age"));
      const used = status === "pre_owned";
      const input: PhoneInput = {
        imei1: cleanImei(pick(raw, "imei1")),
        imei2: cleanImei(pick(raw, "imei2")) || undefined,
        brand: brand === "iPhone" ? "Apple" : brand,
        model: brand === "Apple" && model && !/^iphone/i.test(model) ? `iPhone ${model}` : model,
        storage: num(pick(raw, "storage")) || (/(\d+)\s*gb/i.exec(model)?.[1] ? Number(/(\d+)\s*gb/i.exec(model)![1]) : 0),
        colour: text(pick(raw, "colour")) || "—",
        status: status ?? "sealed",
        contents: parseContents(pick(raw, "contents")) ?? (status === "sealed" || !status ? "full_kit" : "device_only"),
        grade: ["A", "B", "C"].includes(grade) ? grade : undefined,
        condition: parseCondition(pick(raw, "condition")),
        conditionNote: text(pick(raw, "note")) || undefined,
        battery: num(pick(raw, "battery")) || undefined,
        activatedOn: age !== "" && Number.isFinite(Number(age)) ? monthsAgo(Number(age)) : undefined,
        lockOff: true,
        blacklistChecked: used, // an existing stock sheet is stock the shop already holds; they confirm on import
        cost: num(pick(raw, "cost")),
        price: num(pick(raw, "price")),
        location: /godown|warehouse/i.test(text(pick(raw, "location"))) ? "Godown" : "Shop",
      };
      const data: ImportRow = { ...normalisePhone(input), supplierName: text(pick(raw, "supplier")) || undefined };
      const problems = phoneProblems(data);
      if (!status) problems.unshift("Status not understood (use Sealed / Seal open / Activated / Pre-owned)");
      for (const imei of [data.imei1, data.imei2].filter(Boolean) as string[]) {
        if (seen.has(imei)) problems.push(`Same IMEI as row ${seen.get(imei)}`);
        else seen.set(imei, i + 2);
      }
      return { row: i + 2, data, problems, raw };
    });
}
