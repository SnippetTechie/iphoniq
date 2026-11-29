"use client";

import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { BatteryMedium, Download, Lock, Search, ShieldAlert, X } from "lucide-react";
import { useStore } from "@/lib/data/store";
import { useUI } from "@/lib/ui-store";
import { can } from "@/lib/roles";
import { daysInStock, searchPhones, sum } from "@/lib/data/selectors";
import { ageMonths, sellProblems } from "@/lib/data/rules";
import { CONDITIONS, CONTENTS, phoneTitle, STATUS, STATUS_ORDER, type Location, type Phone, type PhoneStatus } from "@/lib/data/types";
import { downloadSheet } from "@/lib/data/excel";
import { count, localDay, rupees, rupeesShort } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/fields";
import { ScanButton } from "@/components/scan-button";
import { DataTable, TableTabs, type Column } from "@/components/ui/data-table";
import { PhoneGlyph } from "@/components/phone-glyph";
import { GradeBadge, Imei, StatusDot, StatusPill } from "@/components/pills";
import { cleanImei } from "@/lib/imei";
import { cn } from "@/lib/utils";

type Tab = "in_stock" | "sold" | "all" | "attention" | "details";

export default function StockPage() {
  const user = useStore((s) => s.user)!;
  const phones = useStore((s) => s.phones);
  const openPhone = useUI((s) => s.openPhone);
  const showCost = can(user.role, "viewMoney");

  const [q, setQ] = useState("");
  const params = useSearchParams();
  const [tab, setTab] = useState<Tab>(() => (["in_stock", "sold", "all", "attention", "details"].includes(params.get("tab") ?? "") ? (params.get("tab") as Tab) : "in_stock"));
  const [status, setStatus] = useState<PhoneStatus | "all">("all");
  const [loc, setLoc] = useState<Location | "all">("all");
  const [brand, setBrand] = useState("all");

  const inStock = useMemo(() => phones.filter((p) => p.stage === "in_stock"), [phones]);
  const attention = useMemo(() => inStock.filter((p) => sellProblems(p).length || daysInStock(p) >= 30), [inStock]);
  const incomplete = useMemo(() => inStock.filter((p) => p.missing.length), [inStock]);
  const brands = useMemo(() => [...new Set(phones.map((p) => p.brand))].sort(), [phones]);

  const list = useMemo(() => {
    const base = (tab === "in_stock" ? inStock : tab === "sold" ? phones.filter((p) => p.stage === "sold") : tab === "attention" ? attention : tab === "details" ? incomplete : phones)
      .filter((p) => status === "all" || p.status === status)
      .filter((p) => loc === "all" || p.location === loc)
      .filter((p) => brand === "all" || p.brand === brand);
    const found = searchPhones(base, q);
    return q.trim() ? found : [...found].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  }, [phones, inStock, attention, incomplete, tab, status, loc, brand, q]);

  function exportList() {
    downloadSheet(
      `stock-${localDay()}.xlsx`,
      list.map((p) => ({
        IMEI: p.imei1,
        "IMEI 2": p.imei2 ?? "",
        Brand: p.brand,
        Model: p.model,
        "Storage (GB)": p.storage,
        Colour: p.colour,
        Status: STATUS[p.status].short,
        Box: CONTENTS[p.contents],
        Grade: p.grade ?? "",
        Condition: p.condition ? CONDITIONS[p.condition] : "",
        Remark: p.conditionNote ?? "",
        "Battery %": p.battery ?? "",
        "Age (months)": ageMonths(p.activatedOn) ?? "",
        ...(showCost ? { "Buying price": p.cost } : {}),
        "Selling price": p.price,
        Location: p.location,
        "In stock / sold": p.stage === "sold" ? "Sold" : "In stock",
        "Days in stock": p.stage === "in_stock" ? daysInStock(p) : "",
      })),
      "Stock",
    );
  }

  const columns: Column<Phone>[] = [
    {
      key: "phone",
      header: "Phone",
      sort: (p) => phoneTitle(p),
      cell: (p) => (
        <div className="flex min-w-[190px] items-center gap-3">
          <PhoneGlyph colour={p.colour} />
          <div className="min-w-0">
            <div className="truncate font-semibold">{p.model}</div>
            <div className="truncate text-[12.5px] text-ink-3">
              {p.storage >= 1024 ? `${p.storage / 1024} TB` : p.storage ? `${p.storage} GB` : "? GB"} · {p.colour || "?"}
              {p.ram ? ` · ${p.ram} GB RAM` : ""}
            </div>
            {p.missing.length > 0 && (
              <div className="mt-1 inline-flex max-w-[240px] flex-wrap gap-1">
                {p.missing.map((m) => (
                  <span key={m} className="rounded bg-st-booked-bg px-1.5 py-0.5 text-[11px] font-semibold text-st-booked">
                    {m}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      ),
    },
    { key: "imei", header: "IMEI", cell: (p) => <Imei imei={p.imei1} /> },
    {
      key: "status",
      header: "Status",
      sort: (p) => STATUS_ORDER.indexOf(p.status),
      cell: (p) => (
        <div className="flex flex-col items-start gap-1">
          <StatusPill status={p.status} />
          <span className="text-[12px] text-ink-3">{CONTENTS[p.contents]}</span>
        </div>
      ),
    },
    {
      key: "cond",
      header: "Condition",
      sort: (p) => (p.grade ?? "") + String(200 - (p.battery ?? 100)).padStart(3, "0"),
      cell: (p) =>
        p.status === "pre_owned" || p.status === "activated" ? (
          <div className="flex items-center gap-2">
            {p.grade && <GradeBadge grade={p.grade} />}
            <div className="min-w-0 leading-tight">
              <div className={cn("text-[13px] font-semibold", !p.condition && p.status === "pre_owned" && "text-st-booked")}>
                {p.condition ? CONDITIONS[p.condition] : p.status === "activated" ? "Unused" : "Not set"}
              </div>
              <div className="flex items-center gap-1.5 text-[12px] text-ink-3">
                {p.battery && (
                  <span className={cn("inline-flex items-center gap-0.5 font-semibold", p.battery < 80 ? "text-st-scrap" : "text-ink-2")}>
                    <BatteryMedium className="size-3" />
                    {p.battery}%
                  </span>
                )}
                {p.activatedOn && <span>· {ageMonths(p.activatedOn)} mo old</span>}
              </div>
              {p.conditionNote && (
                <div className="max-w-[170px] truncate text-[12px] italic text-ink-3" title={p.conditionNote}>
                  {p.conditionNote}
                </div>
              )}
            </div>
          </div>
        ) : (
          <span className="text-[13px] text-ink-3">New</span>
        ),
    },
    {
      key: "days",
      header: "In stock",
      sort: (p) => (p.stage === "in_stock" ? daysInStock(p) : -1),
      cell: (p) => {
        const blocked = p.stage === "in_stock" ? sellProblems(p) : [];
        if (p.stage === "sold") return <span className="rounded-full bg-st-sold-bg px-2 py-0.5 text-[12px] font-semibold text-st-sold">Sold</span>;
        return (
          <div className="leading-tight">
            <div className={cn("text-[13px] font-semibold", daysInStock(p) >= 30 && "text-st-booked")}>{daysInStock(p)} days</div>
            {blocked.length > 0 ? (
              <div className="inline-flex items-center gap-1 text-[12px] font-semibold text-st-repair" title={blocked.join(" · ")}>
                {blocked[0].startsWith("Find") ? <Lock className="size-3" /> : <ShieldAlert className="size-3" />} can&apos;t sell
              </div>
            ) : (
              <div className="text-[12px] text-ink-3">{p.location}</div>
            )}
          </div>
        );
      },
    },
    ...(showCost
      ? [
          {
            key: "cost",
            header: "Bought",
            align: "right",
            sort: (p: Phone) => p.cost,
            cell: (p: Phone) => (p.cost ? <span className="text-ink-2">{rupees(p.cost)}</span> : <span className="text-st-booked">Not set</span>),
          } satisfies Column<Phone>,
        ]
      : []),
    {
      key: "price",
      header: "Selling",
      align: "right",
      sort: (p) => (p.stage === "sold" ? p.soldPrice ?? p.price : p.price),
      cell: (p) => (
        <div className="leading-tight">
          <div className="font-semibold">{(p.stage === "sold" ? p.soldPrice ?? p.price : p.price) ? rupees(p.stage === "sold" ? p.soldPrice ?? p.price : p.price) : <span className="text-st-booked">Not set</span>}</div>
          {showCost && p.price > 0 && p.cost > 0 && <div className="text-[12px] text-st-ready">+{rupees((p.stage === "sold" ? p.soldPrice ?? p.price : p.price) - p.cost)}</div>}
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Stock"
        sub={
          <>
            <b className="text-ink">{count(inStock.length)} phones</b> in stock
            {showCost && (
              <>
                {" "}· bought for <b className="text-ink">{rupeesShort(sum(inStock, (p) => p.cost))}</b>, sells for <b className="text-ink">{rupeesShort(sum(inStock, (p) => p.price))}</b>
              </>
            )}
          </>
        }
        actions={
          <Button variant="outline" onClick={exportList} disabled={!list.length}>
            <Download /> Export Excel
          </Button>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {STATUS_ORDER.map((s) => {
          const n = inStock.filter((p) => p.status === s).length;
          const on = status === s;
          return (
            <button
              key={s}
              onClick={() => setStatus(on ? "all" : s)}
              className={cn("card flex items-center justify-between px-4 py-3 text-left transition", on ? "border-brand ring-2 ring-brand/15" : "hover:border-line")}
            >
              <span>
                <span className="flex items-center gap-2 text-[13px] font-semibold text-ink-2">
                  <StatusDot status={s} /> {STATUS[s].short}
                </span>
                <span className="font-display text-[24px] font-bold">{n}</span>
              </span>
              {showCost && <span className="text-[12.5px] text-ink-3">{rupeesShort(sum(inStock.filter((p) => p.status === s), (p) => p.price))}</span>}
            </button>
          );
        })}
      </div>

      <TableTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "in_stock", label: "In stock", count: inStock.length },
          { value: "attention", label: "Needs attention", count: attention.length },
          ...(incomplete.length || tab === "details" ? [{ value: "details" as Tab, label: "Needs details", count: incomplete.length }] : []),
          { value: "sold", label: "Sold", count: phones.length - inStock.length },
          { value: "all", label: "All", count: phones.length },
        ]}
      />

      <div className="my-4 flex flex-wrap gap-2">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Last digits of IMEI, or “15 pro blue”" className="pl-10" />
          {q && (
            <button onClick={() => setQ("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-3" aria-label="Clear">
              <X className="size-4" />
            </button>
          )}
        </div>
        <Select value={brand} onChange={(e) => setBrand(e.target.value)} className="w-36" aria-label="Brand">
          <option value="all">All brands</option>
          {brands.map((b) => (
            <option key={b}>{b}</option>
          ))}
        </Select>
        <Select value={status} onChange={(e) => setStatus(e.target.value as PhoneStatus | "all")} className="w-40" aria-label="Status">
          <option value="all">Any status</option>
          {STATUS_ORDER.map((s) => (
            <option key={s} value={s}>
              {STATUS[s].short}
            </option>
          ))}
        </Select>
        <Select value={loc} onChange={(e) => setLoc(e.target.value as Location | "all")} className="w-40" aria-label="Location">
          <option value="all">Shop + godown</option>
          <option>Shop</option>
          <option>Godown</option>
        </Select>
        <ScanButton
          className="h-11"
          onScan={(t) => {
            const imei = cleanImei(t);
            const hit = phones.find((p) => p.imei1 === imei || p.imei2 === imei);
            if (hit) openPhone(hit.id);
            else setQ(imei.slice(-5));
          }}
        />
      </div>

      <DataTable
        key={`${tab}-${status}-${loc}-${brand}-${q}`}
        rows={list}
        columns={columns}
        rowKey={(p) => p.id}
        onRowClick={(p) => openPhone(p.id)}
        empty="No phones match these filters."
        footer={showCost && list.length ? `Selling value ${rupees(sum(list, (p) => (p.stage === "sold" ? p.soldPrice ?? p.price : p.price)))}` : undefined}
        card={(p) => {
          const blocked = p.stage === "in_stock" ? sellProblems(p) : [];
          return (
            <div className="flex items-center gap-3">
              <PhoneGlyph colour={p.colour} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="truncate font-semibold">{phoneTitle(p)}</span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                  <StatusPill status={p.status} className="px-2 py-0.5 text-[11.5px]" />
                  {p.grade && <GradeBadge grade={p.grade} className="size-5 text-[11px]" />}
                  {p.battery && p.status === "pre_owned" && <span className={cn("text-[12px] font-semibold", p.battery < 80 ? "text-st-scrap" : "text-ink-3")}>{p.battery}%</span>}
                  {p.stage === "sold" && <span className="text-[12px] font-semibold text-st-sold">Sold</span>}
                  {blocked.length > 0 && <span className="text-[12px] font-semibold text-st-repair">can&apos;t sell</span>}
                </div>
                <Imei imei={p.imei1} className="text-[12px]" />
              </div>
              <div className="text-right">
                <div className="font-semibold">{rupees(p.stage === "sold" ? p.soldPrice ?? p.price : p.price)}</div>
                {showCost && <div className="text-[12px] text-ink-3">{rupees(p.cost)}</div>}
              </div>
            </div>
          );
        }}
      />
    </div>
  );
}
