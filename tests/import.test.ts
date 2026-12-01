import { describe, expect, it } from "vitest";
import {
  findHeaderRow,
  guessMapping,
  parseAgeMonths,
  parseContents,
  parseDate,
  parseImport,
  parseMoney,
  parseRows,
  parseStatus,
  parseStorage,
  type Cell,
} from "@/lib/data/import-parse";
import { ageMonths, sellProblems } from "@/lib/data/rules";

// The client's own layout, exactly as they sent it (note the trailing spaces in "Colour ", "Imei ", "Remarks ").
const CLIENT_HEADERS = ["Sl.no", "Date", "Brand", "Model", "Variant", "Colour ", "Imei ", "BH", "Buying price", "Selling price", "Status", "Age of device", "Remarks ", "Grade", "Condition remarks", "Supplier"];
const CLIENT_ROW: Cell[] = ["1", "29th Nov 26", "Apple ", "iPhone 15", "128", "Blue", "356789012345672", "86", "41000", "45500", "Pre-owned", "10 months", "Box & Cable", "A", "Light scratch on back, screen clean", "SP Road Market"];

describe("the client's sheet layout", () => {
  it("maps every column to the right meaning", () => {
    const m = guessMapping(CLIENT_HEADERS, [CLIENT_ROW]);
    expect(Object.fromEntries(CLIENT_HEADERS.map((h, i) => [h.trim(), m[i]]))).toEqual({
      "Sl.no": "ignore",
      Date: "date",
      Brand: "brand",
      Model: "model",
      Variant: "storage",
      Colour: "colour",
      Imei: "imei1",
      BH: "battery",
      "Buying price": "cost",
      "Selling price": "price",
      Status: "status",
      "Age of device": "age",
      Remarks: "contents", // "Box & Cable" is about the box, not the condition
      Grade: "grade",
      "Condition remarks": "note",
      Supplier: "supplier",
    });
  });

  it("reads their example row into a complete, sellable phone", () => {
    const [r] = parseRows([CLIENT_ROW], guessMapping(CLIENT_HEADERS, [CLIENT_ROW]), 2);
    expect(r.hard).toEqual([]);
    expect(r.missing).toEqual([]);
    expect(r.data).toMatchObject({
      imei1: "356789012345672",
      brand: "Apple",
      model: "iPhone 15",
      storage: 128,
      colour: "Blue",
      status: "pre_owned",
      contents: "full_kit",
      grade: "A",
      condition: "light_scratches", // read from the condition remark
      conditionNote: "Light scratch on back, screen clean",
      battery: 86,
      cost: 41000,
      price: 45500,
      supplierName: "SP Road Market",
      date: "2026-11-29",
    });
    expect(ageMonths(r.data!.activatedOn)).toBe(10);
  });
});

describe("messy sheets", () => {
  it("finds the header row under a title and a blank row", () => {
    const rows: Cell[][] = [["iPhoniq stock list"], [], ["Imei", "Model", "Status"], ["490154203237518", "iPhone 15", "Sealed"]];
    expect(findHeaderRow(rows)).toBe(2);
  });

  it("an IMEI typed as a number stays exact", () => {
    const rows = parseImport([{ IMEI: 490154203237518, Model: "iPhone 15", Status: "Sealed", Colour: "Blue", Storage: 128, "Buying price": 1000, "Selling price": 1200 }]);
    expect(rows[0].data!.imei1).toBe("490154203237518");
    expect(rows[0].hard).toEqual([]);
  });

  it("rows with details missing still come in, marked with what's missing", () => {
    const rows = parseImport([{ IMEI: "490154203237518", Model: "iPhone 13", Status: "used", Grade: "B" }]);
    expect(rows[0].hard).toEqual([]);
    expect(rows[0].missing).toEqual(expect.arrayContaining(["colour", "storage", "buying price", "selling price", "condition", "age", "battery", "why grade B"]));
  });

  it("only a bad IMEI, no model, no status or a repeat keeps a row out", () => {
    const rows = parseImport([
      { IMEI: "490154203237519", Model: "iPhone 15", Status: "Sealed" }, // typo
      { IMEI: "490154203237518", Model: "", Status: "Sealed" },
      { IMEI: "356938035643809", Model: "iPhone 15", Status: "" },
      { IMEI: "356938035643809", Model: "iPhone 15", Status: "whatever" },
      { IMEI: "352099001761481", Model: "iPhone 15", Status: "Sealed" },
      { IMEI: "352099001761481", Model: "iPhone 15", Status: "Sealed" },
    ]);
    expect(rows[0].hard.join()).toMatch(/typo/);
    expect(rows[1].hard.join()).toMatch(/Model is missing/);
    expect(rows[2].hard.join()).toMatch(/Status is empty/);
    expect(rows[3].hard.join()).toMatch(/“whatever” not understood/);
    expect(rows[4].hard).toEqual([]);
    expect(rows[5].hard.join()).toMatch(/Same IMEI as row 6/);
  });

  it("a plain 'Remarks' column with condition words goes to the condition remark", () => {
    const h = ["IMEI", "Model", "Status", "Remarks"];
    const m = guessMapping(h, [["1", "x", "used", "Small dent on corner"], ["2", "y", "used", "Screen scratches"]]);
    expect(m[3]).toBe("note");
  });

  it("skips empty rows", () => {
    expect(parseRows([["", "", ""]], ["imei1", "model", "status"], 2)).toEqual([]);
  });

  it("a phone imported with details missing can't be sold", () => {
    expect(sellProblems({ status: "pre_owned", lockOff: true, blacklistChecked: true, stage: "in_stock", missing: ["battery", "grade"] })[0]).toBe("Details missing: battery, grade");
  });
});

describe("a very simple shop sheet", () => {
  const headers = ["Sr No", "Mobile", "IMEI No", "Color", "GB", "Rate", "Condition"];
  const rows: Cell[][] = [
    ["1", "iPhone 15", "356938035643809", "Blue", "128", "52000", "Used"],
    ["2", "iPhone 16 Pro", "352099001761481", "Black", "256", "98000", "New"],
  ];

  it("a 'Condition' column holding New / Used is read as the status", () => {
    const m = guessMapping(headers, rows);
    expect(m[6]).toBe("status");
    expect(m[5]).toBe("price");
    const parsed = parseRows(rows, m, 2, { defaultStatus: "pre_owned" });
    expect(parsed.map((r) => [r.data!.status, r.hard])).toEqual([
      ["pre_owned", []],
      ["sealed", []],
    ]);
    // the sealed one only lacks the buying price; the used one also needs grade, condition, age, battery
    expect(parsed[1].missing).toEqual(["buying price"]);
    expect(parsed[0].missing).toEqual(expect.arrayContaining(["buying price", "grade", "battery"]));
  });

  it("no status column at all: everything comes in with the status you pick", () => {
    const h = headers.slice(0, 6);
    const r = rows.map((x) => x.slice(0, 6));
    expect(parseRows(r, guessMapping(h, r), 2).every((p) => p.hard.join().includes("Status is empty"))).toBe(true);
    const parsed = parseRows(r, guessMapping(h, r), 2, { defaultStatus: "pre_owned" });
    expect(parsed.every((p) => p.hard.length === 0 && p.data!.status === "pre_owned")).toBe(true);
  });

  it("a real condition column (scratches, mint) stays the condition", () => {
    const m = guessMapping(["IMEI", "Model", "Status", "Condition"], [["1", "x", "used", "Light scratches"], ["2", "y", "used", "Mint"]]);
    expect(m[2]).toBe("status");
    expect(m[3]).toBe("condition");
  });
});

describe("reading loose values", () => {
  it.each([
    ["10 months", 10],
    ["1 year", 12],
    ["1.5 yrs", 18],
    ["2 yrs 3 months", 27],
    ["6m", 6],
    ["8", 8],
    ["new", 0],
    ["3 weeks", 1],
  ])("age %s → %d months", (v, n) => expect(parseAgeMonths(v)).toBe(n));

  it.each([
    ["Box & Cable", "full_kit"],
    ["Box + charger", "full_kit"],
    ["Full kit", "full_kit"],
    ["Box only", "box_only"],
    ["Box", "box_only"],
    ["Only device", "device_only"],
    ["device only", "device_only"],
    ["No box", "device_only"],
    ["Charger only", "device_only"],
  ])("box %s → %s", (v, c) => expect(parseContents(v)).toBe(c));

  it.each([
    ["Pre-owned", "pre_owned"],
    ["used", "pre_owned"],
    ["Second hand", "pre_owned"],
    ["Sealed", "sealed"],
    ["New", "sealed"],
    ["Seal open", "seal_open"],
    ["Non-activated", "seal_open"],
    ["Activated", "activated"],
    ["ACT", "activated"],
    ["Unused", "activated"],
  ])("status %s → %s", (v, s) => expect(parseStatus(v)).toBe(s));

  it.each([
    ["29th Nov 26", "2026-11-29"],
    ["29/11/2026", "2026-11-29"],
    ["1-12-26", "2026-12-01"],
    ["2026-11-29", "2026-11-29"],
    ["Nov 29, 2026", "2026-11-29"],
    ["31/02/2026", undefined],
  ])("date %s → %s", (v, d) => expect(parseDate(v)).toBe(d));

  it("dates that are real Excel dates", () => {
    expect(parseDate(new Date(2026, 10, 29))).toBe("2026-11-29");
    expect(parseDate(46355)).toBe("2026-11-29"); // Excel serial number
  });

  it("money, storage and battery the way people type them", () => {
    expect(parseMoney("₹41,000")).toBe(41000);
    expect(parseMoney("41k")).toBe(41000);
    expect(parseMoney("45,500/-")).toBe(45500);
    expect(parseMoney("1.2L")).toBe(120000);
    expect(parseMoney("ask")).toBe(0);
    expect(parseStorage("128GB")).toEqual({ storage: 128 });
    expect(parseStorage("1TB")).toEqual({ storage: 1024 });
    expect(parseStorage("8/128")).toEqual({ ram: 8, storage: 128 });
  });
});

describe("export → edit in Excel → import again", () => {
  it("the shop sheet layout export reads back as the same phones", () => {
    const headers = ["Sl.no", "Date", "Brand", "Model", "Variant", "Colour", "Imei", "BH", "Buying price", "Selling price", "Status", "Age of device", "Remarks", "Grade", "Condition remarks", "Supplier", "Lowest price"];
    const row: Cell[] = [1, "29 Nov 26", "Apple", "iPhone 15", 128, "Blue", "356938035643809", 86, 41000, 45500, "Pre-owned", "10 months", "Box + accessories", "A", "Light scratch on back, screen clean", "SP Road Market", 44000];
    const m = guessMapping(headers, [row]);
    const [r] = parseRows([row], m, 2);
    expect(r.hard).toEqual([]);
    expect(r.missing).toEqual([]);
    expect(r.data).toMatchObject({ imei1: "356938035643809", storage: 128, contents: "full_kit", grade: "A", battery: 86, cost: 41000, price: 45500, minPrice: 44000, supplierName: "SP Road Market", date: "2026-11-29" });
  });
});
