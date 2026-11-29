"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Info, Upload, XCircle } from "lucide-react";
import { useStore } from "@/lib/data/store";
import { downloadTemplate, readSheetRows } from "@/lib/data/excel";
import { FIELDS, findHeaderRow, guessMapping, parseRows, type Cell, type Field } from "@/lib/data/import-parse";
import { phoneTitle, STATUS, STATUS_ORDER, type PhoneStatus } from "@/lib/data/types";
import { rupees } from "@/lib/format";
import { sum } from "@/lib/data/selectors";
import { PageHeader, Panel } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/fields";
import { TableTabs } from "@/components/ui/data-table";
import { Imei } from "@/components/pills";
import { cn } from "@/lib/utils";

type Sheet = { rows: Cell[][]; fileName: string; sheetName: string };
type View = "ready" | "missing" | "bad";

const cellText = (c: Cell) => (c instanceof Date ? c.toLocaleDateString("en-IN") : String(c ?? "")).trim();

export default function ImportPage() {
  const dataMode = useStore((s) => s.dataMode);
  const startLive = useStore((s) => s.startLive);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [headerRow, setHeaderRow] = useState(0);
  const [mapping, setMapping] = useState<Field[]>([]);
  const [defaultStatus, setDefaultStatus] = useState<PhoneStatus>("pre_owned");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);

  async function onFile(f: File) {
    try {
      const { rows, sheetName } = await readSheetRows(f);
      if (!rows.length) return toast.error("That sheet is empty");
      const h = findHeaderRow(rows);
      setSheet({ rows, fileName: f.name, sheetName });
      setHeaderRow(h);
      setMapping(guessMapping(rows[h], rows.slice(h + 1, h + 31)));
    } catch {
      toast.error("Couldn't read that file. Save it as .xlsx or .csv and try again");
    }
  }

  function changeHeaderRow(h: number) {
    if (!sheet) return;
    setHeaderRow(h);
    setMapping(guessMapping(sheet.rows[h], sheet.rows.slice(h + 1, h + 31)));
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Import from Excel"
        sub="Bring in the stock the shop already has. Any column names and order work. Phones with details missing still come in, marked “Needs details”, and can't be sold until someone fills them in."
        actions={
          <Button variant="outline" onClick={downloadTemplate}>
            <FileSpreadsheet /> Download the sheet layout
          </Button>
        }
      />

      {dataMode === "sample" && (
        <section className="rounded-[var(--radius-panel)] border border-st-booked/30 bg-st-booked-bg/50 p-5">
          <h2 className="font-display text-lg font-bold">Before go-live · Clear the sample data</h2>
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

      <Panel title="1 · Upload the stock sheet">
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-brand px-5 py-3 font-semibold text-white hover:bg-brand-deep">
            <Upload className="size-4" /> {sheet ? "Choose another file" : "Choose file"}
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              className="sr-only"
              onChange={(e) => {
                if (e.target.files?.[0]) void onFile(e.target.files[0]);
                e.target.value = "";
              }}
            />
          </label>
          {sheet ? (
            <span className="text-[14px] text-ink-2">
              <b>{sheet.fileName}</b> · sheet “{sheet.sheetName}” · {sheet.rows.length - headerRow - 1} rows
            </span>
          ) : (
            <span className="text-[14px] text-ink-3">.xlsx, .xls or .csv. Nothing is saved until you press “Bring in”.</span>
          )}
        </div>
      </Panel>

      {sheet && (
        <Columns
          sheet={sheet}
          headerRow={headerRow}
          onHeaderRow={changeHeaderRow}
          mapping={mapping}
          onMapping={setMapping}
          defaultStatus={defaultStatus}
          onDefaultStatus={setDefaultStatus}
        />
      )}
      {sheet && (
        <Preview
          key={`${sheet.fileName}-${headerRow}-${mapping.join()}-${defaultStatus}`}
          sheet={sheet}
          headerRow={headerRow}
          mapping={mapping}
          defaultStatus={defaultStatus}
          onDone={() => setSheet(null)}
        />
      )}
    </div>
  );
}

function Columns({
  sheet,
  headerRow,
  onHeaderRow,
  mapping,
  onMapping,
  defaultStatus,
  onDefaultStatus,
}: {
  sheet: Sheet;
  headerRow: number;
  onHeaderRow: (h: number) => void;
  mapping: Field[];
  onMapping: (m: Field[]) => void;
  defaultStatus: PhoneStatus;
  onDefaultStatus: (s: PhoneStatus) => void;
}) {
  const headers = sheet.rows[headerRow] ?? [];
  const samples = sheet.rows.slice(headerRow + 1, headerRow + 4);
  const used = new Set<Field>(mapping.filter((f) => f !== "ignore"));
  const needed: Field[] = ["imei1", "model"];
  const lacking = needed.filter((f) => !used.has(f));
  return (
    <Panel
      title="2 · Check the columns"
      action={
        <label className="flex items-center gap-2 text-[13px] text-ink-2">
          Header is row
          <Select value={headerRow} onChange={(e) => onHeaderRow(Number(e.target.value))} className="w-20" aria-label="Header row">
            {sheet.rows.slice(0, 15).map((_, i) => (
              <option key={i} value={i}>
                {i + 1}
              </option>
            ))}
          </Select>
        </label>
      }
    >
      <p className="text-[14px] text-ink-2">We guessed what each column means. Change any that are wrong; set “Don&apos;t use” for columns like Sl.no.</p>
      {lacking.length > 0 && (
        <p className="mt-3 rounded-xl bg-st-scrap-bg px-4 py-2.5 text-[14px] text-st-scrap">
          Please pick the column for: <b>{lacking.map((f) => FIELDS[f]).join(", ")}</b>. These are needed for every phone.
        </p>
      )}
      <div className={cn("mt-3 flex flex-wrap items-center gap-2 rounded-xl px-4 py-2.5 text-[14px]", used.has("status") ? "bg-mist text-ink-2" : "bg-st-booked-bg text-st-booked")}>
        <span>{used.has("status") ? "Rows with an empty status are treated as" : <><b>No status column found.</b> Treat all these phones as</>}</span>
        <Select value={defaultStatus} onChange={(e) => onDefaultStatus(e.target.value as PhoneStatus)} className="w-52" aria-label="Status when missing">
          {STATUS_ORDER.map((s) => (
            <option key={s} value={s}>
              {STATUS[s].label}
            </option>
          ))}
        </Select>
        <span className="text-[12.5px] opacity-80">Pre-owned is the safe choice: grade and battery get asked for before selling.</span>
      </div>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[560px] text-[14px]">
          <thead>
            <tr className="border-b border-line-soft text-left text-[12px] uppercase tracking-wider text-ink-3">
              <th className="py-2 pr-3 font-semibold">Column in the sheet</th>
              <th className="py-2 pr-3 font-semibold">Example</th>
              <th className="py-2 font-semibold">Means</th>
            </tr>
          </thead>
          <tbody>
            {headers.map((h, i) => (
              <tr key={i} className="border-b border-line-soft last:border-0">
                <td className="py-2 pr-3 font-semibold">{cellText(h) || <span className="text-ink-3">Column {i + 1}</span>}</td>
                <td className="max-w-[260px] truncate py-2 pr-3 text-ink-2">{samples.map((r) => cellText(r[i])).filter(Boolean).slice(0, 2).join(" · ") || <span className="text-ink-3">empty</span>}</td>
                <td className="py-2">
                  <Select
                    value={mapping[i] ?? "ignore"}
                    onChange={(e) => {
                      const f = e.target.value as Field;
                      // one column per meaning: picking it here frees it elsewhere
                      onMapping(headers.map((_, j) => (j === i ? f : f !== "ignore" && mapping[j] === f ? "ignore" : (mapping[j] ?? "ignore"))));
                    }}
                    className={cn("w-56", mapping[i] === "ignore" && "opacity-60")}
                    aria-label={`Meaning of ${cellText(h)}`}
                  >
                    {(Object.keys(FIELDS) as Field[]).map((f) => (
                      <option key={f} value={f}>
                        {FIELDS[f]}
                      </option>
                    ))}
                  </Select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

function Preview({ sheet, headerRow, mapping, defaultStatus, onDone }: { sheet: Sheet; headerRow: number; mapping: Field[]; defaultStatus: PhoneStatus; onDone: () => void }) {
  const phones = useStore((s) => s.phones);
  const importStock = useStore((s) => s.importStock);
  const [view, setView] = useState<View>("ready");
  const [checked, setChecked] = useState(true);
  const [paid, setPaid] = useState(true);
  const [busy, setBusy] = useState(false);

  const parsed = useMemo(() => {
    const known = new Set(phones.flatMap((p) => [p.imei1, p.imei2].filter(Boolean) as string[]));
    return parseRows(sheet.rows.slice(headerRow + 1), mapping, headerRow + 2, { defaultStatus }).map((r) =>
      r.data && known.has(r.data.imei1) ? { ...r, hard: [...r.hard, "Already in the system"] } : r,
    );
  }, [sheet, headerRow, mapping, phones, defaultStatus]);

  const bad = parsed.filter((r) => r.hard.length);
  const ok = parsed.filter((r) => !r.hard.length);
  const ready = ok.filter((r) => !r.missing.length);
  const missing = ok.filter((r) => r.missing.length);
  const list = view === "ready" ? ready : view === "missing" ? missing : bad;
  const guessed = ok.filter((r) => r.notes.length).length;

  async function bringIn() {
    setBusy(true);
    const res = await importStock({
      rows: ok.map((r) => ({ ...r.data!, lockOff: checked || r.data!.status === "sealed" || r.data!.status === "seal_open", blacklistChecked: checked })),
      alreadyPaid: paid,
    });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(`Brought in ${res.imported} phones${res.incomplete ? `. ${res.incomplete} need details: see Stock → Needs details` : ""}`);
    onDone();
  }

  return (
    <Panel title="3 · Check and bring in">
      <div className="grid gap-3 sm:grid-cols-3">
        <Count icon={CheckCircle2} tone="ok" label="Ready to sell" n={ready.length} />
        <Count icon={AlertTriangle} tone="warn" label="Come in, need details" n={missing.length} sub="Can't be sold until filled in" />
        <Count icon={XCircle} tone="bad" label="Can't come in" n={bad.length} sub="Fix these in the sheet" />
      </div>
      {guessed > 0 && (
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-mist px-4 py-2.5 text-[13.5px] text-ink-2">
          <Info className="mt-0.5 size-4 shrink-0" /> {guessed} row{guessed === 1 ? " has" : "s have"} a value we had to guess (shown under the row). Check a few before bringing them in.
        </p>
      )}

      <div className="mt-5">
        <TableTabs
          value={view}
          onChange={setView}
          tabs={[
            { value: "ready", label: "Ready", count: ready.length },
            { value: "missing", label: "Need details", count: missing.length },
            { value: "bad", label: "Can't come in", count: bad.length },
          ]}
        />
        <div className="max-h-[420px] overflow-y-auto">
          {list.length ? (
            <table className="w-full text-[13.5px]">
              <tbody>
                {list.slice(0, 300).map((r) => (
                  <tr key={r.row} className="border-b border-line-soft align-top last:border-0">
                    <td className="w-14 py-2.5 pr-2 text-ink-3">Row {r.row}</td>
                    <td className="py-2.5 pr-3">
                      <div className="font-semibold">{r.data?.model ? phoneTitle({ ...r.data, colour: r.data.colour || "?" }) : <span className="text-ink-3">No model</span>}</div>
                      {r.data?.imei1 ? <Imei imei={r.data.imei1} className="text-[12px]" /> : <span className="text-[12px] text-ink-3">No IMEI</span>}
                      {r.hard.length > 0 && <div className="mt-1 text-[12.5px] font-semibold text-st-scrap">{r.hard.join(" · ")}</div>}
                      {!r.hard.length && r.missing.length > 0 && <div className="mt-1 text-[12.5px] font-semibold text-st-booked">Missing: {r.missing.join(", ")}</div>}
                      {r.notes.map((n) => (
                        <div key={n} className="mt-0.5 text-[12px] text-ink-3">
                          {n}
                        </div>
                      ))}
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-3 text-ink-2">{r.data ? STATUS[r.data.status].short : ""}{r.data?.grade ? ` · ${r.data.grade}` : ""}</td>
                    <td className="whitespace-nowrap py-2.5 pr-3 text-right text-ink-2">{r.data?.cost ? rupees(r.data.cost) : "—"}</td>
                    <td className="whitespace-nowrap py-2.5 pr-3 text-right font-semibold">{r.data?.price ? rupees(r.data.price) : "—"}</td>
                    <td className="py-2.5 text-[12.5px] text-ink-3">{r.data?.supplierName ?? "Opening stock"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="py-10 text-center text-[14px] text-ink-3">{view === "bad" ? "Every row can come in." : "No rows here."}</p>
          )}
          {list.length > 300 && <p className="py-2 text-[13px] text-ink-3">…and {list.length - 300} more</p>}
        </div>
      </div>

      {ok.length > 0 && (
        <div className="mt-5 space-y-2 border-t border-line-soft pt-5 text-[14px]">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="size-4" />
            Used phones in this sheet are already checked (Find My off, not blacklisted)
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} className="size-4" />
            Suppliers are already paid for this stock
          </label>
          <p className="text-[13px] text-ink-3">
            Buying value {rupees(sum(ok, (r) => r.data!.cost))} · {new Set(ok.map((r) => r.data!.supplierName ?? "")).size} supplier(s).{" "}
            {bad.length > 0 && <>Rows that can&apos;t come in are skipped; fix them in the sheet and upload just those later.</>}
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button size="lg" disabled={busy} onClick={bringIn}>
              {busy ? "Bringing in…" : `Bring in ${ok.length} phone${ok.length === 1 ? "" : "s"}`}
            </Button>
            {missing.length > 0 && <span className="text-[13px] text-st-booked">{missing.length} will be marked “Needs details”</span>}
            <Link href="/stock?tab=details" className="ml-auto text-[13px] font-semibold text-brand">
              Where do I fill them in? →
            </Link>
          </div>
        </div>
      )}
    </Panel>
  );
}

function Count({ icon: Icon, tone, label, n, sub }: { icon: React.ComponentType<{ className?: string }>; tone: "ok" | "warn" | "bad"; label: string; n: number; sub?: string }) {
  const cls = { ok: "bg-st-ready-bg text-st-ready", warn: "bg-st-booked-bg text-st-booked", bad: "bg-st-scrap-bg text-st-scrap" }[tone];
  return (
    <div className={cn("rounded-xl px-4 py-3", n ? cls : "bg-mist text-ink-3")}>
      <div className="flex items-center gap-1.5 text-[13px] font-semibold">
        <Icon className="size-4" /> {label}
      </div>
      <div className="font-display text-[26px] font-bold">{n}</div>
      {sub && <div className="text-[12px] opacity-80">{sub}</div>}
    </div>
  );
}
