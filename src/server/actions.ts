"use server";

import { getDb, type Q } from "./db";
import { currentUser, endSession, NotAllowed, requireUser, startSession } from "./auth";
import { forRole, loadSnapshot, type Patch } from "./repo";
import * as svc from "./service";
import { loadSampleData } from "./seed-db";
import type { Permission } from "@/lib/roles";
import type { PhoneInput } from "@/lib/data/rules";
import type { AccountKind, PaymentLine, PaymentMode, Role, Settings, Staff } from "@/lib/data/types";

/**
 * The only door into the database from the browser.
 * Every action: check who you are → check your role → run the change in one transaction → return what changed (trimmed for the role).
 */

export type Result<X = object> = ({ ok: true; patch: Patch } & X) | { ok: false; error: string };

const PATCH_KEYS = ["accounts", "expenses", "phones", "purchases", "suppliers", "supplierPayments", "buyers", "sales", "buyerPayments", "returns", "activity", "staff", "settings", "dataMode"] as const;

async function run<X extends object>(permission: Permission, fn: (q: Q, user: Staff) => Promise<Patch & X>): Promise<Result<X>> {
  try {
    const user = await requireUser(permission);
    const db = await getDb();
    const out = await db.tx((q) => fn(q, user));
    const patch: Patch = {};
    const extra: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(out)) {
      if ((PATCH_KEYS as readonly string[]).includes(k)) (patch as Record<string, unknown>)[k] = v;
      else if (k !== "replaceAll") extra[k] = v;
    }
    return {
      ok: true,
      patch: { ...forRole(patch, user.role), replaceAll: out.replaceAll ? forRole(out.replaceAll, user.role) : undefined },
      ...(extra as X),
    };
  } catch (e) {
    if (e instanceof svc.UserError || e instanceof NotAllowed) return { ok: false, error: e.message };
    const code = (e as { code?: string })?.code;
    if (code === "23505") return { ok: false, error: "That IMEI or code is already in the system." };
    console.error(e);
    return { ok: false, error: "Something went wrong saving this. Please try again." };
  }
}

/* ---- login ---- */

export async function login(staffId: string, pin: string): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const db = await getDb();
    await new Promise((r) => setTimeout(r, 350)); // makes guessing PINs slow
    const res = await svc.checkPin(db, String(staffId), String(pin));
    if (!res.ok) return res;
    await startSession(res.id);
    return { ok: true };
  } catch (e) {
    console.error("login failed", e);
    return { ok: false, error: "The server is busy. Please try again in a moment." };
  }
}

export async function logout() {
  await endSession();
}

export async function whoAmI() {
  return currentUser();
}

/* ---- stock ---- */

export async function addPurchase(input: svc.PurchaseInput) {
  return run("addStock", (q, u) => svc.addPurchase(q, u, input));
}

export async function updatePhone(input: PhoneInput & { id: string }) {
  return run("editPhone", (q, u) => svc.updatePhone(q, u, input));
}

export async function importStock(input: { rows: svc.ImportRow[]; alreadyPaid: boolean }) {
  return run("importStock", (q, u) => svc.importStock(q, u, input));
}

/* ---- selling ---- */

export async function sell(input: svc.SellInput) {
  return run("sell", (q, u) => svc.sell(q, u, input));
}

export async function addToSale(input: { saleId: string; lines: { phoneId: string; price: number }[]; payments?: PaymentLine[]; allowBelowCost?: boolean }) {
  return run("sell", (q, u) => svc.addToSale(q, u, input));
}

export async function recordReturn(input: { phoneId: string; reason: string; refund: number; accountId?: string }) {
  return run("returns", (q, u) => svc.recordReturn(q, u, input));
}

export async function saveBuyer(input: svc.BuyerInput) {
  return run("buyers", (q, u) => svc.saveBuyer(q, u, input));
}

/* ---- money ---- */

export async function recordBuyerPayment(input: { saleId: string; payments?: PaymentLine[]; amount?: number; mode?: PaymentMode; note?: string }) {
  return run("payments", (q, u) => svc.recordBuyerPayment(q, u, input));
}

export async function paySupplier(input: { purchaseId: string; payments?: PaymentLine[]; amount?: number; mode?: PaymentMode; note?: string }) {
  return run("suppliers", (q, u) => svc.paySupplier(q, u, input));
}

export async function saveSupplier(input: svc.SupplierInput) {
  return run("suppliers", (q, u) => svc.saveSupplier(q, u, input));
}

export async function remindSale(input: { saleId: string }) {
  return run("payments", (q, u) => svc.remindSale(q, u, input));
}

/* ---- accounts & expenses ---- */

export async function saveAccount(input: { id?: string; name: string; kind: AccountKind; holder?: string; opening?: number; active: boolean }) {
  return run("accounts", (q, u) => svc.saveAccount(q, u, input));
}

export async function saveExpense(input: { id?: string; at?: string; category: string; amount: number; accountId: string; note?: string }) {
  return run("expenses", (q, u) => svc.saveExpense(q, u, input));
}

export async function deleteExpense(input: { id: string }) {
  return run("expenses", (q, u) => svc.deleteExpense(q, u, input));
}

/* ---- owner ---- */

export async function saveStaff(input: { id?: string; name: string; role: Role; pin?: string; active: boolean }) {
  return run("staff", (q, u) => svc.saveStaff(q, u, input));
}

export async function saveSettings(input: Settings) {
  return run("settings", (q, u) => svc.saveSettings(q, u, input));
}

export async function resetSampleData() {
  return run("reset", async (q) => {
    await svc.assertSampleMode(q);
    await loadSampleData(q);
    return { replaceAll: await loadSnapshot(q) };
  });
}

export async function startLive(input: { confirm: string }) {
  return run("reset", async (q, u) => {
    await svc.startLive(q, u, input);
    return { replaceAll: await loadSnapshot(q) };
  });
}
