/**
 * Reading a shop's own stock sheet: any column names, any order, title rows above the header,
 * and the loose way people type ("10 months", "Box & Cable", "₹41k", "128GB", "29th Nov 26").
 * Pure functions, so they're tested without a browser.
 */
import { cleanImei } from "@/lib/imei";
import { monthsAgo, normalisePhone, phoneIssues, type PhoneInput } from "./rules";
import { CONDITIONS, STATUS, type Condition, type Contents, type Grade, type PhoneStatus } from "./types";
import type { ImportRow } from "@/server/service";

export type Cell = string | number | boolean | Date | null | undefined;

/** Everything a sheet column can mean. "ignore" = not used. */
export const FIELDS = {
  imei1: "IMEI",
  imei2: "IMEI 2",
  brand: "Brand",
  model: "Model",
  storage: "Storage / variant",
  ram: "RAM",
  colour: "Colour",
  status: "Status (sealed / used…)",
  contents: "Box / accessories",
  grade: "Grade",
  condition: "Condition",
  note: "Condition remark",
  battery: "Battery health",
  age: "Age of device",
  cost: "Buying price",
  price: "Selling price",
  minPrice: "Lowest price",
  supplier: "Supplier",
  date: "Date bought",
  location: "Shop / godown",
  ignore: "— Don't use —",
} as const;
export type Field = keyof typeof FIELDS;

const norm = (s: unknown) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const text = (v: Cell) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? "")).trim();

/** Exact header names (normalised). Checked first. */
const EXACT: Record<Exclude<Field, "ignore">, string[]> = {
  imei1: ["imei", "imei1", "imeino", "imeinumber", "imei1no", "imeinum", "serial", "serialno"],
  imei2: ["imei2", "imei2no", "secondimei", "imeiii"],
  brand: ["brand", "make", "company", "mfg"],
  model: ["model", "modelname", "product", "productname", "phone", "device", "item", "handset", "mobile", "description"],
  storage: ["storage", "storagegb", "variant", "gb", "memory", "capacity", "rom", "size"],
  ram: ["ram", "ramgb"],
  colour: ["colour", "color", "clr"],
  status: ["status", "type", "seal", "sealstatus", "category", "stocktype", "new/used", "newused"],
  contents: ["box", "contents", "accessories", "kit", "withbox", "boxstatus", "boxaccessories"],
  grade: ["grade", "rating"],
  condition: ["condition", "devicecondition", "physicalcondition"],
  note: ["conditionremarks", "conditionremark", "conditionnote", "conditionnotes", "damage", "scratches", "issue", "issues"],
  battery: ["bh", "battery", "batteryhealth", "battery%", "batterypercent", "bhealth", "batteryhealthpercent"],
  age: ["age", "agemonths", "ageofdevice", "deviceage", "months", "used", "usedfor", "ageofphone"],
  cost: ["buyingprice", "buying", "cost", "costprice", "purchaseprice", "buyrate", "buyingrate", "purchase", "pp", "cp", "landing", "landingprice"],
  price: ["sellingprice", "selling", "sp", "sellrate", "sellingrate", "mrp", "price", "rate", "saleprice", "sale"],
  minPrice: ["lowestprice", "minprice", "minimumprice", "floorprice", "lowest", "minrate"],
  supplier: ["supplier", "vendor", "from", "party", "dealer", "purchasedfrom", "boughtfrom", "seller", "source"],
  date: ["date", "purchasedate", "dateofpurchase", "inwarddate", "boughton", "indate"],
  location: ["location", "place", "kept", "godown", "branch"],
};
const IGNORE = ["slno", "sno", "srno", "sl", "no", "sr", "serialnumber#", "index", "id"];

const BOX_WORDS = /\b(box|cable|charger|adapter|only|kit|bill|accessor|earphone|full|device)\b/i;

/** Pick the header row: the first of the top 15 rows that names the most known columns. */
export function findHeaderRow(rows: Cell[][]): number {
  let best = 0;
  let bestScore = -1;
  rows.slice(0, 15).forEach((r, i) => {
    const score = r.filter((c) => {
      const n = norm(c);
      return n && Object.values(EXACT).some((list) => list.includes(n));
    }).length;
    if (score > bestScore) {
      best = i;
      bestScore = score;
    }
  });
  return best;
}

/** Guess what each column is. Each field is used once; the user can change any of it on screen. */
export function guessMapping(headers: Cell[], sample: Cell[][]): Field[] {
  const out: Field[] = headers.map(() => "ignore");
  const used = new Set<Field>();
  const take = (i: number, f: Field) => {
    if (out[i] === "ignore" && !used.has(f)) {
      out[i] = f;
      used.add(f);
    }
  };
  const names = headers.map(norm);
  // 1) exact names
  names.forEach((n, i) => {
    if (!n || IGNORE.includes(n)) return;
    for (const [f, list] of Object.entries(EXACT)) if (list.includes(n)) take(i, f as Field);
  });
  // 2) a plain "Remarks" column: is it about the box ("Box & Cable") or about condition?
  names.forEach((n, i) => {
    if (out[i] !== "ignore" || !/^(remarks?|notes?|comments?|details)$/.test(n)) return;
    const vals = sample.map((r) => text(r[i])).filter(Boolean);
    const boxy = vals.filter((v) => BOX_WORDS.test(v)).length;
    take(i, vals.length && boxy / vals.length >= 0.5 && !used.has("contents") ? "contents" : "note");
  });
  // 2b) "Condition: New / Used" is really the status. Read the values, not just the header name.
  if (!used.has("status")) {
    const looksLikeStatus = (i: number) => {
      const vals = sample.map((r) => text(r[i])).filter(Boolean);
      return vals.length > 0 && vals.filter((v) => parseStatus(v)).length / vals.length >= 0.6;
    };
    const i = names.findIndex((n, j) => n && (out[j] === "condition" || out[j] === "ignore") && !IGNORE.includes(n) && /condition|type|category|stock|new|used|seal/.test(n) && looksLikeStatus(j));
    if (i >= 0) {
      if (out[i] === "condition") used.delete("condition");
      out[i] = "ignore";
      take(i, "status");
    }
  }
  // 3) looser matches for anything still unknown
  names.forEach((n, i) => {
    if (out[i] !== "ignore" || !n || IGNORE.includes(n)) return;
    if (n.includes("imei")) take(i, /2|ii|second/.test(n) ? "imei2" : "imei1");
    else if (/buy|purchase|cost|landing/.test(n)) take(i, "cost");
    else if (/sell|sale|mrp/.test(n)) take(i, "price");
    else if (/batt|^bh/.test(n)) take(i, "battery");
    else if (/age|month/.test(n)) take(i, "age");
    else if (/condition|remark|note/.test(n)) take(i, "note");
    else if (/colou?r/.test(n)) take(i, "colour");
    else if (/model|product|device/.test(n)) take(i, "model");
    else if (/supplier|vendor|dealer|party/.test(n)) take(i, "supplier");
    else if (/date/.test(n)) take(i, "date");
    else if (/storage|variant|gb|rom/.test(n)) take(i, "storage");
    else if (/status|seal|type/.test(n)) take(i, "status");
    else if (/box|access/.test(n)) take(i, "contents");
  });
  return out;
}

/* ---------------- reading loose values ---------------- */

/** "₹41,000", "41000/-", "41k", "41.5K" → 41000 / 41500. */
export function parseMoney(v: Cell): number {
  if (typeof v === "number") return Math.round(v);
  const s = text(v).toLowerCase().replace(/[₹,\s]|rs\.?|inr|\/-/g, "");
  const m = /^(\d+(?:\.\d+)?)(k|l|lakh)?$/.exec(s);
  if (!m) return 0;
  const n = Number(m[1]) * (m[2] === "k" ? 1000 : m[2] ? 100000 : 1);
  return Math.round(n);
}

/** "86", "86%", "BH 86" → 86. */
export function parseBattery(v: Cell): number | undefined {
  const m = /(\d{1,3})/.exec(text(v));
  const n = m ? Number(m[1]) : NaN;
  return n >= 1 && n <= 100 ? n : undefined;
}

/** "128", "128GB", "1TB", "8/128", "8GB+256GB" → storage (and RAM when given). */
export function parseStorage(v: Cell): { storage: number; ram?: number } {
  if (typeof v === "number") return { storage: v };
  const s = text(v).toUpperCase();
  const nums = [...s.matchAll(/(\d+(?:\.\d+)?)\s*(TB|GB)?/g)].map((m) => Number(m[1]) * (m[2] === "TB" ? 1024 : 1));
  if (!nums.length) return { storage: 0 };
  if (nums.length >= 2) return { ram: Math.min(...nums), storage: Math.max(...nums) };
  return { storage: nums[0] };
}

/** "10 months", "1 year", "1.5 yrs", "6m", "2 yrs 3 months", "new" → whole months. */
export function parseAgeMonths(v: Cell): number | undefined {
  if (typeof v === "number") return v >= 0 && v < 240 ? Math.round(v) : undefined;
  const s = text(v).toLowerCase();
  if (!s) return undefined;
  if (/^(new|0|fresh|unused|brand\s*new)$/.test(s)) return 0;
  let months = 0;
  let found = false;
  for (const m of s.matchAll(/(\d+(?:\.\d+)?)\s*(y|yr|yrs|year|years|m|mo|mon|mons|month|months|w|wk|weeks?|d|days?)?\b/g)) {
    const n = Number(m[1]);
    const unit = m[2] ?? "m";
    found = true;
    if (unit.startsWith("y")) months += n * 12;
    else if (unit.startsWith("w")) months += n / 4.3;
    else if (unit.startsWith("d")) months += n / 30;
    else months += n;
  }
  return found ? Math.round(months) : undefined;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const ymd = (y: number, m: number, d: number) => {
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d ? `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` : undefined;
};
const year = (y: number) => (y < 100 ? 2000 + y : y);

/** Excel dates, "29th Nov 26", "29/11/2026", "29-11-26", "2026-11-29", "Nov 29 2026" → "2026-11-29" (days before months, Indian style). */
export function parseDate(v: Cell): string | undefined {
  if (v instanceof Date && !isNaN(v.getTime())) return ymd(v.getFullYear(), v.getMonth() + 1, v.getDate());
  if (typeof v === "number" && v > 30000 && v < 80000) {
    // Excel serial number
    const d = new Date(Date.UTC(1899, 11, 30) + v * 86_400_000);
    return ymd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }
  const s = text(v).toLowerCase().replace(/(\d)(st|nd|rd|th)\b/g, "$1").replace(/[,]/g, " ").trim();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
  if (m) return ymd(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(s);
  if (m) return ymd(year(+m[3]), +m[2], +m[1]);
  m = /^(\d{1,2})[\s-]+([a-z]{3})[a-z]*[\s-]+(\d{2,4})$/.exec(s);
  if (m && MONTHS.includes(m[2])) return ymd(year(+m[3]), MONTHS.indexOf(m[2]) + 1, +m[1]);
  m = /^([a-z]{3})[a-z]*[\s-]+(\d{1,2})[\s-]+(\d{2,4})$/.exec(s);
  if (m && MONTHS.includes(m[1])) return ymd(year(+m[3]), MONTHS.indexOf(m[1]) + 1, +m[2]);
  return undefined;
}

export function parseStatus(v: Cell): PhoneStatus | undefined {
  const s = norm(text(v));
  if (!s) return undefined;
  // order matters: "unused" contains "used", "nonactivated" contains "activated"
  if (/sealopen|open|unseal|nonact|notact|boxopen|opened/.test(s)) return "seal_open";
  if (/^act|activated|actfine|unused/.test(s)) return "activated";
  if (/preowned|used|second|secondhand|old|refurb|^pre/.test(s)) return "pre_owned";
  if (/seal|new|fresh|packed/.test(s)) return "sealed";
  return (Object.keys(STATUS) as PhoneStatus[]).find((k) => norm(STATUS[k].label) === s);
}

/** "Box & Cable" → full kit, "Only device" → device only, "Box" → box only. */
export function parseContents(v: Cell): Contents | undefined {
  const s = text(v).toLowerCase();
  if (!s) return undefined;
  if (/only\s*(device|phone|set|mobile)|(device|phone|set|mobile)\s*only|no\s*box|without\s*box|^only$|^no$|^nil$|^none$/.test(s)) return "device_only";
  const box = /\bbox\b/.test(s);
  const extras = /cable|charger|adapter|accessor|kit|full|complete|all|earphone|pin/.test(s);
  if (box && extras) return "full_kit";
  if (box) return "box_only";
  if (/full|complete|kit|all\s*acc|yes/.test(s)) return "full_kit";
  if (extras) return "device_only"; // e.g. "charger only": no box
  return undefined;
}

function parseCondition(v: Cell): Condition | undefined {
  const s = norm(text(v));
  if (!s) return undefined;
  const exact = (Object.keys(CONDITIONS) as Condition[]).find((k) => norm(CONDITIONS[k]) === s || norm(k) === s);
  if (exact) return exact;
  if (s.includes("flawless") || s.includes("likenew") || s === "excellent") return "flawless";
  if (s.includes("mint")) return "mint";
  if (s.includes("dent")) return "dent";
  if (s.includes("scratch")) return s.includes("light") || s.includes("minor") ? "light_scratches" : "scratches";
  if (s.includes("belowavg") || s.includes("belowaverage") || s === "poor") return "below_average";
  if (s.includes("average") || s === "ok" || s === "good") return "average";
  return undefined;
}

function guessBrand(model: string) {
  const m = model.toLowerCase();
  if (m.includes("iphone") || /^\d{1,2}( pro| plus| mini| pro max|e)?\b/.test(m)) return "Apple";
  if (m.includes("galaxy") || m.includes("samsung")) return "Samsung";
  if (m.includes("pixel")) return "Google";
  if (m.includes("oneplus") || m.includes("nord")) return "OnePlus";
  return "";
}
const brandName = (b: string) => {
  const s = b.trim();
  if (/^(iphone|apple)$/i.test(s)) return "Apple";
  if (/^samsung$/i.test(s)) return "Samsung";
  if (/^(google|pixel)$/i.test(s)) return "Google";
  return s ? s[0].toUpperCase() + s.slice(1) : "";
};

/** A cell read as an IMEI: numbers come through exactly (never as 3.56E+14). */
const imeiOf = (v: Cell) => (typeof v === "number" ? (Number.isSafeInteger(v) ? String(v) : "") : cleanImei(text(v)));

export type ParsedRow = {
  row: number; // the row number in Excel
  data?: ImportRow;
  /** can't come in at all */
  hard: string[];
  /** comes in, but marked "needs details" */
  missing: string[];
  /** what we guessed, so the person can check (e.g. "box: guessed only device") */
  notes: string[];
};

/**
 * Turn the sheet's rows into phones, using the column mapping.
 * `defaultStatus` is used when a row has no status (or the sheet has no status column at all).
 */
export function parseRows(rows: Cell[][], mapping: Field[], firstRow: number, opts: { defaultStatus?: PhoneStatus } = {}): ParsedRow[] {
  const col = (r: Cell[], f: Field) => {
    const i = mapping.indexOf(f);
    return i < 0 ? undefined : r[i];
  };
  const seen = new Map<string, number>();
  const out: ParsedRow[] = [];
  rows.forEach((r, k) => {
    if (!r.some((c) => text(c))) return; // empty row
    const row = firstRow + k;
    const notes: string[] = [];
    const model0 = text(col(r, "model"));
    const brand = brandName(text(col(r, "brand"))) || guessBrand(model0) || "";
    const model = brand === "Apple" && model0 && !/^iphone/i.test(model0) && /^\d/.test(model0) ? `iPhone ${model0}` : model0;
    const st = parseStorage(col(r, "storage") ?? "");
    const fromModel = st.storage ? st : parseStorage(/(\d+\s*(gb|tb))/i.exec(model0)?.[1] ?? "");
    const ramCell = col(r, "ram");
    const rawStatus = col(r, "status");
    let status = parseStatus(rawStatus);
    if (!status && !text(rawStatus) && opts.defaultStatus) {
      status = opts.defaultStatus;
      if (mapping.includes("status")) notes.push(`Status: empty, set to ${STATUS[status].short}`);
    }
    const contentsRaw = col(r, "contents");
    let contents = parseContents(contentsRaw);
    if (!contents) {
      contents = status === "sealed" || !status ? "full_kit" : "device_only";
      if (status && status !== "sealed") notes.push(text(contentsRaw) ? `Box: couldn't read “${text(contentsRaw)}”, set to only device` : "Box: not given, set to only device");
    }
    const ageCell = col(r, "age");
    const age = parseAgeMonths(ageCell ?? "");
    if (text(ageCell) && age === undefined) notes.push(`Age: couldn't read “${text(ageCell)}”`);
    const g = text(col(r, "grade")).toUpperCase().replace(/GRADE\s*/, "").slice(0, 1);
    const dateCell = col(r, "date");
    const date = parseDate(dateCell ?? "");
    if (text(dateCell) && !date) notes.push(`Date: couldn't read “${text(dateCell)}”, today is used`);
    const input: PhoneInput = {
      imei1: imeiOf(col(r, "imei1")),
      imei2: imeiOf(col(r, "imei2")) || undefined,
      brand,
      model,
      storage: fromModel.storage,
      ram: ramCell !== undefined ? parseStorage(ramCell).storage || undefined : fromModel.ram,
      colour: text(col(r, "colour")),
      status: status ?? "pre_owned",
      contents,
      grade: ["A", "B", "C"].includes(g) ? (g as Grade) : undefined,
      condition: parseCondition(col(r, "condition")),
      conditionNote: text(col(r, "note")) || undefined,
      battery: parseBattery(col(r, "battery") ?? ""),
      activatedOn: age !== undefined ? monthsAgo(age) : undefined,
      lockOff: true,
      blacklistChecked: true,
      cost: parseMoney(col(r, "cost")),
      price: parseMoney(col(r, "price")),
      minPrice: parseMoney(col(r, "minPrice")) || undefined,
      location: /godown|warehouse|store\s*room/i.test(text(col(r, "location"))) ? "Godown" : "Shop",
    };
    // a condition remark often says the condition ("light scratch on back") even with no condition column
    if (!input.condition && input.conditionNote && input.status === "pre_owned") {
      input.condition = parseCondition(input.conditionNote);
      if (input.condition) notes.push(`Condition: read as “${CONDITIONS[input.condition]}” from the remark`);
    }
    const data: ImportRow = { ...normalisePhone(input), supplierName: text(col(r, "supplier")) || undefined, date };
    const { hard, short } = phoneIssues(data);
    if (!status) hard.unshift(text(rawStatus) ? `Status “${text(rawStatus)}” not understood (use Sealed / Seal open / Activated / Pre-owned)` : "Status is empty");
    for (const imei of [data.imei1, data.imei2].filter(Boolean) as string[]) {
      if (seen.has(imei)) hard.push(`Same IMEI as row ${seen.get(imei)}`);
      else seen.set(imei, row);
    }
    out.push({ row, data, hard, missing: short, notes });
  });
  return out;
}

/** For tests and simple sheets: rows as objects keyed by header. */
export function parseImport(records: Record<string, Cell>[]): ParsedRow[] {
  const headers = Object.keys(records[0] ?? {});
  const rows = records.map((r) => headers.map((h) => r[h]));
  return parseRows(rows, guessMapping(headers, rows.slice(0, 30)), 2);
}
