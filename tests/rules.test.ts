import { describe, expect, it } from "vitest";
import { cleanImei, imeiProblem, luhnOk, withCheckDigit, prettyImei } from "@/lib/imei";
import { ageMonths, monthsAgo, normalisePhone, phoneProblems, sellProblems } from "@/lib/data/rules";
import { purchaseMoney, saleMoney, searchPhones, soldLines } from "@/lib/data/selectors";
import { parseImport } from "@/lib/data/excel";
import type { Phone, Sale } from "@/lib/data/types";
import { sealed, used } from "./helpers";

describe("IMEI", () => {
  it("accepts a real IMEI and rejects a one-digit typo", () => {
    expect(luhnOk("490154203237518")).toBe(true);
    expect(luhnOk("490154203237519")).toBe(false);
    expect(imeiProblem("490154203237519")).toMatch(/typo/);
  });
  it("explains a wrong length in plain words", () => {
    expect(imeiProblem("12345")).toBe("IMEI must be 15 digits (this has 5)");
    expect(imeiProblem("")).toBe("IMEI is missing");
  });
  it("cleans spaces and dashes, and builds a valid check digit", () => {
    expect(cleanImei("49 015420-323751 8")).toBe("490154203237518");
    expect(luhnOk(withCheckDigit("35000000000001"))).toBe(true);
    expect(prettyImei("490154203237518")).toBe("49 015420 323751 8");
  });
});

describe("phone rules", () => {
  it("a complete sealed phone has no problems", () => {
    expect(phoneProblems(sealed())).toEqual([]);
  });
  it("selling price can't be below buying price", () => {
    expect(phoneProblems(sealed({ cost: 50000, price: 49999 }))).toContain("Selling price can't be lower than the buying price");
    expect(phoneProblems(sealed({ cost: 50000, price: 50000 }))).toEqual([]); // equal is allowed
  });
  it("pre-owned needs grade, condition, age, and battery for iPhones", () => {
    const p = phoneProblems(used({ grade: undefined, condition: undefined, activatedOn: undefined, battery: undefined }));
    expect(p).toEqual(
      expect.arrayContaining([
        "Pre-owned phones need a grade (A, B or C)",
        "Pre-owned phones need a condition",
        "Pre-owned phones need the device age",
        "Pre-owned iPhones need the battery health",
      ]),
    );
    expect(phoneProblems(used({ brand: "Samsung", battery: undefined }))).toEqual([]);
  });
  it("grade B or C needs a remark saying why", () => {
    expect(phoneProblems(used({ grade: "B" })).join()).toMatch(/Grade B needs a remark/);
    expect(phoneProblems(used({ grade: "C", conditionNote: "ok" })).join()).toMatch(/Grade C needs a remark/);
    expect(phoneProblems(used({ grade: "B", conditionNote: "Light scratch on back" }))).toEqual([]);
  });
  it("IMEI 2 must be valid and different", () => {
    const p = sealed();
    expect(phoneProblems({ ...p, imei2: p.imei1 })).toContain("IMEI 2 is the same as IMEI 1");
    expect(phoneProblems({ ...p, imei2: "123" }).join()).toMatch(/IMEI 2 must be 15 digits/);
  });
  it("battery must be 1–100", () => {
    expect(phoneProblems(used({ battery: 120 }))).toContain("Battery health must be between 1 and 100");
  });
  it("sealed phones always come with the full kit and drop used-phone fields", () => {
    const n = normalisePhone({ ...used(), status: "sealed" });
    expect(n).toMatchObject({ contents: "full_kit", grade: undefined, battery: undefined, activatedOn: undefined });
  });
  it("blocks selling a locked or un-checked phone, and a sold one", () => {
    expect(sellProblems({ status: "pre_owned", lockOff: false, blacklistChecked: true, stage: "in_stock" })[0]).toMatch(/Find My/);
    expect(sellProblems({ status: "pre_owned", lockOff: true, blacklistChecked: false, stage: "in_stock" })[0]).toMatch(/Sanchar Saathi/);
    expect(sellProblems({ status: "activated", lockOff: false, blacklistChecked: false, stage: "in_stock" })[0]).toMatch(/Find My/);
    expect(sellProblems({ status: "sealed", lockOff: true, blacklistChecked: false, stage: "in_stock" })).toEqual([]);
    expect(sellProblems({ status: "sealed", lockOff: true, blacklistChecked: true, stage: "sold" })[0]).toMatch(/already sold/);
  });
  it("device age round-trips through months", () => {
    expect(ageMonths(monthsAgo(6))).toBe(6);
    expect(ageMonths(monthsAgo(0))).toBe(0);
  });
});

const phone = (over: Partial<Phone>): Phone => ({
  ...(sealed() as unknown as Phone),
  id: "p1",
  purchaseId: "pu",
  stage: "in_stock",
  addedAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  history: [],
  ...over,
});

describe("money", () => {
  const sale: Sale = {
    id: "s1",
    code: "IQ-0001",
    buyerId: "b",
    at: new Date().toISOString(),
    total: 100000,
    token: "t",
    lines: [
      { phoneId: "a", price: 60000, imei: "1", description: "A" },
      { phoneId: "b", price: 40000, imei: "2", description: "B" },
    ],
  };
  it("a part-paid bill shows what's still due", () => {
    const m = saleMoney(sale, [{ id: "x", saleId: "s1", amount: 30000, mode: "cash", at: "" }], []);
    expect(m).toMatchObject({ value: 100000, paid: 30000, due: 70000, status: "part" });
  });
  it("a returned phone comes off the bill, and its refund comes off what was paid", () => {
    const m = saleMoney(sale, [{ id: "x", saleId: "s1", amount: 100000, mode: "upi", at: "" }], [{ id: "r", saleId: "s1", phoneId: "b", refund: 40000, reason: "", at: "" }]);
    expect(m).toMatchObject({ value: 60000, paid: 60000, due: 0, status: "paid" });
  });
  it("supplier dues and lateness", () => {
    const p = { id: "pu", code: "P-1", supplierId: "s", date: "", totalCost: 50000, count: 1, dueDate: new Date(Date.now() - 3 * 86_400_000).toISOString() };
    expect(purchaseMoney(p, [{ id: "1", purchaseId: "pu", amount: 20000, mode: "bank", at: "" }])).toMatchObject({ due: 30000, status: "part", overdueDays: 3 });
  });
  it("sold lines leave out returned phones and work out profit", () => {
    const lines = soldLines([sale], [phone({ id: "a", cost: 55000 }), phone({ id: "b", cost: 35000 })], [{ id: "r", saleId: "s1", phoneId: "b", refund: 0, reason: "", at: "" }], 0);
    expect(lines.map((l) => [l.line.phoneId, l.profit])).toEqual([["a", 5000]]);
  });
});

describe("search", () => {
  const list = [phone({ id: "1", imei1: "350000000012345" }), phone({ id: "2", imei1: "351234500000007" }), phone({ id: "3", imei1: "350000000099999", model: "iPhone 15 Pro", colour: "Blue" })];
  it("IMEI digits match the end first, then anywhere", () => {
    expect(searchPhones(list, "12345").map((p) => p.id)).toEqual(["1", "2"]);
    expect(searchPhones(list, "99999").map((p) => p.id)).toEqual(["3"]);
  });
  it("words match model and colour in any order", () => {
    expect(searchPhones(list, "blue 15 pro").map((p) => p.id)).toEqual(["3"]);
  });
});

describe("Excel import", () => {
  it("understands the shop's own column names and status words", () => {
    const rows = parseImport([
      { "IMEI No": "490154203237518", "Model Name": "iPhone 15", Color: "Blue", GB: "128", Type: "Used", Grade: "a", Condition: "Mint", Battery: "88", "Age (months)": "6", "Purchase Price": "40,000", MRP: "₹45,000", Vendor: "SP Road" },
      { IMEI: "356938035643809", Model: "16 Pro", Colour: "Black", Storage: "256", Status: "Seal open", "Buying price": "90000", "Selling price": "95000" },
    ]);
    expect(rows[0].problems).toEqual([]);
    expect(rows[0].data).toMatchObject({ brand: "Apple", status: "pre_owned", grade: "A", condition: "mint", cost: 40000, price: 45000, supplierName: "SP Road", storage: 128 });
    expect(rows[1].data).toMatchObject({ model: "iPhone 16 Pro", status: "seal_open", storage: 256 });
  });
  it("flags bad rows and repeated IMEIs instead of guessing", () => {
    const rows = parseImport([
      { IMEI: "490154203237518", Model: "iPhone 15", Colour: "Blue", Storage: 128, Status: "Sealed", "Buying price": 1, "Selling price": 2 },
      { IMEI: "490154203237518", Model: "iPhone 15", Colour: "Blue", Storage: 128, Status: "Sealed", "Buying price": 1, "Selling price": 2 },
      { IMEI: "12", Model: "iPhone 15", Status: "whatever" },
    ]);
    expect(rows[1].problems.join()).toMatch(/Same IMEI as row 2/);
    expect(rows[2].problems.join()).toMatch(/Status not understood/);
    expect(rows[2].problems.join()).toMatch(/15 digits/);
  });
  it("skips empty rows", () => {
    expect(parseImport([{ IMEI: "", Model: "" }])).toEqual([]);
  });
});
