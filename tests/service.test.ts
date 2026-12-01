import { beforeEach, describe, expect, it } from "vitest";
import * as svc from "@/server/service";
import { DEFAULT_SETTINGS, forRole, loadSnapshot } from "@/server/repo";
import { loadSampleData } from "@/server/seed-db";
import { hashPin } from "@/server/pin";
import { sellProblems } from "@/lib/data/rules";
import { saleMoney } from "@/lib/data/selectors";
import { dealer, makeDb, MANAGER, OWNER, sealed, STAFF, used } from "./helpers";

type Db = Awaited<ReturnType<typeof makeDb>>;
let db: Db;

beforeEach(async () => {
  db = await makeDb();
  for (const s of [OWNER, MANAGER, STAFF]) await db.q.query("insert into staff (id, name, role, pin_hash) values ($1,$2,$3,$4)", [s.id, s.name, s.role, hashPin("1111")]);
});

const buy = (phones = [sealed()], extra: Partial<svc.PurchaseInput> = {}) => db.tx((q) => svc.addPurchase(q, OWNER, { supplier: dealer, phones, ...extra }));
const customer = { kind: "b2c" as const, name: "Arjun", phone: "9876543210" };
const sell = (u = OWNER, input: Partial<svc.SellInput> & Pick<svc.SellInput, "lines">) =>
  db.tx((q) => svc.sell(q, u, { buyer: customer, paidNow: 0, mode: "cash", ...input }));
const count = async (sql: string) => Number((await db.q.query<{ n: number }>(sql))[0].n);

describe("adding stock", () => {
  it("creates the supplier, the purchase, the phones and the payment in one go", async () => {
    const res = await buy([sealed(), sealed()], { paidNow: 50000, paidMode: "upi" });
    expect(res.purchaseCode).toBe("P-0001");
    expect(res.phones).toHaveLength(2);
    expect(res.purchases![0].totalCost).toBe(120000);
    expect(res.supplierPayments![0].amount).toBe(50000);
    expect((await buy()).purchaseCode).toBe("P-0002");
  });

  it("refuses an IMEI that's already in the system — as IMEI 1 or IMEI 2", async () => {
    const first = sealed();
    await buy([first]);
    await expect(buy([sealed({ imei1: first.imei1 })])).rejects.toThrow(/already in the system/);
    await expect(buy([sealed({ imei2: first.imei1 })])).rejects.toThrow(/already in the system/);
  });

  it("refuses the same IMEI twice in one purchase, and saves nothing", async () => {
    const p = sealed();
    await expect(buy([p, { ...p }])).rejects.toThrow(/entered twice/);
    expect(await count("select count(*)::int n from phones")).toBe(0);
    expect(await count("select count(*)::int n from suppliers")).toBe(0);
  });

  it("refuses an invalid phone and says which one", async () => {
    await expect(buy([sealed(), used({ grade: "C" })])).rejects.toThrow(/Phone 2: Grade C needs a remark/);
  });

  it("refuses paying a supplier more than the purchase total", async () => {
    await expect(buy([sealed()], { paidNow: 70000 })).rejects.toThrow(/more than the purchase total/);
  });

  it("a walk-in seller must give an ID (mobile is optional)", async () => {
    await expect(db.tx((q) => svc.addPurchase(q, OWNER, { supplier: { name: "Asif", kind: "walk_in" }, phones: [used()] }))).rejects.toThrow(/ID/);
    await expect(
      db.tx((q) => svc.addPurchase(q, OWNER, { supplier: { name: "Asif", kind: "walk_in", phone: "9876543210" }, phones: [used()] })),
    ).rejects.toThrow(/ID/);
    const ok = await db.tx((q) =>
      svc.addPurchase(q, OWNER, { supplier: { name: "Asif", kind: "walk_in", phone: "9876543210", idType: "Aadhaar", idNumber: "XXXX 1234" }, phones: [used()] }),
    );
    expect(ok.suppliers![0]).toMatchObject({ kind: "walk_in", idType: "Aadhaar" });
  });
});

describe("selling", () => {
  it("sells a phone, makes bill IQ-0001 and records the payment", async () => {
    const { phones } = await buy();
    const res = await sell(STAFF, { lines: [{ phoneId: phones![0].id, price: 65000 }], paidNow: 65000, mode: "upi" });
    expect(res.code).toBe("IQ-0001");
    expect(res.phones![0]).toMatchObject({ stage: "sold", soldPrice: 65000, saleId: res.saleId });
    expect(res.buyerPayments![0].amount).toBe(65000);
    expect(res.sales![0].token.length).toBeGreaterThan(10);
  });

  it("can't sell the same phone twice", async () => {
    const { phones } = await buy();
    await sell(OWNER, { lines: [{ phoneId: phones![0].id, price: 65000 }] });
    await expect(sell(OWNER, { lines: [{ phoneId: phones![0].id, price: 65000 }] })).rejects.toThrow(/already sold/);
  });

  it("can't put the same phone on one bill twice", async () => {
    const { phones } = await buy();
    const id = phones![0].id;
    await expect(sell(OWNER, { lines: [{ phoneId: id, price: 65000 }, { phoneId: id, price: 65000 }] })).rejects.toThrow(/twice/);
  });

  it("price floor: staff and manager can never sell below cost", async () => {
    const { phones } = await buy();
    const line = [{ phoneId: phones![0].id, price: 59999 }];
    await expect(sell(STAFF, { lines: line })).rejects.toThrow(/lowest price/);
    await expect(sell(MANAGER, { lines: line, allowBelowCost: true })).rejects.toThrow(/too low/);
    // the message never reveals the buying price
    await expect(sell(STAFF, { lines: line })).rejects.not.toThrow(/60,000/);
  });

  it("price floor: the owner can allow it, and the bill records that", async () => {
    const { phones } = await buy();
    const line = [{ phoneId: phones![0].id, price: 59000 }];
    await expect(sell(OWNER, { lines: line })).rejects.toThrow(/too low/);
    const res = await sell(OWNER, { lines: line, allowBelowCost: true });
    expect(res.sales![0].overrideBy).toBe("Owner");
  });

  it("selling at exactly the buying price is allowed", async () => {
    const { phones } = await buy();
    await expect(sell(MANAGER, { lines: [{ phoneId: phones![0].id, price: 60000 }] })).resolves.toBeTruthy();
  });

  it("staff sell at the selling price, or bargain down only to the lowest price the owner set", async () => {
    const { phones } = await buy([sealed(), sealed({ minPrice: 62000 })]);
    const [fixed, range] = phones!;
    await expect(sell(STAFF, { lines: [{ phoneId: fixed.id, price: 64000 }] })).rejects.toThrow(/lowest price for this phone is ₹65,000/);
    await expect(sell(STAFF, { lines: [{ phoneId: range.id, price: 61999 }] })).rejects.toThrow(/lowest price for this phone is ₹62,000/);
    await expect(sell(STAFF, { lines: [{ phoneId: range.id, price: 62000 }] })).resolves.toBeTruthy();
  });

  it("the lowest price can't be below cost or above the selling price", async () => {
    await expect(buy([sealed({ minPrice: 59000 })])).rejects.toThrow(/below the buying price/);
    await expect(buy([sealed({ minPrice: 66000 })])).rejects.toThrow(/above the selling price/);
  });

  it("a pre-owned phone can't be sold until it's unlocked and blacklist-checked", async () => {
    const { phones } = await buy([used({ lockOff: false, blacklistChecked: false })]);
    const id = phones![0].id;
    await expect(sell(OWNER, { lines: [{ phoneId: id, price: 45000 }] })).rejects.toThrow(/Find My/);
    await db.tx((q) => svc.updatePhone(q, OWNER, { ...used(), imei1: phones![0].imei1, imei2: phones![0].imei2, lockOff: true, blacklistChecked: false, id }));
    await expect(sell(OWNER, { lines: [{ phoneId: id, price: 45000 }] })).rejects.toThrow(/Sanchar Saathi/);
  });

  it("refuses paid-now more than the bill, and a buyer without a proper mobile", async () => {
    const { phones } = await buy();
    const line = [{ phoneId: phones![0].id, price: 65000 }];
    await expect(sell(OWNER, { lines: line, paidNow: 70000 })).rejects.toThrow(/Paid now/);
    await expect(sell(OWNER, { lines: line, buyer: { kind: "b2c", name: "X", phone: "123" } })).rejects.toThrow(/10-digit/);
    await expect(sell(OWNER, { lines: line, buyer: { kind: "b2b", name: "Tahir", phone: "9876543210" } })).rejects.toThrow(/Company name/);
  });

  it("a failed sale changes nothing (no half bills)", async () => {
    const { phones } = await buy([sealed(), sealed()]);
    await expect(
      sell(STAFF, { lines: [{ phoneId: phones![0].id, price: 65000 }, { phoneId: phones![1].id, price: 1 }] }),
    ).rejects.toThrow();
    expect(await count("select count(*)::int n from sales")).toBe(0);
    expect(await count("select count(*)::int n from phones where stage='sold'")).toBe(0);
    expect(await count("select count(*)::int n from buyers")).toBe(0);
  });

  it("a dealer can take many phones on one bill, paying part now and the rest later", async () => {
    const { phones } = await buy([sealed(), sealed(), sealed()]);
    const res = await sell(MANAGER, {
      buyer: { kind: "b2b", company: "Safa Store", name: "Tahir", phone: "9901122334", area: "Shivajinagar" },
      lines: phones!.map((p) => ({ phoneId: p.id, price: 64000 })),
      paidNow: 100000,
    });
    expect(res.sales![0].total).toBe(192000);
    await expect(db.tx((q) => svc.recordBuyerPayment(q, OWNER, { saleId: res.saleId, amount: 92001, mode: "cash" }))).rejects.toThrow(/Only ₹92,000 is due/);
    const pay = await db.tx((q) => svc.recordBuyerPayment(q, OWNER, { saleId: res.saleId, amount: 92000, mode: "cash" }));
    expect(pay.buyerPayments![0].amount).toBe(92000);
    await expect(db.tx((q) => svc.recordBuyerPayment(q, OWNER, { saleId: res.saleId, amount: 1, mode: "cash" }))).rejects.toThrow(/Only ₹0 is due/);
  });
});

describe("returns", () => {
  it("puts the phone back in stock, refunds, and the phone can be sold again", async () => {
    const { phones } = await buy();
    const id = phones![0].id;
    const sale = await sell(OWNER, { lines: [{ phoneId: id, price: 65000 }], paidNow: 65000 });
    await expect(db.tx((q) => svc.recordReturn(q, OWNER, { phoneId: id, reason: "Face ID", refund: 70000 }))).rejects.toThrow(/Refund can be at most ₹65,000/);
    const ret = await db.tx((q) => svc.recordReturn(q, OWNER, { phoneId: id, reason: "Face ID", refund: 65000 }));
    expect(ret.phones![0]).toMatchObject({ stage: "in_stock", saleId: undefined });
    const snap = await loadSnapshot(db.q);
    const m = saleMoney(snap.sales[0], snap.buyerPayments, snap.returns);
    expect(m).toMatchObject({ value: 0, paid: 0, due: 0 });
    const again = await sell(OWNER, { lines: [{ phoneId: id, price: 64000 }] });
    expect(again.code).toBe("IQ-0002");
    expect(sale.code).toBe("IQ-0001");
  });

  it("B2B: a returned phone comes off the bill; refund only what was overpaid", async () => {
    const { phones } = await buy([sealed(), sealed(), sealed()]);
    const sale = await sell(MANAGER, {
      buyer: { kind: "b2b", company: "Safa Store", name: "Tahir", phone: "9901122334" },
      lines: phones!.map((p) => ({ phoneId: p.id, price: 100000 })),
      paidNow: 100000,
    });
    // paid 1L of 3L; one phone back -> bill is 2L, still 1L due, nothing to refund
    expect(await svc.maxRefund(db.q, phones![0].id)).toBe(0);
    await expect(db.tx((q) => svc.recordReturn(q, OWNER, { phoneId: phones![0].id, reason: "dead pixel", refund: 1 }))).rejects.toThrow(/Nothing to refund/);
    await db.tx((q) => svc.recordReturn(q, OWNER, { phoneId: phones![0].id, reason: "dead pixel", refund: 0 }));
    let snap = await loadSnapshot(db.q);
    expect(saleMoney(snap.sales.find((s) => s.id === sale.saleId)!, snap.buyerPayments, snap.returns)).toMatchObject({ value: 200000, paid: 100000, due: 100000 });
    // they pay the rest, then return another phone: now 1L was overpaid and can be refunded
    await db.tx((q) => svc.recordBuyerPayment(q, OWNER, { saleId: sale.saleId, amount: 100000, mode: "upi" }));
    expect(await svc.maxRefund(db.q, phones![1].id)).toBe(100000);
    await db.tx((q) => svc.recordReturn(q, OWNER, { phoneId: phones![1].id, reason: "wrong colour", refund: 100000, accountId: "acc-bank" }));
    snap = await loadSnapshot(db.q);
    expect(saleMoney(snap.sales.find((s) => s.id === sale.saleId)!, snap.buyerPayments, snap.returns)).toMatchObject({ value: 100000, paid: 100000, due: 0 });
  });

  it("only a sold phone can be returned, and a reason is required", async () => {
    const { phones } = await buy();
    await expect(db.tx((q) => svc.recordReturn(q, OWNER, { phoneId: phones![0].id, reason: "x", refund: 0 }))).rejects.toThrow(/Only a sold phone/);
    await sell(OWNER, { lines: [{ phoneId: phones![0].id, price: 65000 }] });
    await expect(db.tx((q) => svc.recordReturn(q, OWNER, { phoneId: phones![0].id, reason: "  ", refund: 0 }))).rejects.toThrow(/reason/);
  });
});

describe("editing phones", () => {
  it("a sold phone's IMEI and buying price are locked", async () => {
    const { phones } = await buy();
    const p = phones![0];
    await sell(OWNER, { lines: [{ phoneId: p.id, price: 65000 }] });
    await expect(db.tx((q) => svc.updatePhone(q, OWNER, { ...sealed(), id: p.id, imei1: sealed().imei1 }))).rejects.toThrow(/can't be changed/);
  });

  it("history never writes the buying price (staff can read history)", async () => {
    const { phones } = await buy();
    const p = phones![0];
    const res = await db.tx((q) => svc.updatePhone(q, OWNER, { ...sealed(), imei1: p.imei1, id: p.id, cost: 61000, price: 67000 }));
    const last = res.phones![0].history.at(-1)!.text;
    expect(last).toMatch(/selling price ₹65,000 → ₹67,000/i);
    expect(last).toMatch(/buying price changed/);
    expect(last).not.toMatch(/61,000/);
  });

  it("editing can't steal another phone's IMEI", async () => {
    const { phones } = await buy([sealed(), sealed()]);
    await expect(db.tx((q) => svc.updatePhone(q, OWNER, { ...sealed(), id: phones![1].id, imei1: phones![0].imei1 }))).rejects.toThrow(/already in the system/);
  });
});

describe("suppliers", () => {
  it("records payments and refuses paying more than is due", async () => {
    const res = await buy([sealed()], { paidNow: 10000 });
    const id = res.purchases![0].id;
    await expect(db.tx((q) => svc.paySupplier(q, OWNER, { purchaseId: id, amount: 50001, mode: "bank" }))).rejects.toThrow(/Only ₹50,000/);
    await db.tx((q) => svc.paySupplier(q, OWNER, { purchaseId: id, amount: 50000, mode: "bank" }));
    expect(await count("select sum(amount)::int n from supplier_payments")).toBe(60000);
  });
});

describe("money accounts", () => {
  it("split payment at sale: each part lands in its own account; salesman and warranty are kept", async () => {
    const { phones } = await buy();
    const res = await sell(STAFF, {
      lines: [{ phoneId: phones![0].id, price: 65000 }],
      payments: [
        { accountId: "acc-upi", amount: 20000 },
        { accountId: "acc-bank", amount: 30000 },
      ],
      salesmanId: MANAGER.id,
      warranty: "1 month",
    });
    expect(res.buyerPayments!.map((p) => [p.accountId, p.mode, p.amount])).toEqual(expect.arrayContaining([["acc-upi", "upi", 20000], ["acc-bank", "bank", 30000]]));
    expect(res.sales![0]).toMatchObject({ salesman: "Manager", warranty: "1 month", by: "Counter" });
    const snap = await loadSnapshot(db.q);
    expect(saleMoney(snap.sales[0], snap.buyerPayments, snap.returns).due).toBe(15000);
  });

  it("several payments at once on a due bill, and on a supplier purchase", async () => {
    const { phones, purchases } = await buy([sealed()], { paidNow: 0 });
    const s = await sell(OWNER, { lines: [{ phoneId: phones![0].id, price: 65000 }] });
    const r = await db.tx((q) => svc.recordBuyerPayment(q, OWNER, { saleId: s.saleId, payments: [{ accountId: "acc-cash", amount: 5000 }, { accountId: "acc-upi", amount: 10000 }] }));
    expect(r.buyerPayments).toHaveLength(2);
    await expect(db.tx((q) => svc.recordBuyerPayment(q, OWNER, { saleId: s.saleId, payments: [{ accountId: "acc-cash", amount: 50001 }] }))).rejects.toThrow(/Only ₹50,000/);
    const sp = await db.tx((q) => svc.paySupplier(q, OWNER, { purchaseId: purchases![0].id, payments: [{ accountId: "acc-bank", amount: 40000 }, { accountId: "acc-cash", amount: 20000 }] }));
    expect(sp.supplierPayments!.map((p) => p.accountId).sort()).toEqual(["acc-bank", "acc-cash"]);
  });

  it("expenses come out of an account; a switched-off account can't be used", async () => {
    const e = await db.tx((q) => svc.saveExpense(q, OWNER, { category: "Rent", amount: 35000, accountId: "acc-bank" }));
    expect(e.expenses![0]).toMatchObject({ category: "Rent", amount: 35000, accountId: "acc-bank" });
    await db.tx((q) => svc.saveAccount(q, OWNER, { id: "acc-cash", name: "Cash counter", kind: "cash", active: false }));
    await expect(db.tx((q) => svc.saveExpense(q, OWNER, { category: "Tea & food", amount: 200, accountId: "acc-cash" }))).rejects.toThrow(/switched off/);
    await db.tx((q) => svc.deleteExpense(q, OWNER, { id: e.expenses![0].id }));
    expect(await count("select count(*)::int n from expenses")).toBe(0);
  });

  it("reminders are counted per bill", async () => {
    const { phones } = await buy();
    const s = await sell(OWNER, { lines: [{ phoneId: phones![0].id, price: 65000 }] });
    await db.tx((q) => svc.remindSale(q, OWNER, { saleId: s.saleId }));
    const r = await db.tx((q) => svc.remindSale(q, OWNER, { saleId: s.saleId }));
    expect(r.sales![0].reminders).toBe(2);
    expect(r.sales![0].lastRemindedAt).toBeTruthy();
  });
});

describe("who sees what", () => {
  it("staff never receive buying prices, suppliers, purchases or the activity log", async () => {
    await buy([sealed(), used()]);
    const snap = forRole(await loadSnapshot(db.q), "staff");
    expect(snap.phones.every((p) => p.cost === 0 && p.purchaseId === "")).toBe(true);
    expect(snap.suppliers).toBeUndefined();
    expect(snap.purchases).toBeUndefined();
    expect(snap.supplierPayments).toBeUndefined();
    expect(snap.activity).toBeUndefined();
    expect(snap.staff).toBeUndefined();
    expect(snap.expenses).toBeUndefined();
    expect(snap.accounts!.every((a) => a.opening === 0)).toBe(true);
    expect(JSON.stringify(snap)).not.toMatch(/Mobile Hub/);
    expect(snap.phones[0].history[0].text).toBe("Added to stock");
  });
  it("the role table: only owner sells below cost, staff can't add stock, edit, pay or see reports", async () => {
    const { can } = await import("@/lib/roles");
    expect(can("owner", "belowCost")).toBe(true);
    expect(can("manager", "belowCost")).toBe(false);
    for (const p of ["addStock", "editPhone", "payments", "suppliers", "reports", "viewMoney", "importStock", "staff", "settings", "returns"] as const)
      expect(can("staff", p)).toBe(false);
    for (const p of ["sell", "buyers"] as const) expect(can("staff", p)).toBe(true);
    for (const p of ["staff", "settings", "importStock", "reset"] as const) expect(can("manager", p)).toBe(false);
  });
  it("the manager sees money but not the staff list", async () => {
    await buy();
    const snap = forRole(await loadSnapshot(db.q), "manager");
    expect(snap.phones[0].cost).toBe(60000);
    expect(snap.suppliers).toHaveLength(1);
    expect(snap.staff).toBeUndefined();
  });
});

describe("staff & settings", () => {
  it("PINs must be 4 digits and new people need one", async () => {
    await expect(db.tx((q) => svc.saveStaff(q, OWNER, { name: "Ravi", role: "staff", pin: "12", active: true }))).rejects.toThrow(/4 digits/);
    await expect(db.tx((q) => svc.saveStaff(q, OWNER, { name: "Ravi", role: "staff", active: true }))).rejects.toThrow(/Set a 4-digit PIN/);
    const res = await db.tx((q) => svc.saveStaff(q, OWNER, { name: "Ravi", role: "staff", pin: "4321", active: true }));
    expect(res.staff!.map((s) => s.name)).toContain("Ravi");
  });
  it("the owner can't lock themselves out", async () => {
    await expect(db.tx((q) => svc.saveStaff(q, OWNER, { id: OWNER.id, name: "Owner", role: "manager", active: true }))).rejects.toThrow(/demote your own/);
  });
  it("bill prefix is cleaned up", async () => {
    const res = await db.tx((q) => svc.saveSettings(q, OWNER, { ...DEFAULT_SETTINGS, billPrefix: "iq-x 2" }));
    expect(res.settings!.billPrefix).toBe("IQX2");
  });
  it("bill settings: UPI ID, GSTIN, logo and colour are checked", async () => {
    const save = (x: Partial<typeof DEFAULT_SETTINGS>) => db.tx((q) => svc.saveSettings(q, OWNER, { ...DEFAULT_SETTINGS, ...x }));
    await expect(save({ upiId: "not a upi" })).rejects.toThrow(/UPI ID/);
    await expect(save({ gstin: "123" })).rejects.toThrow(/GSTIN/);
    await expect(save({ logo: "javascript:alert(1)" })).rejects.toThrow(/logo/);
    await expect(save({ logo: "data:image/png;base64," + "A".repeat(300_001) })).rejects.toThrow(/too big/);
    const ok = await save({ upiId: "iphoniq@okhdfcbank", gstin: "29abcde1234f1z5", accent: "red", billTitle: "Invoice", showPaidTo: false });
    expect(ok.settings).toMatchObject({ upiId: "iphoniq@okhdfcbank", gstin: "29ABCDE1234F1Z5", accent: "#3d36d9", billTitle: "Invoice", showPaidTo: false });
  });
});

describe("import & going live", () => {
  it("one purchase per supplier named in the sheet, reusing existing suppliers", async () => {
    await buy(); // creates "Mobile Hub"
    const res = await db.tx((q) =>
      svc.importStock(q, OWNER, {
        alreadyPaid: true,
        rows: [{ ...sealed(), supplierName: "mobile hub" }, { ...sealed(), supplierName: "SP Road" }, { ...used() }],
      }),
    );
    expect(res.imported).toBe(3);
    expect(res.codes).toHaveLength(3);
    expect(await count("select count(*)::int n from suppliers")).toBe(3); // Mobile Hub, SP Road, Opening stock
    expect(await count("select count(*)::int n from purchases p where (select coalesce(sum(amount),0) from supplier_payments s where s.purchase_id=p.id) <> p.total_cost")).toBe(1); // only the first, manual purchase
  });
  it("incomplete rows come in, can't be sold, and become sellable once filled in", async () => {
    const half = { ...used(), battery: undefined, grade: undefined, condition: undefined, price: 0 };
    const res = await db.tx((q) => svc.importStock(q, OWNER, { alreadyPaid: true, rows: [half, sealed()] }));
    expect(res.imported).toBe(2);
    expect(res.incomplete).toBe(1);
    const p = res.phones!.find((x) => x.imei1 === half.imei1)!;
    expect(p.missing).toEqual(expect.arrayContaining(["selling price", "grade", "condition", "battery"]));
    await expect(sell(OWNER, { lines: [{ phoneId: p.id, price: 45000 }] })).rejects.toThrow(/Details missing/);
    // fill in a bit: still blocked
    const step1 = await db.tx((q) => svc.updatePhone(q, OWNER, { ...half, id: p.id, battery: 88, price: 45000 }));
    expect(step1.phones![0].missing).toEqual(expect.arrayContaining(["grade", "condition"]));
    await expect(sell(OWNER, { lines: [{ phoneId: p.id, price: 45000 }] })).rejects.toThrow(/grade/);
    // fill in the rest: sellable, and the history says so
    const step2 = await db.tx((q) => svc.updatePhone(q, OWNER, { ...half, id: p.id, battery: 88, price: 45000, grade: "A", condition: "mint" }));
    expect(step2.phones![0].missing).toEqual([]);
    expect(step2.phones![0].history.at(-1)!.text).toMatch(/all details filled in/);
    await expect(sell(OWNER, { lines: [{ phoneId: p.id, price: 45000 }] })).resolves.toBeTruthy();
  });

  it("import still refuses a bad IMEI, and adding by hand still needs a complete phone", async () => {
    await expect(db.tx((q) => svc.importStock(q, OWNER, { alreadyPaid: false, rows: [{ ...sealed(), imei1: "123" }] }))).rejects.toThrow(/15 digits/);
    await expect(buy([{ ...sealed(), price: 0 }])).rejects.toThrow(/Selling price is missing/);
  });

  it("import makes one purchase per supplier per date, dated from the sheet", async () => {
    const res = await db.tx((q) =>
      svc.importStock(q, OWNER, {
        alreadyPaid: false,
        rows: [
          { ...sealed(), supplierName: "SP Road", date: "2026-11-20" },
          { ...sealed(), supplierName: "SP Road", date: "2026-11-20" },
          { ...sealed(), supplierName: "SP Road", date: "2026-11-25" },
          { ...sealed(), supplierName: "Hub" },
        ],
      }),
    );
    expect(res.codes).toHaveLength(3);
    const purchases = res.purchases!.map((p) => [p.count, p.date.slice(0, 10)]);
    expect(purchases).toEqual(expect.arrayContaining([[2, "2026-11-20"], [1, "2026-11-25"]]));
    expect(await count("select count(*)::int n from suppliers")).toBe(2);
  });

  it("clearing sample data needs START and keeps staff", async () => {
    await buy();
    await expect(db.tx((q) => svc.startLive(q, OWNER, { confirm: "start please" }))).rejects.toThrow(/START/);
    await db.tx((q) => svc.startLive(q, OWNER, { confirm: "start" }));
    expect(await count("select count(*)::int n from phones")).toBe(0);
    expect(await count("select count(*)::int n from staff")).toBe(3);
    // only the three basic accounts are left, all starting at zero
    expect(await count("select count(*)::int n from accounts where opening = 0 and active")).toBe(3);
    expect(await count("select count(*)::int n from accounts")).toBe(3);
    await expect(db.tx((q) => svc.assertSampleMode(q))).rejects.toThrow(/real data/);
  });
});

describe("sample shop data is consistent", () => {
  it("every sold phone is on a bill, nothing in stock is priced under cost, money adds up", async () => {
    await db.tx((q) => loadSampleData(q));
    const s = await loadSnapshot(db.q);
    expect(s.phones.length).toBeGreaterThan(100);
    for (const p of s.phones.filter((x) => x.stage === "sold")) expect(s.sales.find((x) => x.id === p.saleId)?.lines.some((l) => l.phoneId === p.id)).toBe(true);
    expect(s.phones.filter((p) => p.stage === "in_stock" && p.price < p.cost)).toEqual([]);
    for (const sale of s.sales) {
      expect(sale.total).toBe(sale.lines.reduce((a, l) => a + l.price, 0));
      expect(saleMoney(sale, s.buyerPayments, s.returns).due).toBeGreaterThanOrEqual(0);
      for (const l of sale.lines) {
        const p = s.phones.find((x) => x.id === l.phoneId)!;
        if (p.stage === "sold" && p.saleId === sale.id) expect(sellProblems({ ...p, stage: "in_stock" })).toEqual([]);
      }
    }
    expect(new Set(s.phones.map((p) => p.imei1)).size).toBe(s.phones.length);
  });
});

describe("adding phones to an existing bill", () => {
  it("adds phones, raises the total, takes money, and marks them added", async () => {
    const { phones } = await buy([sealed(), sealed(), sealed()]);
    const s = await sell(OWNER, { lines: [{ phoneId: phones![0].id, price: 65000 }], paidNow: 65000, mode: "upi" });
    const r = await db.tx((q) =>
      svc.addToSale(q, STAFF, {
        saleId: s.saleId,
        lines: [
          { phoneId: phones![1].id, price: 65000 },
          { phoneId: phones![2].id, price: 65000 },
        ],
        payments: [{ accountId: "acc-bank", amount: 100000 }],
      }),
    );
    expect(r.code).toBe(s.code);
    const sale = r.sales![0];
    expect(sale.total).toBe(195000);
    expect(sale.lines).toHaveLength(3);
    expect(sale.lines.filter((l) => l.addedAt)).toHaveLength(2);
    expect(r.phones!.every((p) => p.stage === "sold" && p.saleId === s.saleId)).toBe(true);
    const snap = await loadSnapshot(db.q);
    expect(saleMoney(snap.sales[0], snap.buyerPayments, snap.returns).due).toBe(30000);
  });

  it("same checks as a sale: no sold phone, staff floor, no overpaying", async () => {
    const { phones } = await buy([sealed(), sealed(), sealed()]);
    const s = await sell(OWNER, { lines: [{ phoneId: phones![0].id, price: 65000 }] });
    const add = (u = OWNER, input: Partial<Parameters<typeof svc.addToSale>[2]> = {}) =>
      db.tx((q) => svc.addToSale(q, u, { saleId: s.saleId, lines: [{ phoneId: phones![1].id, price: 65000 }], ...input }));
    await expect(add(OWNER, { lines: [{ phoneId: phones![0].id, price: 65000 }] })).rejects.toThrow(/sold/i);
    await expect(add(STAFF, { lines: [{ phoneId: phones![1].id, price: 60000 }] })).rejects.toThrow(/lowest price/);
    await expect(add(OWNER, { payments: [{ accountId: "acc-cash", amount: 130001 }] })).rejects.toThrow(/more than what's due/);
    await expect(db.tx((q) => svc.addToSale(q, OWNER, { saleId: "nope", lines: [{ phoneId: phones![1].id, price: 65000 }] }))).rejects.toThrow(/no longer exists/);
    // nothing changed after the refusals
    expect(await count("select total::int n from sales")).toBe(65000);
  });

  it("a phone returned from the bill can't be added back to it", async () => {
    const { phones } = await buy([sealed()]);
    const s = await sell(OWNER, { lines: [{ phoneId: phones![0].id, price: 65000 }] });
    await db.tx((q) => svc.recordReturn(q, OWNER, { phoneId: phones![0].id, reason: "Changed mind", refund: 0 }));
    await expect(db.tx((q) => svc.addToSale(q, OWNER, { saleId: s.saleId, lines: [{ phoneId: phones![0].id, price: 65000 }] }))).rejects.toThrow(/came back/);
  });
});

describe("login PIN", () => {
  it("5 wrong PINs lock the login for 15 minutes; a right PIN resets the count", async () => {
    const t = Date.now();
    expect((await svc.checkPin(db.q, OWNER.id, "1111", t)).ok).toBe(true);
    const wrong = await svc.checkPin(db.q, OWNER.id, "0000", t);
    expect(wrong).toMatchObject({ ok: false, error: expect.stringMatching(/4 tries left/) });
    expect((await svc.checkPin(db.q, OWNER.id, "1111", t)).ok).toBe(true); // count back to zero
    for (let i = 0; i < 4; i++) await svc.checkPin(db.q, OWNER.id, "0000", t);
    expect(await svc.checkPin(db.q, OWNER.id, "0000", t)).toMatchObject({ ok: false, error: expect.stringMatching(/locked for 15 min/) });
    // even the right PIN is refused while locked
    expect(await svc.checkPin(db.q, OWNER.id, "1111", t + 60_000)).toMatchObject({ ok: false, error: expect.stringMatching(/Try again in 14 min/) });
    // after 15 minutes it works again
    expect((await svc.checkPin(db.q, OWNER.id, "1111", t + 16 * 60_000)).ok).toBe(true);
  });

  it("many guesses at once still lock after 5", async () => {
    const t = Date.now();
    const res = await Promise.all(Array.from({ length: 12 }, (_, i) => svc.checkPin(db.q, STAFF.id, String(1000 + i).padStart(4, "0"), t)));
    expect(res.filter((r) => !r.ok && /tries? left/.test(r.error)).length).toBeLessThanOrEqual(4);
    expect((await svc.checkPin(db.q, STAFF.id, "1111", t)).ok).toBe(false);
  });

  it("the owner setting a new PIN unlocks a locked login", async () => {
    const t = Date.now();
    for (let i = 0; i < 5; i++) await svc.checkPin(db.q, STAFF.id, "0000", t);
    await db.tx((q) => svc.saveStaff(q, OWNER, { id: STAFF.id, name: STAFF.name, role: "staff", pin: "4321", active: true }));
    expect((await svc.checkPin(db.q, STAFF.id, "4321", t)).ok).toBe(true);
  });
});

describe("paid-to accounts", () => {
  it("a manager can add an account with a holder name; only the owner sets opening balances", async () => {
    const m = await db.tx((q) => svc.saveAccount(q, MANAGER, { name: "GPay", kind: "upi", holder: "Rahul", opening: 50000, active: true }));
    const acc = m.accounts!.find((a) => a.id === m.accountId)!;
    expect(acc).toMatchObject({ name: "GPay", holder: "Rahul", kind: "upi", opening: 0 });
    // the manager renaming it can't change the opening balance either
    await db.tx((q) => svc.saveAccount(q, OWNER, { id: acc.id, name: "GPay", kind: "upi", holder: "Rahul", opening: 7000, active: true }));
    const r = await db.tx((q) => svc.saveAccount(q, MANAGER, { id: acc.id, name: "GPay shop", kind: "upi", holder: "Rahul", opening: 1, active: true }));
    expect(r.accounts!.find((a) => a.id === acc.id)).toMatchObject({ name: "GPay shop", opening: 7000 });
  });

  it("no two accounts with the same name and holder", async () => {
    await db.tx((q) => svc.saveAccount(q, OWNER, { name: "PhonePe", kind: "upi", holder: "Imran", active: true }));
    await expect(db.tx((q) => svc.saveAccount(q, OWNER, { name: "phonepe", kind: "upi", holder: "imran", active: true }))).rejects.toThrow(/already an account/);
    // same name, different person is fine
    const ok = await db.tx((q) => svc.saveAccount(q, OWNER, { name: "PhonePe", kind: "upi", holder: "Rahul", active: true }));
    expect(ok.accountId).toBeTruthy();
  });

  it("a new account takes payments, and they show on the account", async () => {
    const { accountId } = await db.tx((q) => svc.saveAccount(q, OWNER, { name: "HDFC current", kind: "bank", holder: "Owner", active: true }));
    const { phones } = await buy();
    const s = await sell(STAFF, { lines: [{ phoneId: phones![0].id, price: 65000 }], payments: [{ accountId, amount: 65000 }] });
    expect(s.buyerPayments![0]).toMatchObject({ accountId, mode: "bank", amount: 65000 });
  });

  it("staff can't manage accounts; manager and owner can", async () => {
    const { can } = await import("@/lib/roles");
    expect(can("staff", "accounts")).toBe(false);
    expect(can("manager", "accounts")).toBe(true);
    expect(can("owner", "accounts")).toBe(true);
  });
});
