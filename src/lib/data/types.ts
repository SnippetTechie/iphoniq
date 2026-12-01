/**
 * Data model for iPhoniq. Every phone is tracked by its IMEI, one phone at a time.
 * Words on screen come from the label maps below, so the shop's own words ("Seal open", "ACT") show everywhere.
 */

/** The four kinds of phone the shop deals in (from the owner, in his words). */
export type PhoneStatus = "sealed" | "seal_open" | "activated" | "pre_owned";
export const STATUS: Record<PhoneStatus, { label: string; short: string; hint: string }> = {
  sealed: { label: "Sealed", short: "Sealed", hint: "Box seal not opened" },
  seal_open: { label: "Seal open · not activated", short: "Seal open", hint: "Box opened, phone never switched on / activated" },
  activated: { label: "Activated · unused", short: "Activated", hint: "Activated once, not used (ACT)" },
  pre_owned: { label: "Pre-owned", short: "Pre-owned", hint: "Used phone: needs age, condition and grade" },
};
export const STATUS_ORDER: PhoneStatus[] = ["sealed", "seal_open", "activated", "pre_owned"];

/** What comes with the phone. */
export type Contents = "full_kit" | "box_only" | "device_only";
export const CONTENTS: Record<Contents, string> = {
  full_kit: "Box + accessories",
  box_only: "Box only",
  device_only: "Only device",
};

export type Grade = "A" | "B" | "C";
export const GRADES: Grade[] = ["A", "B", "C"];

export type Condition = "flawless" | "mint" | "light_scratches" | "scratches" | "dent" | "average" | "below_average";
export const CONDITIONS: Record<Condition, string> = {
  flawless: "Flawless",
  mint: "Mint",
  light_scratches: "Light scratches",
  scratches: "Scratches",
  dent: "Dent",
  average: "Average",
  below_average: "Below average",
};

/** Where the phone is in its life. */
export type Stage = "in_stock" | "sold";
export type Location = "Shop" | "Godown";

export type HistoryEvent = {
  at: string;
  text: string;
  by?: string;
  kind: "added" | "edited" | "price" | "sold" | "returned" | "moved";
};

export type Phone = {
  id: string;
  imei1: string;
  imei2?: string;
  purchaseId: string;
  brand: string;
  model: string;
  storage: number; // GB
  ram?: number; // GB, Android
  colour: string;
  status: PhoneStatus;
  contents: Contents;
  grade?: Grade;
  condition?: Condition;
  conditionNote?: string;
  battery?: number; // % health
  activatedOn?: string; // ISO date, gives the device age
  warrantyUntil?: string; // ISO date
  lockOff: boolean; // Find My / Google account removed
  blacklistChecked: boolean; // checked on Sanchar Saathi / CEIR
  cost: number; // buying rate (0 for staff)
  price: number; // selling rate
  minPrice?: number; // lowest the owner allows staff to bargain down to (never below cost)
  stage: Stage;
  location: Location;
  saleId?: string;
  soldPrice?: number;
  /** Details still to fill in (short words, e.g. "battery", "grade"). Empty = complete. Set by the server. */
  missing: string[];
  addedAt: string;
  updatedAt: string;
  history: HistoryEvent[];
};

/* ---------------- Inward ---------------- */

export type SupplierKind = "dealer" | "market" | "walk_in";
export const SUPPLIER_KINDS: Record<SupplierKind, string> = {
  dealer: "Dealer / distributor",
  market: "Market",
  walk_in: "Walk-in seller / trade-in",
};
export const ID_TYPES = ["Aadhaar", "PAN", "Driving licence", "Voter ID", "Passport"] as const;

export type Supplier = {
  id: string;
  name: string;
  kind: SupplierKind;
  contactPerson?: string;
  phone?: string;
  city?: string;
  idType?: string;
  idNumber?: string;
  notes?: string;
};

export type Purchase = {
  id: string;
  code: string; // "P-0001"
  supplierId: string;
  date: string;
  billNo?: string;
  totalCost: number;
  count: number;
  dueDate?: string;
  note?: string;
  by?: string;
};

export type PaymentMode = "cash" | "upi" | "card" | "bank";
export const PAYMENT_MODES: Record<PaymentMode, string> = { cash: "Cash", upi: "UPI", card: "Card", bank: "Bank transfer" };

/**
 * Where money is kept: the cash drawer, a bank account, a UPI ID. The shop has several (owner, partners),
 * so every payment in or out says which account it went to or came from.
 */
export type AccountKind = "cash" | "bank" | "upi";
export const ACCOUNT_KINDS: Record<AccountKind, string> = { cash: "Cash", bank: "Bank", upi: "UPI" };
export type Account = { id: string; name: string; kind: AccountKind; holder?: string; opening: number; active: boolean };

/** One part of a payment: how much, into (or out of) which account. A bill can be paid in several parts. */
export type PaymentLine = { accountId: string; amount: number };

export type SupplierPayment = {
  id: string;
  purchaseId: string;
  amount: number;
  mode: PaymentMode;
  accountId?: string;
  at: string;
  note?: string;
  by?: string;
};

/* ---------------- Outward ---------------- */

export type BuyerKind = "b2b" | "b2c";
export const BUYER_KINDS: Record<BuyerKind, string> = { b2b: "Business (B2B)", b2c: "Customer (B2C)" };

export type Buyer = {
  id: string;
  kind: BuyerKind;
  name: string; // customer name, or contact person for a business
  company?: string; // B2B only
  phone: string;
  area?: string;
  notes?: string;
};

export const buyerLabel = (b: Pick<Buyer, "kind" | "name" | "company">) => (b.kind === "b2b" && b.company ? b.company : b.name);

export type SaleLine = { phoneId: string; price: number; imei: string; description: string; /** set when the phone was added after the bill was made */ addedAt?: string };

/** One sale = one bill. A dealer can take many phones in one sale. */
export type Sale = {
  id: string;
  code: string; // bill number "IQ-0001"
  buyerId: string;
  at: string;
  lines: SaleLine[];
  total: number;
  token: string; // for the share link
  note?: string;
  by?: string; // who entered it
  salesman?: string; // who made the sale (for "top salesmen")
  warranty?: string; // shop warranty given, e.g. "7 days", printed on the bill
  overrideBy?: string; // owner allowed a price below cost
  reminders: number; // payment reminders sent
  lastRemindedAt?: string;
};

export type BuyerPayment = {
  id: string;
  saleId: string;
  amount: number;
  mode: PaymentMode;
  accountId?: string;
  at: string;
  note?: string;
  by?: string;
};

export type ReturnRecord = {
  id: string;
  saleId: string;
  phoneId: string;
  reason: string;
  refund: number;
  accountId?: string; // refund paid from
  at: string;
  by?: string;
};

/** Shop running costs: salary, rent, electricity, tea… paid from one of the accounts. */
export const EXPENSE_CATEGORIES = ["Salary", "Rent", "Electricity", "Internet & phone", "Repairs & parts", "Transport", "Tea & food", "Marketing", "Other"] as const;
export type Expense = { id: string; at: string; category: string; amount: number; accountId: string; note?: string; by?: string };

/** Shop warranty choices printed on the bill. */
export const SALE_WARRANTIES = ["No warranty", "7 days", "15 days", "1 month", "3 months", "6 months"] as const;

export type Activity = {
  id: string;
  at: string;
  text: string;
  kind: "stock" | "sale" | "payment" | "return" | "edit" | "staff" | "settings" | "supplier" | "buyer" | "expense" | "account";
  by?: string;
};

export type Role = "owner" | "manager" | "staff";

export type Staff = { id: string; name: string; role: Role; active: boolean };

export type Settings = {
  shopName: string;
  address: string;
  phone: string;
  billNote: string; // printed at the bottom of every bill
  billPrefix: string;
  /* how the bill looks */
  billTitle: string; // "Bill", "Invoice", "Cash memo"…
  email: string;
  gstin: string; // optional; printed only when filled in
  logo: string; // small image as a data URL, or ""
  accent: string; // colour of the shop name and totals on the bill
  thankYou: string;
  showSalesman: boolean;
  showWarranty: boolean;
  showPaidTo: boolean; // name the account each payment went to
  /* how a buyer can pay the balance */
  upiId: string;
  upiName: string;
  bankDetails: string;
};

/** Colours the owner can pick for the bill. */
export const BILL_ACCENTS = ["#3d36d9", "#15143b", "#0e7a73", "#1d5fd1", "#a35a00", "#b4233c", "#13152a"] as const;
export const BILL_TITLES = ["Bill", "Invoice", "Cash memo", "Sales bill", "Estimate"] as const;

export type DataMode = "sample" | "live";

/** "iPhone 15 · 128 GB · Blue" */
export const phoneTitle = (p: Pick<Phone, "brand" | "model" | "storage" | "colour">) =>
  `${p.brand === "Apple" || !p.brand ? "" : p.brand + " "}${p.model} · ${p.storage >= 1024 ? p.storage / 1024 + " TB" : p.storage ? p.storage + " GB" : "? GB"} · ${p.colour || "?"}`;

export const BRANDS = ["Apple", "Samsung", "Google", "OnePlus", "Nothing", "Xiaomi", "Vivo", "Oppo", "Other"];
export const STORAGES = [64, 128, 256, 512, 1024];

/** Suggestions in the model box. Free text is fine too. */
export const MODEL_SUGGESTIONS: Record<string, string[]> = {
  Apple: [
    "iPhone 17 Pro Max", "iPhone 17 Pro", "iPhone Air", "iPhone 17",
    "iPhone 16 Pro Max", "iPhone 16 Pro", "iPhone 16 Plus", "iPhone 16", "iPhone 16e",
    "iPhone 15 Pro Max", "iPhone 15 Pro", "iPhone 15 Plus", "iPhone 15",
    "iPhone 14 Pro Max", "iPhone 14 Pro", "iPhone 14 Plus", "iPhone 14",
    "iPhone 13 Pro Max", "iPhone 13 Pro", "iPhone 13", "iPhone 13 mini",
    "iPhone 12 Pro Max", "iPhone 12 Pro", "iPhone 12", "iPhone 11 Pro Max", "iPhone 11", "iPhone SE (3rd gen)",
  ],
  Samsung: ["Galaxy S25 Ultra", "Galaxy S25", "Galaxy S24 Ultra", "Galaxy S24", "Galaxy Z Fold 7", "Galaxy Z Flip 7", "Galaxy A56"],
  Google: ["Pixel 10 Pro", "Pixel 10", "Pixel 9 Pro", "Pixel 9", "Pixel 8a", "Pixel 7a", "Pixel 6a"],
  OnePlus: ["OnePlus 13", "OnePlus 13R", "OnePlus 12", "Nord 5"],
};
