import { imeiProblem, cleanImei } from "@/lib/imei";
import type { Phone, PhoneStatus } from "./types";
import { STATUS } from "./types";

/** What the add/edit forms send. Used by the browser (to show problems early) and the server (to enforce them). */
export type PhoneInput = {
  imei1: string;
  imei2?: string;
  brand: string;
  model: string;
  storage: number;
  ram?: number;
  colour: string;
  status: PhoneStatus;
  contents: Phone["contents"];
  grade?: Phone["grade"];
  condition?: Phone["condition"];
  conditionNote?: string;
  battery?: number;
  activatedOn?: string;
  warrantyUntil?: string;
  lockOff: boolean;
  blacklistChecked: boolean;
  cost: number;
  price: number;
  location: Phone["location"];
};

/** Tidy the input: clean IMEIs, drop fields that don't apply to this kind of phone. */
export function normalisePhone(p: PhoneInput): PhoneInput {
  const out: PhoneInput = {
    ...p,
    imei1: cleanImei(p.imei1),
    imei2: cleanImei(p.imei2) || undefined,
    brand: p.brand.trim(),
    model: p.model.trim(),
    colour: p.colour.trim(),
    conditionNote: p.conditionNote?.trim() || undefined,
    cost: Math.round(Number(p.cost) || 0),
    price: Math.round(Number(p.price) || 0),
    storage: Math.round(Number(p.storage) || 0),
    ram: p.ram ? Math.round(Number(p.ram)) : undefined,
    battery: p.battery ? Math.round(Number(p.battery)) : undefined,
  };
  if (out.status === "sealed") {
    out.contents = "full_kit";
    out.grade = undefined;
    out.condition = undefined;
    out.battery = undefined;
    out.activatedOn = undefined;
  }
  if (out.status === "seal_open") out.activatedOn = undefined;
  return out;
}

/** Everything wrong with a phone entry, in plain words. Empty list = good to save. */
export function phoneProblems(raw: PhoneInput): string[] {
  const p = normalisePhone(raw);
  const out: string[] = [];
  const i1 = imeiProblem(p.imei1);
  if (i1) out.push(i1);
  if (p.imei2) {
    const i2 = imeiProblem(p.imei2);
    if (i2) out.push(i2.replace("IMEI", "IMEI 2"));
    else if (p.imei2 === p.imei1) out.push("IMEI 2 is the same as IMEI 1");
  }
  if (!p.brand) out.push("Brand is missing");
  if (!p.model) out.push("Model is missing");
  if (!p.colour) out.push("Colour is missing");
  if (!p.storage) out.push("Storage is missing");
  if (!STATUS[p.status]) out.push("Pick the phone's status");
  if (p.cost <= 0) out.push("Buying price is missing");
  if (p.price <= 0) out.push("Selling price is missing");
  else if (p.price < p.cost) out.push("Selling price can't be lower than the buying price");
  if (p.battery !== undefined && (p.battery < 1 || p.battery > 100)) out.push("Battery health must be between 1 and 100");
  if (p.status === "pre_owned") {
    if (!p.grade) out.push("Pre-owned phones need a grade (A, B or C)");
    if (!p.condition) out.push("Pre-owned phones need a condition");
    if (!p.activatedOn) out.push("Pre-owned phones need the device age");
    if (p.brand === "Apple" && !p.battery) out.push("Pre-owned iPhones need the battery health");
  }
  if ((p.grade === "B" || p.grade === "C") && (p.conditionNote?.length ?? 0) < 3)
    out.push(`Grade ${p.grade} needs a remark: why ${p.grade}? (e.g. "light scratch on back, screen clean")`);
  return out;
}

/** Reasons a phone can't be sold yet. */
export function sellProblems(p: Pick<Phone, "status" | "lockOff" | "blacklistChecked" | "stage">): string[] {
  const out: string[] = [];
  if (p.stage !== "in_stock") out.push("This phone is already sold");
  if ((p.status === "pre_owned" || p.status === "activated") && !p.lockOff) out.push("Find My / Google account is not marked as removed");
  if (p.status === "pre_owned" && !p.blacklistChecked) out.push("Not checked on Sanchar Saathi (blacklist) yet");
  return out;
}

/** Device age in whole months from the activation date. */
export function ageMonths(activatedOn?: string, now = Date.now()) {
  if (!activatedOn) return undefined;
  const d = new Date(activatedOn);
  const n = new Date(now);
  return Math.max(0, (n.getFullYear() - d.getFullYear()) * 12 + n.getMonth() - d.getMonth() - (n.getDate() < d.getDate() ? 1 : 0));
}

/** The date a phone was activated, from "N months old". */
export function monthsAgo(months: number, now = new Date()) {
  const d = new Date(now);
  d.setMonth(d.getMonth() - months);
  return d.toLocaleDateString("en-CA");
}
