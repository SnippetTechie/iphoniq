"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Download, EyeOff, Lock, Share2 } from "lucide-react";
import { useStore } from "@/lib/data/store";
import { can } from "@/lib/roles";
import { ageMonths } from "@/lib/data/rules";
import { daysInStock } from "@/lib/data/selectors";
import { buyerLabel, CONDITIONS, CONTENTS, STATUS, type Phone } from "@/lib/data/types";
import { canShareFiles, saveFile, shareFile, sheetFile } from "@/lib/data/excel";
import { localDay } from "@/lib/format";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Ctx = { supplier: (p: Phone) => string; soldTo: (p: Phone) => string; i: number };
type Group = "phone" | "price" | "shop";
type Col = {
  key: string;
  label: string;
  group: Group;
  /** owner/manager only: never offered to staff */
  money?: boolean;
  /** the shop's own business, not for dealers, customers or suppliers */
  private?: boolean;
  /** part of the import layout (same names and order as the shop's stock sheet) */
  inLayout?: boolean;
  value: (p: Phone, c: Ctx) => string | number;
};

const gb = (p: Phone) => (p.storage >= 1024 ? `${p.storage / 1024}TB` : p.storage || "");

/** Same names and order as the shop's own stock sheet, so an export can be edited and imported again. */
const COLUMNS: Col[] = [
  { key: "sl", label: "Sl.no", group: "phone", inLayout: true, value: (_, c) => c.i + 1 },
  { key: "date", label: "Date", group: "shop", private: true, inLayout: true, value: (p) => new Date(p.addedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "2-digit" }) },
  { key: "brand", label: "Brand", group: "phone", inLayout: true, value: (p) => p.brand },
  { key: "model", label: "Model", group: "phone", inLayout: true, value: (p) => p.model },
  { key: "variant", label: "Variant", group: "phone", inLayout: true, value: gb },
  { key: "colour", label: "Colour", group: "phone", inLayout: true, value: (p) => p.colour },
  { key: "imei", label: "Imei", group: "phone", inLayout: true, value: (p) => p.imei1 },
  { key: "imei2", label: "IMEI 2", group: "phone", value: (p) => p.imei2 ?? "" },
  { key: "bh", label: "BH", group: "phone", inLayout: true, value: (p) => p.battery ?? "" },
  { key: "cost", label: "Buying price", group: "price", money: true, private: true, inLayout: true, value: (p) => p.cost || "" },
  { key: "price", label: "Selling price", group: "price", inLayout: true, value: (p) => p.price || "" },
  { key: "min", label: "Lowest price", group: "price", private: true, value: (p) => p.minPrice ?? "" },
  { key: "status", label: "Status", group: "phone", inLayout: true, value: (p) => STATUS[p.status].short },
  { key: "age", label: "Age of device", group: "phone", inLayout: true, value: (p) => (ageMonths(p.activatedOn) !== undefined ? `${ageMonths(p.activatedOn)} months` : "") },
  { key: "box", label: "Remarks", group: "phone", inLayout: true, value: (p) => CONTENTS[p.contents] },
  { key: "grade", label: "Grade", group: "phone", inLayout: true, value: (p) => p.grade ?? "" },
  { key: "condition", label: "Condition", group: "phone", value: (p) => (p.condition ? CONDITIONS[p.condition] : "") },
  { key: "note", label: "Condition remarks", group: "phone", inLayout: true, value: (p) => p.conditionNote ?? "" },
  { key: "supplier", label: "Supplier", group: "shop", money: true, private: true, inLayout: true, value: (p, c) => c.supplier(p) },
  { key: "warranty", label: "Warranty until", group: "shop", private: true, value: (p) => (p.warrantyUntil ? new Date(p.warrantyUntil).toLocaleDateString("en-IN") : "") },
  { key: "days", label: "Days in stock", group: "shop", private: true, value: (p) => (p.stage === "in_stock" ? daysInStock(p) : "") },
  { key: "stage", label: "In stock / sold", group: "shop", private: true, value: (p) => (p.stage === "sold" ? "Sold" : "In stock") },
  { key: "soldto", label: "Sold to", group: "shop", private: true, value: (p, c) => c.soldTo(p) },
  { key: "soldprice", label: "Sold for", group: "shop", private: true, value: (p) => p.soldPrice ?? "" },
  { key: "missing", label: "Details missing", group: "shop", private: true, value: (p) => p.missing.join(", ") },
];

const GROUPS: { key: Group; title: string }[] = [
  { key: "phone", title: "About the phone" },
  { key: "price", title: "Prices" },
  { key: "shop", title: "Shop's own records" },
];

type Preset = { key: string; label: string; hint: string; cols: string[]; title: boolean; money?: boolean };
const PRESETS: Preset[] = [
  {
    key: "dealer",
    label: "For dealers & customers",
    hint: "Phone details and selling price. No buying price, supplier, stock dates or warranty.",
    cols: ["sl", "brand", "model", "variant", "colour", "imei", "status", "bh", "age", "box", "grade", "note", "price"],
    title: true,
  },
  {
    key: "supplier",
    label: "For a supplier (no prices)",
    hint: "Just the phones: model, IMEI, status, battery and grade.",
    cols: ["sl", "brand", "model", "variant", "colour", "imei", "status", "bh", "grade", "box"],
    title: true,
  },
  {
    key: "layout",
    label: "Shop sheet (import again)",
    hint: "The same columns as the stock sheet, so it can be corrected in Excel and imported back.",
    cols: COLUMNS.filter((c) => c.inLayout).map((c) => c.key),
    title: false,
    money: true,
  },
];

const MEMORY = "iq-export-columns";
function remembered(): { cols: string[]; title: boolean } | null {
  try {
    const v = JSON.parse(localStorage.getItem(MEMORY) ?? "null");
    return v && Array.isArray(v.cols) ? v : null;
  } catch {
    return null;
  }
}

/**
 * Excel export where you choose the columns: ready-made choices for a dealer price list, a supplier, or the
 * shop's own sheet (which can be imported again), and private columns clearly marked.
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
  const settings = useStore((s) => s.settings);
  const purchases = useStore((s) => s.purchases);
  const suppliers = useStore((s) => s.suppliers);
  const sales = useStore((s) => s.sales);
  const buyers = useStore((s) => s.buyers);
  const money = can(user.role, "viewMoney");
  const available = COLUMNS.filter((c) => money || !c.money);
  const presets = PRESETS.filter((p) => money || !p.money);
  const [picked, setPicked] = useState<string[]>(() => (remembered()?.cols ?? PRESETS[0].cols).filter((k) => available.some((c) => c.key === k)));
  const [withTitle, setWithTitle] = useState(() => remembered()?.title ?? true);
  const [busy, setBusy] = useState(false);

  const ctx = {
    supplier: (p: Phone) => suppliers.find((s) => s.id === purchases.find((x) => x.id === p.purchaseId)?.supplierId)?.name ?? "",
    soldTo: (p: Phone) => {
      const b = buyers.find((x) => x.id === sales.find((s) => s.id === p.saleId)?.buyerId);
      return b ? buyerLabel(b) : "";
    },
  };
  const same = (a: string[], b: string[]) => a.length === b.length && a.every((k) => b.includes(k));
  const activePreset = presets.find((p) => same(p.cols.filter((k) => available.some((c) => c.key === k)), picked));
  const privatePicked = available.filter((c) => c.private && picked.includes(c.key));
  const shop = settings?.shopName || "iPhoniq";
  const dayLabel = new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

  function build() {
    const cols = available.filter((c) => picked.includes(c.key));
    try {
      localStorage.setItem(MEMORY, JSON.stringify({ cols: picked, title: withTitle }));
    } catch {
      /* private window: nothing to remember */
    }
    const name = `${shop.replace(/[^\w-]+/g, "-").toLowerCase()}-stock-${localDay()}.xlsx`;
    return sheetFile(
      name,
      phones.map((p, i) => Object.fromEntries(cols.map((c) => [c.label, c.value(p, { ...ctx, i })]))),
      "Stock",
      withTitle ? `${shop} · ${phones.length} phone${phones.length === 1 ? "" : "s"} · ${dayLabel}` : undefined,
    );
  }

  const toggle = (key: string, on: boolean) => setPicked(on ? available.filter((x) => x.key === key || picked.includes(x.key)).map((x) => x.key) : picked.filter((k) => k !== key));

  return (
    <div className="p-5 pt-14 sm:p-7 sm:pt-14">
      <h2 className="font-display text-xl font-bold">
        Export {phones.length} phone{phones.length === 1 ? "" : "s"}
      </h2>
      <p className="mt-1 text-[14px] text-ink-2">Choose who it&apos;s for, then untick anything you don&apos;t want in the file.</p>

      <div className="mt-4 grid gap-2">
        {presets.map((p) => (
          <button
            key={p.key}
            onClick={() => {
              setPicked(p.cols.filter((k) => available.some((c) => c.key === k)));
              setWithTitle(p.title);
            }}
            className={cn("rounded-xl border px-3.5 py-2.5 text-left transition", activePreset?.key === p.key ? "border-brand bg-brand-soft ring-2 ring-brand/15" : "border-line hover:border-ink-3")}
          >
            <span className="block text-[14.5px] font-semibold">{p.label}</span>
            <span className="block text-[12.5px] text-ink-3">{p.hint}</span>
          </button>
        ))}
      </div>

      {privatePicked.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-st-booked-bg px-3.5 py-2.5 text-[13px] text-st-booked">
          <span className="flex items-center gap-1.5">
            <Lock className="size-3.5" /> Includes the shop&apos;s own info: {privatePicked.map((c) => c.label).join(", ")}
          </span>
          <button onClick={() => setPicked(picked.filter((k) => !available.find((c) => c.key === k)?.private))} className="flex items-center gap-1 font-semibold underline underline-offset-2">
            <EyeOff className="size-3.5" /> Remove these
          </button>
        </div>
      )}

      <div className="mt-4 space-y-4">
        {GROUPS.map((g) => {
          const cols = available.filter((c) => c.group === g.key);
          if (!cols.length) return null;
          return (
            <div key={g.key}>
              <p className="eyebrow mb-1.5">{g.title}</p>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">
                {cols.map((c) => (
                  <label key={c.key} className="flex min-h-9 items-center gap-2 text-[14px]">
                    <input type="checkbox" className="size-[18px] shrink-0" checked={picked.includes(c.key)} onChange={(e) => toggle(c.key, e.target.checked)} />
                    <span className="min-w-0">{c.label}</span>
                    {c.private && <Lock className="size-3 shrink-0 text-st-booked" aria-label="shop's own info" />}
                  </label>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <label className="mt-4 flex items-center gap-2 text-[14px]">
        <input type="checkbox" className="size-[18px]" checked={withTitle} onChange={(e) => setWithTitle(e.target.checked)} />
        Shop name and date at the top
      </label>

      <div className="mt-5 grid gap-2 sm:grid-cols-2">
        <Button
          size="lg"
          className="w-full"
          disabled={!picked.length || busy}
          onClick={() => {
            saveFile(build());
            onDone();
          }}
        >
          <Download /> Download ({picked.length} column{picked.length === 1 ? "" : "s"})
        </Button>
        {canShareFiles() && (
          <Button
            size="lg"
            variant="outline"
            className="w-full"
            disabled={!picked.length || busy}
            onClick={async () => {
              setBusy(true);
              const ok = await shareFile(build(), `${shop} stock list, ${dayLabel}`);
              setBusy(false);
              if (ok) onDone();
              else toast("Not shared. You can download it instead.");
            }}
          >
            <Share2 /> Share (WhatsApp…)
          </Button>
        )}
      </div>
    </div>
  );
}
