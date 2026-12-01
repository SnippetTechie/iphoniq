"use client";

import { useState } from "react";
import { toast } from "sonner";
import { BatteryMedium, Pencil, ScanLine, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useStore } from "@/lib/data/store";
import { useUI } from "@/lib/ui-store";
import { can } from "@/lib/roles";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/fields";
import { GradeBadge, StatusPill } from "@/components/pills";
import { PhoneFields, Problems } from "@/components/phone-form";
import { phoneFacts } from "@/components/phone-row";
import { ageMonths, phoneIssues, sellProblems, type PhoneInput } from "@/lib/data/rules";
import { buyerLabel, CONDITIONS, phoneTitle, STATUS, SUPPLIER_KINDS, type Phone } from "@/lib/data/types";
import { prettyImei, imeiTail } from "@/lib/imei";
import { dateTime, rupees, shortDate } from "@/lib/format";
import { daysInStock, maxRefundFor, saleMoney } from "@/lib/data/selectors";
import { cn } from "@/lib/utils";

export function PhoneSheet() {
  const id = useUI((s) => s.phoneId);
  const mode = useUI((s) => s.phoneMode);
  const close = useUI((s) => s.closePhone);
  const phone = useStore((s) => s.phones.find((p) => p.id === id));
  return (
    <Sheet open={!!phone} onOpenChange={(o) => !o && close()} title={phone ? phoneTitle(phone) : "Phone"}>
      {phone && <PhoneDetail key={`${phone.id}-${mode}`} phone={phone} initialMode={mode} />}
    </Sheet>
  );
}

const toInput = (p: Phone): PhoneInput => ({
  imei1: p.imei1,
  imei2: p.imei2,
  brand: p.brand,
  model: p.model,
  storage: p.storage,
  ram: p.ram,
  colour: p.colour,
  status: p.status,
  contents: p.contents,
  grade: p.grade,
  condition: p.condition,
  conditionNote: p.conditionNote,
  battery: p.battery,
  activatedOn: p.activatedOn,
  warrantyUntil: p.warrantyUntil,
  lockOff: p.lockOff,
  blacklistChecked: p.blacklistChecked,
  cost: p.cost,
  price: p.price,
  minPrice: p.minPrice,
  location: p.location,
});

function PhoneDetail({ phone: p, initialMode }: { phone: Phone; initialMode: "view" | "edit" | "return" }) {
  const user = useStore((s) => s.user)!;
  const [mode, setMode] = useState(initialMode);
  const showCost = can(user.role, "viewMoney");

  return (
    <div className="p-5 pt-6 sm:p-7">
      <div className="pr-10">
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill status={p.status} long />
          {p.grade && <GradeBadge grade={p.grade} />}
          {p.stage === "sold" && <span className="rounded-full bg-st-sold-bg px-2.5 py-1 text-[12.5px] font-semibold text-st-sold">Sold</span>}
        </div>
        <h2 className="font-display mt-3 text-[26px] font-bold leading-tight">{phoneTitle(p)}</h2>
        <p className="mt-1 font-mono text-[15px] text-ink-2">
          {prettyImei(p.imei1).slice(0, -6)}
          <span className="rounded bg-tag px-1 font-semibold text-ink">{imeiTail(p.imei1)}</span>
          {p.imei1.length === 15 ? "" : ""}
        </p>
        {p.imei2 && <p className="font-mono text-[13px] text-ink-3">IMEI 2 · {prettyImei(p.imei2)}</p>}
      </div>

      {mode === "edit" ? (
        <EditPhone phone={p} onDone={() => setMode("view")} showCost={showCost} />
      ) : mode === "return" ? (
        <ReturnPhone phone={p} onDone={() => setMode("view")} />
      ) : (
        <ViewPhone phone={p} showCost={showCost} onEdit={() => setMode("edit")} onReturn={() => setMode("return")} />
      )}
    </div>
  );
}

function Fact({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("rounded-xl bg-mist px-3.5 py-2.5", className)}>
      <div className="text-[12px] font-semibold uppercase tracking-wide text-ink-3">{label}</div>
      <div className="mt-0.5 text-[15px] font-semibold">{children}</div>
    </div>
  );
}

function ViewPhone({ phone: p, showCost, onEdit, onReturn }: { phone: Phone; showCost: boolean; onEdit: () => void; onReturn: () => void }) {
  const user = useStore((s) => s.user)!;
  const purchase = useStore((s) => s.purchases.find((x) => x.id === p.purchaseId));
  const supplier = useStore((s) => s.suppliers.find((x) => x.id === purchase?.supplierId));
  const sale = useStore((s) => s.sales.find((x) => x.id === p.saleId));
  const buyer = useStore((s) => s.buyers.find((x) => x.id === sale?.buyerId));
  const openBill = useUI((s) => s.openBill);
  const closePhone = useUI((s) => s.closePhone);
  const router = useRouter();
  const blocked = p.stage === "in_stock" ? sellProblems(p) : [];
  const margin = p.price - p.cost;
  const age = ageMonths(p.activatedOn);

  return (
    <>
      <div className="mt-5 grid grid-cols-2 gap-2">
        <Fact label={p.stage === "sold" ? "Sold for" : "Selling price"} className="bg-brand-soft">
          <span className="font-display text-[22px]">{rupees(p.stage === "sold" ? p.soldPrice ?? p.price : p.price)}</span>
        </Fact>
        {showCost ? (
          <Fact label="Bought for">
            <span className="font-display text-[22px]">{rupees(p.cost)}</span>
            <span className={cn("ml-2 text-[13px]", margin >= 0 ? "text-st-ready" : "text-st-scrap")}>
              {margin >= 0 ? "+" : ""}
              {rupees((p.stage === "sold" ? p.soldPrice ?? p.price : p.price) - p.cost)}
            </span>
          </Fact>
        ) : (
          <Fact label="Added">{shortDate(p.addedAt)}</Fact>
        )}
        <Fact label="Comes with">{phoneFacts(p)[0]}</Fact>
        {p.battery ? (
          <Fact label="Battery health">
            <span className={cn("inline-flex items-center gap-1", p.battery < 80 && "text-st-scrap")}>
              <BatteryMedium className="size-4" />
              {p.battery}%
            </span>
          </Fact>
        ) : (
          <Fact label="Status">{STATUS[p.status].short}</Fact>
        )}
        {(p.status === "pre_owned" || p.status === "activated") && (
          <Fact label="Device age">{age === undefined ? "Not recorded" : age === 0 ? "Under 1 month" : `${age} month${age === 1 ? "" : "s"}`}</Fact>
        )}
        {p.condition && <Fact label="Condition">{CONDITIONS[p.condition]}</Fact>}
        {p.warrantyUntil && <Fact label="Warranty until">{shortDate(p.warrantyUntil)}</Fact>}
        {p.stage === "in_stock" && <Fact label="In stock for">{daysInStock(p)} days</Fact>}
        {p.stage === "in_stock" && p.minPrice !== undefined && p.minPrice < p.price && (
          <Fact label="Can go down to" className="bg-st-ready-bg">
            <span className="text-st-ready">{rupees(p.minPrice)}</span>
          </Fact>
        )}
      </div>
      {p.conditionNote && <p className="mt-3 rounded-xl border border-line px-3.5 py-2.5 text-[14.5px] italic text-ink-2">“{p.conditionNote}”</p>}

      {blocked.length > 0 && (
        <div className="mt-4 rounded-xl bg-st-repair-bg px-4 py-3 text-[14px] text-st-repair">
          <b>Can&apos;t sell yet.</b> {blocked.join(". ")}.{can(user.role, "editPhone") ? " Tap Edit to fill it in." : " Ask the manager."}
        </div>
      )}

      {showCost && supplier && purchase && (
        <div className="mt-5 rounded-xl border border-line px-4 py-3 text-[14px]">
          <div className="text-[12px] font-semibold uppercase tracking-wide text-ink-3">Came from</div>
          <div className="mt-1 font-semibold">{supplier.name}</div>
          <div className="text-ink-3">
            {SUPPLIER_KINDS[supplier.kind]} · {purchase.code} · {shortDate(purchase.date)}
            {supplier.kind === "walk_in" && supplier.idType && ` · ${supplier.idType} ${supplier.idNumber}`}
          </div>
        </div>
      )}
      {sale && (
        <button onClick={() => openBill(sale.id)} className="mt-3 w-full rounded-xl border border-line px-4 py-3 text-left text-[14px] transition hover:border-brand">
          <div className="text-[12px] font-semibold uppercase tracking-wide text-ink-3">Sold on bill {sale.code}</div>
          <div className="mt-1 font-semibold">{buyer ? buyerLabel(buyer) : "Buyer"}</div>
          <div className="text-ink-3">
            {dateTime(sale.at)} · by {sale.by} · open bill →
          </div>
        </button>
      )}

      <div className="mt-5 flex flex-wrap gap-2">
        {p.stage === "in_stock" && !blocked.length && can(user.role, "sell") && (
          <Button
            className="w-full sm:w-auto"
            onClick={() => {
              closePhone();
              // open Sell (or stay on it) with this phone on the bill
              router.push(`/sell?add=${p.id}`);
            }}
          >
            <ScanLine /> Sell this phone
          </Button>
        )}
        {can(user.role, "editPhone") && (
          <Button variant="outline" onClick={onEdit}>
            <Pencil /> Edit
          </Button>
        )}
        {p.stage === "sold" && can(user.role, "returns") && (
          <Button variant="outline" onClick={onReturn}>
            <Undo2 /> Customer returned it
          </Button>
        )}
      </div>

      <h3 className="font-display mt-7 text-lg font-bold">History</h3>
      <ol className="mt-2 space-y-0 border-l-2 border-line-soft pl-4">
        {[...p.history].reverse().map((h, i) => (
          <li key={i} className="relative pb-3">
            <span className="absolute -left-[21px] top-1.5 size-2.5 rounded-full border-2 border-surface bg-ink-3" />
            <div className="text-[14px]">{h.text}</div>
            <div className="text-[12.5px] text-ink-3">
              {dateTime(h.at)}
              {h.by && ` · ${h.by}`}
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}

function EditPhone({ phone, onDone, showCost }: { phone: Phone; onDone: () => void; showCost: boolean }) {
  const updatePhone = useStore((s) => s.updatePhone);
  const [v, setV] = useState<PhoneInput>(toInput(phone));
  const [busy, setBusy] = useState(false);
  const { hard, missing } = phoneIssues(v);
  return (
    <div className="mt-5">
      <PhoneFields value={v} onChange={setV} showCost={showCost} lockIdentity={phone.stage === "sold"} />
      <div className="mt-4">
        <Problems list={hard} />
        {!hard.length && missing.length > 0 && (
          <div className="rounded-xl border border-st-booked/30 bg-st-booked-bg/50 px-4 py-3 text-[13.5px] text-st-booked">
            <b>You can save now.</b> The phone stays unsellable until these are filled in:
            <ul className="mt-1 list-disc pl-5">
              {missing.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <div className="mt-4 flex gap-2">
        <Button
          disabled={busy || hard.length > 0}
          onClick={async () => {
            setBusy(true);
            const res = await updatePhone({ ...v, id: phone.id });
            setBusy(false);
            if (res.ok) {
              toast.success("Saved");
              onDone();
            } else toast.error(res.error);
          }}
        >
          Save changes
        </Button>
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function ReturnPhone({ phone, onDone }: { phone: Phone; onDone: () => void }) {
  const recordReturn = useStore((s) => s.recordReturn);
  const sales = useStore((s) => s.sales);
  const payments = useStore((s) => s.buyerPayments);
  const returns = useStore((s) => s.returns);
  const accounts = useStore((s) => s.accounts).filter((a) => a.active);
  const sale = sales.find((s) => s.id === phone.saleId);
  const money = sale ? saleMoney(sale, payments, returns) : undefined;
  // only what was overpaid once this phone is off the bill can be refunded (a B2B bill on credit may owe nothing back)
  const most = maxRefundFor(phone, sales, payments, returns);
  const [reason, setReason] = useState("");
  const [refund, setRefund] = useState(String(most));
  const [accountId, setAccountId] = useState((accounts.find((a) => a.kind === "cash") ?? accounts[0])?.id ?? "");
  const [busy, setBusy] = useState(false);
  const r = Number(refund) || 0;
  return (
    <div className="mt-5 space-y-4">
      <p className="text-[14.5px] text-ink-2">The phone goes back into stock and comes off bill {sale?.code}. The bill shows it struck through.</p>
      {money && (
        <div className="rounded-xl bg-mist px-4 py-3 text-[13.5px]">
          <div className="flex justify-between"><span className="text-ink-2">Bill now</span><b>{rupees(money.value)}</b></div>
          <div className="flex justify-between"><span className="text-ink-2">After this return</span><b>{rupees(money.value - (phone.soldPrice ?? 0))}</b></div>
          <div className="flex justify-between"><span className="text-ink-2">Buyer has paid</span><b>{rupees(money.paid)}</b></div>
          <div className="mt-1 flex justify-between border-t border-line pt-1 font-semibold">
            <span>{most > 0 ? "Can refund up to" : "Nothing to refund"}</span>
            <span>{most > 0 ? rupees(most) : `still owes ${rupees(Math.max(0, money.value - (phone.soldPrice ?? 0) - money.paid))}`}</span>
          </div>
        </div>
      )}
      <Field label="Why is it coming back?">
        <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Face ID not working" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Refund ₹" hint={r > most ? `At most ${rupees(most)}` : undefined}>
          <Input inputMode="numeric" value={refund} onChange={(e) => setRefund(e.target.value.replace(/\D/g, ""))} disabled={most === 0} />
        </Field>
        {r > 0 && (
          <Field label="Paid back from">
            <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </div>
      <div className="flex gap-2">
        <Button
          disabled={busy || !reason.trim() || r > most}
          onClick={async () => {
            setBusy(true);
            const res = await recordReturn({ phoneId: phone.id, reason, refund: r, accountId: r > 0 ? accountId : undefined });
            setBusy(false);
            if (res.ok) {
              toast.success("Return recorded. The phone is back in stock");
              onDone();
            } else toast.error(res.error);
          }}
        >
          Record return
        </Button>
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
