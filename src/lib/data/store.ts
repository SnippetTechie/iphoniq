"use client";

import { create } from "zustand";
import type { Account, AccountKind, Expense, PaymentLine, Activity, Buyer, BuyerPayment, DataMode, PaymentMode, Phone, Purchase, ReturnRecord, Role, Sale, Settings, Staff, Supplier, SupplierPayment } from "./types";
import type { PhoneInput } from "./rules";
import * as api from "@/server/actions";
import type { Patch } from "@/server/repo";
import type { BuyerInput, ImportRow, PurchaseInput, SellInput, SupplierInput } from "@/server/service";

/**
 * Browser-side copy of what the server sent. Screens read from here.
 * Every change goes to a server action; the server answers with a patch that is merged in.
 */

type Status = "loading" | "signed-out" | "ready" | "offline";
export type Fail = { ok: false; error: string };
type Ok<X = object> = { ok: true } & X;

type Data = {
  accounts: Account[];
  expenses: Expense[];
  phones: Phone[];
  purchases: Purchase[];
  suppliers: Supplier[];
  supplierPayments: SupplierPayment[];
  buyers: Buyer[];
  sales: Sale[];
  buyerPayments: BuyerPayment[];
  returns: ReturnRecord[];
  activity: Activity[];
  staff: Staff[];
  settings: Settings | null;
  dataMode: DataMode;
};

type State = Data & { status: Status; user: Staff | null; engine: "postgres" | "embedded" | null; lastSync: number };

type Actions = {
  load: (quiet?: boolean) => Promise<void>;
  apply: (p: Patch) => void;
  signOut: () => Promise<void>;
  addPurchase: (i: PurchaseInput) => Promise<Ok<{ purchaseCode: string }> | Fail>;
  updatePhone: (i: PhoneInput & { id: string }) => Promise<Ok | Fail>;
  importStock: (i: { rows: ImportRow[]; alreadyPaid: boolean }) => Promise<Ok<{ imported: number; incomplete: number; codes: string[] }> | Fail>;
  sell: (i: SellInput) => Promise<Ok<{ saleId: string; code: string }> | Fail>;
  addToSale: (i: { saleId: string; lines: { phoneId: string; price: number }[]; payments?: PaymentLine[]; allowBelowCost?: boolean }) => Promise<Ok<{ saleId: string; code: string }> | Fail>;
  recordReturn: (i: { phoneId: string; reason: string; refund: number; accountId?: string }) => Promise<Ok | Fail>;
  saveBuyer: (b: BuyerInput) => Promise<Ok | Fail>;
  recordBuyerPayment: (i: { saleId: string; payments?: PaymentLine[]; amount?: number; mode?: PaymentMode; note?: string }) => Promise<Ok | Fail>;
  paySupplier: (i: { purchaseId: string; payments?: PaymentLine[]; amount?: number; mode?: PaymentMode; note?: string }) => Promise<Ok | Fail>;
  remindSale: (saleId: string) => Promise<Ok | Fail>;
  saveAccount: (a: { id?: string; name: string; kind: AccountKind; holder?: string; opening?: number; active: boolean }) => Promise<Ok<{ accountId: string }> | Fail>;
  saveExpense: (e: { id?: string; at?: string; category: string; amount: number; accountId: string; note?: string }) => Promise<Ok | Fail>;
  deleteExpense: (id: string) => Promise<Ok | Fail>;
  saveSupplier: (s: SupplierInput) => Promise<Ok | Fail>;
  saveStaff: (s: { id?: string; name: string; role: Role; pin?: string; active: boolean }) => Promise<Ok | Fail>;
  saveSettings: (s: Settings) => Promise<Ok | Fail>;
  resetSample: () => Promise<Ok | Fail>;
  startLive: (confirm: string) => Promise<Ok | Fail>;
};

const EMPTY: Data = {
  accounts: [],
  expenses: [],
  phones: [],
  purchases: [],
  suppliers: [],
  supplierPayments: [],
  buyers: [],
  sales: [],
  buyerPayments: [],
  returns: [],
  activity: [],
  staff: [],
  settings: null,
  dataMode: "sample",
};

function merge<T extends { id: string }>(list: T[], updates: T[] | undefined, prepend = false): T[] {
  if (!updates?.length) return list;
  const byId = new Map(updates.map((u) => [u.id, u]));
  const replaced = list.map((x) => byId.get(x.id) ?? x);
  const known = new Set(list.map((x) => x.id));
  const fresh = updates.filter((u) => !known.has(u.id));
  return prepend ? [...fresh, ...replaced] : [...replaced, ...fresh];
}

const network: Fail = { ok: false, error: "Can't reach the server. Check the internet connection and try again." };

export const useStore = create<State & Actions>()((set, get) => {
  async function call<R extends { ok: boolean }>(fn: () => Promise<R>): Promise<R | Fail> {
    try {
      const res = await fn();
      if (res.ok) get().apply((res as unknown as { patch: Patch }).patch);
      else if ((res as unknown as Fail).error.startsWith("Your session has ended")) set({ status: "signed-out", user: null });
      return res;
    } catch {
      return network;
    }
  }

  return {
    status: "loading",
    user: null,
    engine: null,
    ...EMPTY,
    lastSync: 0,

    load: async (quiet) => {
      if (!quiet) set({ status: get().status === "ready" ? "ready" : "loading" });
      try {
        const get1 = () => fetch("/api/snapshot", { cache: "no-store", signal: AbortSignal.timeout(30_000) });
        let res = await get1().catch(() => null);
        if (!res?.ok) {
          await new Promise((r) => setTimeout(r, 1500));
          res = await get1();
        }
        if (!res.ok) throw new Error();
        const { user, data, engine } = await res.json();
        if (!user) return set({ status: "signed-out", user: null, ...EMPTY });
        set({ status: "ready", user, engine, ...EMPTY, ...data, lastSync: Date.now() });
      } catch {
        if (get().status !== "ready") set({ status: "offline" });
      }
    },

    apply: (p) => {
      if (p.replaceAll) return set({ ...EMPTY, ...p.replaceAll, lastSync: Date.now() });
      set((s) => ({
        accounts: p.accounts ?? s.accounts,
        expenses: merge(s.expenses, p.expenses, true),
        phones: merge(s.phones, p.phones, true),
        purchases: merge(s.purchases, p.purchases, true),
        suppliers: merge(s.suppliers, p.suppliers),
        supplierPayments: merge(s.supplierPayments, p.supplierPayments),
        buyers: merge(s.buyers, p.buyers),
        sales: merge(s.sales, p.sales, true),
        buyerPayments: merge(s.buyerPayments, p.buyerPayments),
        returns: merge(s.returns, p.returns, true),
        activity: merge(s.activity, p.activity, true),
        staff: p.staff ?? s.staff,
        settings: p.settings ?? s.settings,
        dataMode: p.dataMode ?? s.dataMode,
      }));
    },

    signOut: async () => {
      await api.logout().catch(() => undefined);
      set({ status: "signed-out", user: null, ...EMPTY });
    },

    addPurchase: (i) => call(() => api.addPurchase(i)),
    updatePhone: (i) => call(() => api.updatePhone(i)),
    importStock: (i) => call(() => api.importStock(i)),
    sell: (i) => call(() => api.sell(i)),
    addToSale: (i) => call(() => api.addToSale(i)),
    recordReturn: (i) => call(() => api.recordReturn(i)),
    saveBuyer: (b) => call(() => api.saveBuyer(b)),
    recordBuyerPayment: (i) => call(() => api.recordBuyerPayment(i)),
    paySupplier: (i) => call(() => api.paySupplier(i)),
    remindSale: (saleId) => call(() => api.remindSale({ saleId })),
    saveAccount: (a) => call(() => api.saveAccount(a)),
    saveExpense: (e) => call(() => api.saveExpense(e)),
    deleteExpense: async (id) => {
      const res = await call(() => api.deleteExpense({ id }));
      if (res.ok) set((s) => ({ expenses: s.expenses.filter((x) => x.id !== id) }));
      return res;
    },
    saveSupplier: (s) => call(() => api.saveSupplier(s)),
    saveStaff: (s) => call(() => api.saveStaff(s)),
    saveSettings: (s) => call(() => api.saveSettings(s)),
    resetSample: () => call(() => api.resetSampleData()),
    startLive: (confirm) => call(() => api.startLive({ confirm })),
  };
});
