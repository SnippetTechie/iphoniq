"use client";

import { create } from "zustand";

/** UI-only state: the open phone panel and the open bill. */
export const useUI = create<{
  phoneId: string | null;
  phoneMode: "view" | "edit" | "return";
  openPhone: (id: string, mode?: "view" | "edit" | "return") => void;
  closePhone: () => void;
  billId: string | null;
  openBill: (id: string) => void;
  closeBill: () => void;
}>((set) => ({
  phoneId: null,
  phoneMode: "view",
  openPhone: (id, mode = "view") => set({ phoneId: id, phoneMode: mode }),
  closePhone: () => set({ phoneId: null }),
  billId: null,
  openBill: (id) => set({ billId: id }),
  closeBill: () => set({ billId: null }),
}));
