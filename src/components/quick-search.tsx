"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FileText, Search } from "lucide-react";
import { Dialog } from "radix-ui";
import { useStore } from "@/lib/data/store";
import { useUI } from "@/lib/ui-store";
import { searchPhones } from "@/lib/data/selectors";
import { buyerLabel, phoneTitle } from "@/lib/data/types";
import { rupees } from "@/lib/format";
import { PhoneGlyph } from "@/components/phone-glyph";
import { Imei, StatusPill } from "@/components/pills";
import { cn } from "@/lib/utils";

type Hit = { kind: "phone"; id: string } | { kind: "bill"; id: string };

/** Ctrl+K (or "/") from anywhere: find a phone by IMEI digits or model, or a bill by number or buyer. */
export function QuickSearch({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-ink/35 backdrop-blur-[2px] data-[state=open]:animate-[fade-in_.15s_ease-out]" />
        <Dialog.Content className="fixed inset-x-3 top-[8vh] z-50 mx-auto max-w-[640px] overflow-hidden rounded-2xl bg-surface shadow-[0_30px_80px_-20px_rgba(19,21,42,.5)] outline-none data-[state=open]:animate-[rise_.16s_ease-out]">
          <Dialog.Title className="sr-only">Search</Dialog.Title>
          {open && <Panel close={() => onOpenChange(false)} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Panel({ close }: { close: () => void }) {
  const phones = useStore((s) => s.phones);
  const sales = useStore((s) => s.sales);
  const buyers = useStore((s) => s.buyers);
  const openPhone = useUI((s) => s.openPhone);
  const openBill = useUI((s) => s.openBill);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  const { phoneHits, billHits } = useMemo(() => {
    const t = q.trim();
    if (t.length < 2) return { phoneHits: [], billHits: [] };
    const phoneHits = searchPhones(phones, t).slice(0, 6);
    const low = t.toLowerCase();
    const byId = new Map(buyers.map((b) => [b.id, b]));
    const billHits = sales
      .filter((s) => {
        const b = byId.get(s.buyerId);
        return `${s.code} ${b ? buyerLabel(b) + " " + b.name + " " + b.phone : ""}`.toLowerCase().includes(low);
      })
      .slice(0, 4);
    return { phoneHits, billHits };
  }, [q, phones, sales, buyers]);

  const hits: Hit[] = [...phoneHits.map((p) => ({ kind: "phone" as const, id: p.id })), ...billHits.map((s) => ({ kind: "bill" as const, id: s.id }))];
  const go = (h: Hit) => {
    close();
    if (h.kind === "phone") openPhone(h.id);
    else openBill(h.id);
  };

  useEffect(() => input.current?.focus(), []);

  return (
    <div>
      <div className="flex items-center gap-3 border-b border-line-soft px-4">
        <Search className="size-5 text-ink-3" />
        <input
          ref={input}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setSel(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setSel((s) => Math.min(s + 1, hits.length - 1));
            }
            if (e.key === "ArrowUp") {
              e.preventDefault();
              setSel((s) => Math.max(s - 1, 0));
            }
            if (e.key === "Enter" && hits[sel]) go(hits[sel]);
          }}
          placeholder="IMEI digits, model, bill number or buyer…"
          className="h-14 min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-ink-3 focus-visible:outline-none"
        />
        <kbd className="rounded-md border border-line px-1.5 py-0.5 text-[11px] font-semibold text-ink-3">Esc</kbd>
      </div>
      <div className="max-h-[60vh] overflow-y-auto p-2">
        {q.trim().length < 2 ? (
          <p className="px-3 py-8 text-center text-[14px] text-ink-3">Type the last 4–5 digits of an IMEI, a model like “15 pro”, or a bill number.</p>
        ) : !hits.length ? (
          <p className="px-3 py-8 text-center text-[14px] text-ink-3">Nothing matches “{q}”.</p>
        ) : (
          <>
            {phoneHits.length > 0 && <p className="eyebrow px-3 pb-1 pt-2">Phones</p>}
            {phoneHits.map((p, i) => (
              <button key={p.id} onMouseEnter={() => setSel(i)} onClick={() => go({ kind: "phone", id: p.id })} className={cn("flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left", sel === i && "bg-brand-soft/60")}>
                <PhoneGlyph colour={p.colour} className="size-9" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14.5px] font-semibold">{phoneTitle(p)}</span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <StatusPill status={p.status} className="px-2 py-0 text-[11px]" />
                    {p.stage === "sold" && <span className="text-[12px] font-semibold text-st-sold">Sold</span>}
                    <Imei imei={p.imei1} className="text-[12px]" />
                  </span>
                </span>
                <span className="shrink-0 text-[14px] font-semibold">{rupees(p.price)}</span>
              </button>
            ))}
            {billHits.length > 0 && <p className="eyebrow px-3 pb-1 pt-3">Bills</p>}
            {billHits.map((s, j) => {
              const i = phoneHits.length + j;
              const b = buyers.find((x) => x.id === s.buyerId);
              return (
                <button key={s.id} onMouseEnter={() => setSel(i)} onClick={() => go({ kind: "bill", id: s.id })} className={cn("flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left", sel === i && "bg-brand-soft/60")}>
                  <span className="grid size-9 place-items-center rounded-xl bg-mist text-ink-2">
                    <FileText className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14.5px] font-semibold">
                      {s.code} · {b ? buyerLabel(b) : "Buyer"}
                    </span>
                    <span className="block text-[12.5px] text-ink-3">
                      {new Date(s.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} · {s.lines.length} phone{s.lines.length === 1 ? "" : "s"}
                    </span>
                  </span>
                  <span className="shrink-0 text-[14px] font-semibold">{rupees(s.total)}</span>
                </button>
              );
            })}
          </>
        )}
      </div>
    </div>
  );
}
