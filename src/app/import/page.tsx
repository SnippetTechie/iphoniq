"use client";

import { useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Upload } from "lucide-react";
import { useStore } from "@/lib/data/store";
import { downloadTemplate, parseImport, readSheet, type ParsedRow } from "@/lib/data/excel";
import { phoneTitle, STATUS } from "@/lib/data/types";
import { rupees } from "@/lib/format";
import { sum } from "@/lib/data/selectors";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/fields";
import { Imei } from "@/components/pills";
import { cn } from "@/lib/utils";

export default function ImportPage() {
  const dataMode = useStore((s) => s.dataMode);
  const phones = useStore((s) => s.phones);
  const importStock = useStore((s) => s.importStock);
  const startLive = useStore((s) => s.startLive);
  const [rows, setRows] = useState<ParsedRow[] | null>(null);
  const [fileName, setFileName] = useState("");
  const [checked, setChecked] = useState(true);
  const [paid, setPaid] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState("");

  const known = new Set(phones.flatMap((p) => [p.imei1, p.imei2].filter(Boolean) as string[]));
  const withDb = rows?.map((r) => (r.data && known.has(r.data.imei1) ? { ...r, problems: [...r.problems, "Already in the system"] } : r));
  const good = withDb?.filter((r) => !r.problems.length && r.data) ?? [];
  const bad = withDb?.filter((r) => r.problems.length) ?? [];

  async function onFile(f: File) {
    setFileName(f.name);
    try {
      setRows(parseImport(await readSheet(f)));
    } catch {
      toast.error("Couldn't read that file. Save it as .xlsx or .csv and try again");
    }
  }

  return (
    <div>
      <PageHeader title="Import from Excel" sub="Bring in the stock the shop already has. Any column order works; common names like IMEI, Model, Colour, Buying price, Selling price are understood." />

      {dataMode === "sample" && (
        <section className="mb-6 rounded-[var(--radius-panel)] border border-st-booked/30 bg-st-booked-bg/50 p-5">
          <h2 className="font-display text-lg font-bold">Step 1 · Clear the sample data</h2>
          <p className="mt-1 text-[14.5px] text-ink-2">
            Removes all sample phones, sales, buyers and suppliers. Staff, PINs and shop settings stay. Bill numbers restart at 0001. This can&apos;t be undone.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Input value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Type START" className="w-40" />
            <Button
              variant="danger"
              disabled={confirm.trim().toUpperCase() !== "START" || busy}
              onClick={async () => {
                setBusy(true);
                const res = await startLive(confirm);
                setBusy(false);
                if (res.ok) toast.success("Sample data cleared. Now upload the shop's sheet");
                else toast.error(res.error);
              }}
            >
              Clear sample data
            </Button>
          </div>
        </section>
      )}

      <section className="rounded-[var(--radius-panel)] border border-line bg-surface p-5 sm:p-6">
        <h2 className="font-display text-lg font-bold">{dataMode === "sample" ? "Step 2 · " : ""}Upload the stock sheet</h2>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-brand px-5 py-3 font-semibold text-white hover:bg-brand-deep">
            <Upload className="size-4" /> Choose file
            <input type="file" accept=".xlsx,.xls,.csv" className="sr-only" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          </label>
          <button onClick={downloadTemplate} className="inline-flex items-center gap-2 text-sm font-semibold text-brand">
            <FileSpreadsheet className="size-4" /> Download a template
          </button>
          {fileName && <span className="text-sm text-ink-3">{fileName}</span>}
        </div>

        {withDb && (
          <>
            <div className="mt-5 grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl bg-st-ready-bg px-4 py-3 text-st-ready">
                <div className="flex items-center gap-1.5 text-[13px] font-semibold">
                  <CheckCircle2 className="size-4" /> Ready
                </div>
                <div className="font-display text-[26px] font-bold">{good.length}</div>
              </div>
              <div className={cn("rounded-xl px-4 py-3", bad.length ? "bg-st-booked-bg text-st-booked" : "bg-mist text-ink-3")}>
                <div className="flex items-center gap-1.5 text-[13px] font-semibold">
                  <AlertTriangle className="size-4" /> Need fixing (left out)
                </div>
                <div className="font-display text-[26px] font-bold">{bad.length}</div>
              </div>
              <div className="rounded-xl bg-mist px-4 py-3">
                <div className="text-[13px] font-semibold text-ink-3">Buying value</div>
                <div className="font-display text-[26px] font-bold">{rupees(sum(good, (r) => r.data!.cost))}</div>
              </div>
            </div>

            {bad.length > 0 && (
              <details className="mt-4 rounded-xl border border-st-booked/30" open={bad.length <= 10}>
                <summary className="cursor-pointer px-4 py-3 font-semibold text-st-booked">Rows that need fixing in the sheet</summary>
                <ul className="max-h-72 divide-y divide-line-soft overflow-y-auto px-4 pb-3 text-[13.5px]">
                  {bad.map((r) => (
                    <li key={r.row} className="py-2">
                      <b>Row {r.row}</b> {r.data?.model && `· ${r.data.model}`} {r.data?.imei1 && <span className="font-mono">· {r.data.imei1}</span>}
                      <div className="text-st-booked">{r.problems.join(" · ")}</div>
                    </li>
                  ))}
                </ul>
              </details>
            )}

            {good.length > 0 && (
              <>
                <div className="mt-4 max-h-80 overflow-y-auto rounded-xl border border-line">
                  <table className="w-full text-[13.5px]">
                    <tbody>
                      {good.slice(0, 200).map((r) => (
                        <tr key={r.row} className="border-b border-line-soft last:border-0">
                          <td className="px-3 py-2 text-ink-3">{r.row}</td>
                          <td className="px-3 py-2 font-semibold">{phoneTitle(r.data!)}</td>
                          <td className="px-3 py-2">
                            <Imei imei={r.data!.imei1} />
                          </td>
                          <td className="px-3 py-2">{STATUS[r.data!.status].short}{r.data!.grade ? ` · ${r.data!.grade}` : ""}</td>
                          <td className="px-3 py-2 text-right">{rupees(r.data!.cost)}</td>
                          <td className="px-3 py-2 text-right font-semibold">{rupees(r.data!.price)}</td>
                          <td className="px-3 py-2 text-ink-3">{r.data!.supplierName ?? "Opening stock"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {good.length > 200 && <p className="px-3 py-2 text-[13px] text-ink-3">…and {good.length - 200} more</p>}
                </div>
                <div className="mt-4 space-y-2 text-[14px]">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="size-4" />
                    Used phones in this sheet are already checked (Find My off, not blacklisted)
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} className="size-4" />
                    Suppliers are already paid for this stock
                  </label>
                </div>
                <Button
                  size="lg"
                  className="mt-4"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    const res = await importStock({
                      rows: good.map((r) => ({ ...r.data!, lockOff: checked || r.data!.status === "sealed" || r.data!.status === "seal_open", blacklistChecked: checked })),
                      alreadyPaid: paid,
                    });
                    setBusy(false);
                    if (res.ok) {
                      toast.success(`Brought in ${res.imported} phones (${res.codes.join(", ")})`);
                      setRows(null);
                      setFileName("");
                    } else toast.error(res.error);
                  }}
                >
                  {busy ? "Bringing in…" : `Bring in ${good.length} phones`}
                </Button>
              </>
            )}
          </>
        )}
      </section>
    </div>
  );
}
