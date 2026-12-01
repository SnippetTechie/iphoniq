"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { useStore } from "@/lib/data/store";
import { can } from "@/lib/roles";
import { ageMonths } from "@/lib/data/rules";
import { daysInStock } from "@/lib/data/selectors";
import { buyerLabel, CONDITIONS, CONTENTS, STATUS, type Phone } from "@/lib/data/types";
import { downloadSheet } from "@/lib/data/excel";
import { localDay } from "@/lib/format";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Ctx = { supplier: (p: Phone) => string; soldTo: (p: Phone) => string; i: number };
type Col = { key: string; label: string; money?: boolean; inLayout?: boolean; value: (p: Phone, c: Ctx) => string | number };

/** Same names and order as the shop's own stock sheet, so an export can be edited and imported again. */
const COLUMNS: Col[] = [
  { key: "sl", label: "Sl.no", inLayout: true, value: (_, c) => c.i + 1 },
  { key: "date", label: "Date", inLayout: true, value: (p) => new Date(p.addedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "2-digit" }) },
  { key: "brand", label: "Brand", inLayout: true, value: (p) => p.brand },
  { key: "model", label: "Model", inLayout: true, value: (p) => p.model },
  { key: "variant", label: "Variant", inLayout: true, value: (p) => (p.storage >= 1024 ? `${p.storage / 1024}TB` : p.storage || "") },
  { key: "colour", label: "Colour", inLayout: true, value: (p) => p.colour },
  { key: "imei", label: "Imei", inLayout: true, value: (p) => p.imei1 },
  { key: "imei2", label: "IMEI 2", value: (p) => p.imei2 ?? "" },
  { key: "bh", label: "BH", inLayout: true, value: (p) => p.battery ?? "" },
  { key: "cost", label: "Buying price", money: true, inLayout: true, value: (p) => p.cost || "" },
  { key: "price", label: "Selling price", inLayout: true, value: (p) => p.price || "" },
  { key: "min", label: "Lowest price", value: (p) => p.minPrice ?? "" },
  { key: "status", label: "Status", inLayout: true, value: (p) => STATUS[p.status].short },
  { key: "age", label: "Age of device", inLayout: true, value: (p) => (ageMonths(p.activatedOn) !== undefined ? `${ageMonths(p.activatedOn)} months` : "") },
  { key: "box", label: "Remarks", inLayout: true, value: (p) => CONTENTS[p.contents] },
  { key: "grade", label: "Grade", inLayout: true, value: (p) => p.grade ?? "" },
  { key: "condition", label: "Condition", value: (p) => (p.condition ? CONDITIONS[p.condition] : "") },
  { key: "note", label: "Condition remarks", inLayout: true, value: (p) => p.conditionNote ?? "" },
  { key: "supplier", label: "Supplier", money: true, inLayout: true, value: (p, c) => c.supplier(p) },
  { key: "warranty", label: "Warranty until", value: (p) => (p.warrantyUntil ? new Date(p.warrantyUntil).toLocaleDateString("en-IN") : "") },
  { key: "location", label: "Location", value: (p) => p.location },
  { key: "stage", label: "In stock / sold", value: (p) => (p.stage === "sold" ? "Sold" : "In stock") },
  { key: "days", label: "Days in stock", value: (p) => (p.stage === "in_stock" ? daysInStock(p) : "") },
  { key: "soldto", label: "Sold to", value: (p, c) => c.soldTo(p) },
  { key: "soldprice", label: "Sold for", value: (p) => p.soldPrice ?? "" },
  { key: "missing", label: "Details missing", value: (p) => p.missing.join(", ") },
];

/**
 * Excel export where you choose the columns. "Shop sheet layout" picks the same columns, in the same order, as the
 * import sheet, so an exported file can be corrected in Excel and brought back in.
 */
export function ExportButton({ phones, label = "Export Excel" }: { phones: Phone[]; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)} disabled={!phones.length}>
        <Download /> {label}
      </Button>
      <Sheet open={open} onOpenChange={setOpen} title="Export to Excel" side="center">
        {open && <ExportPanel phones={phones} onDone={() => setOpen(false)} />}
      </Sheet>
    </>
  );
}

function ExportPanel({ phones, onDone }: { phones: Phone[]; onDone: () => void }) {
  const user = useStore((s) => s.user)!;
  const purchases = useStore((s) => s.purchases);
  const suppliers = useStore((s) => s.suppliers);
  const sales = useStore((s) => s.sales);
  const buyers = useStore((s) => s.buyers);
  const money = can(user.role, "viewMoney");
  const available = COLUMNS.filter((c) => money || !c.money);
  const layout = available.filter((c) => c.inLayout).map((c) => c.key);
  const [picked, setPicked] = useState<string[]>(layout);

  const ctx = {
    supplier: (p: Phone) => suppliers.find((s) => s.id === purchases.find((x) => x.id === p.purchaseId)?.supplierId)?.name ?? "",
    soldTo: (p: Phone) => {
      const b = buyers.find((x) => x.id === sales.find((s) => s.id === p.saleId)?.buyerId);
      return b ? buyerLabel(b) : "";
    },
  };
  const isLayout = picked.length === layout.length && layout.every((k) => picked.includes(k));

  function download() {
    const cols = available.filter((c) => picked.includes(c.key));
    downloadSheet(
      `stock-${localDay()}.xlsx`,
      phones.map((p, i) => Object.fromEntries(cols.map((c) => [c.label, c.value(p, { ...ctx, i })]))),
      "Stock",
    );
    onDone();
  }

  return (
    <div className="p-5 pt-14 sm:p-7 sm:pt-14">
      <h2 className="font-display text-xl font-bold">Export {phones.length} phone{phones.length === 1 ? "" : "s"} to Excel</h2>
      <p className="mt-1 text-[14px] text-ink-2">Pick the columns. Untick anything you don&apos;t want in the file, like the buying price before sending it to a dealer.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button onClick={() => setPicked(layout)} className={cn("rounded-full border px-3 py-1.5 text-[13px] font-semibold", isLayout ? "border-brand bg-brand-soft text-brand-deep" : "border-line text-ink-2")}>
          Shop sheet layout (can be imported again)
        </button>
        {money && (
          <button
            onClick={() => setPicked(["sl", "brand", "model", "variant", "colour", "status", "bh", "grade", "box", "price"])}
            className="rounded-full border border-line px-3 py-1.5 text-[13px] font-semibold text-ink-2"
          >
            Price list for dealers (no buying price)
          </button>
        )}
        <button onClick={() => setPicked(available.map((c) => c.key))} className="rounded-full border border-line px-3 py-1.5 text-[13px] font-semibold text-ink-2">
          Everything
        </button>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3">
        {available.map((c) => (
          <label key={c.key} className="flex items-center gap-2 text-[14px]">
            <input
              type="checkbox"
              className="size-4"
              checked={picked.includes(c.key)}
              onChange={(e) => setPicked(e.target.checked ? available.filter((x) => x.key === c.key || picked.includes(x.key)).map((x) => x.key) : picked.filter((k) => k !== c.key))}
            />
            {c.label}
          </label>
        ))}
      </div>
      <Button size="lg" className="mt-5 w-full" disabled={!picked.length} onClick={download}>
        <Download /> Download {picked.length} column{picked.length === 1 ? "" : "s"}
      </Button>
    </div>
  );
}
