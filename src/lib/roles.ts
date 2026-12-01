import type { Role } from "./data/types";

/** What each role is allowed to do. Checked on the server for every change, and used to shape the menu. */
export const PERMISSIONS = {
  viewMoney: ["owner", "manager"], // buying price, profit, suppliers
  addStock: ["owner", "manager"],
  editPhone: ["owner", "manager"],
  sell: ["owner", "manager", "staff"],
  returns: ["owner", "manager"],
  buyers: ["owner", "manager", "staff"], // pick or create a buyer while selling
  payments: ["owner", "manager"],
  suppliers: ["owner", "manager"],
  reports: ["owner", "manager"],
  belowCost: ["owner"], // sell under the buying price
  accounts: ["owner", "manager"], // add / rename money accounts (only the owner sets opening balances)
  expenses: ["owner", "manager"],
  importStock: ["owner"],
  settings: ["owner"],
  staff: ["owner"],
  reset: ["owner"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export const can = (role: Role | undefined, p: Permission) => !!role && (PERMISSIONS[p] as readonly Role[]).includes(role);

export const ROLE_LABEL: Record<Role, string> = { owner: "Owner", manager: "Manager", staff: "Staff" };

export const ROLE_HINT: Record<Role, string> = {
  owner: "Everything: buying prices, suppliers, reports, staff and settings",
  manager: "Everything except staff, settings and selling below cost",
  staff: "Search stock, sell, make and share bills. Never sees buying prices or suppliers",
};

/** Pages each role can open. */
export const PAGE_ACCESS: Record<string, readonly Role[]> = {
  "/": PERMISSIONS.reports,
  "/stock": ["owner", "manager", "staff"],
  "/sell": PERMISSIONS.sell,
  "/bills": ["owner", "manager", "staff"],
  "/add": PERMISSIONS.addStock,
  "/buyers": PERMISSIONS.payments,
  "/suppliers": PERMISSIONS.suppliers,
  "/reports": PERMISSIONS.reports,
  "/money": PERMISSIONS.expenses,
  "/import": PERMISSIONS.importStock,
  "/staff": PERMISSIONS.staff,
  "/settings": PERMISSIONS.settings,
};

export const HOME_FOR: Record<Role, string> = { owner: "/", manager: "/", staff: "/sell" };

export function canOpen(role: Role, pathname: string) {
  const key = Object.keys(PAGE_ACCESS)
    .filter((k) => (k === "/" ? pathname === "/" : pathname.startsWith(k)))
    .sort((a, b) => b.length - a.length)[0];
  return key ? PAGE_ACCESS[key].includes(role) : true;
}
