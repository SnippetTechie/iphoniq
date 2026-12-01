"use client";

import { ExternalLink } from "lucide-react";
import { Field, Input, Select, Textarea } from "@/components/ui/fields";
import { ScanButton } from "@/components/scan-button";
import { cn } from "@/lib/utils";
import { cleanImei, imeiProblem } from "@/lib/imei";
import { ageMonths, monthsAgo, type PhoneInput } from "@/lib/data/rules";
import { BRANDS, CONDITIONS, CONTENTS, GRADES, MODEL_SUGGESTIONS, STATUS, STATUS_ORDER, STORAGES, type Condition, type Contents } from "@/lib/data/types";

export const BLANK_PHONE: PhoneInput = {
  imei1: "",
  imei2: "",
  brand: "Apple",
  model: "",
  storage: 128,
  colour: "",
  status: "sealed",
  contents: "full_kit",
  lockOff: true,
  blacklistChecked: false,
  cost: 0,
  price: 0,
  location: "Shop",
};

/** Toggle buttons for a short list of choices. */
export function Choice<T extends string>({
  value,
  options,
  onChange,
  disabled,
  className,
}: {
  value: T | undefined;
  options: { value: T; label: React.ReactNode; hint?: string }[];
  onChange: (v: T) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("grid gap-2", className)} role="radiogroup">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          disabled={disabled}
          onClick={() => onChange(o.value)}
          className={cn(
            "rounded-xl border px-3 py-2.5 text-left text-[14px] font-semibold transition disabled:opacity-50",
            value === o.value ? "border-brand bg-brand-soft text-brand-deep ring-2 ring-brand/15" : "border-line bg-surface text-ink hover:border-ink-3",
          )}
        >
          {o.label}
          {o.hint && <span className="mt-0.5 block text-[12px] font-normal leading-snug text-ink-3">{o.hint}</span>}
        </button>
      ))}
    </div>
  );
}

function Tick({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <label className={cn("flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-3 transition", checked ? "border-st-ready/40 bg-st-ready-bg/60" : "border-line bg-surface")}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-4 accent-[var(--color-st-ready)]" />
      <span className="text-[14px]">
        <span className="font-semibold">{label}</span>
        {hint && <span className="mt-0.5 block text-[12.5px] text-ink-3">{hint}</span>}
      </span>
    </label>
  );
}

export function PhoneFields({
  value,
  onChange,
  showCost,
  lockIdentity,
  imeiRef,
}: {
  value: PhoneInput;
  onChange: (v: PhoneInput) => void;
  showCost: boolean;
  lockIdentity?: boolean; // sold phones: IMEI and buying price stay as they are
  imeiRef?: React.Ref<HTMLInputElement>;
}) {
  const v = value;
  const set = <K extends keyof PhoneInput>(k: K, val: PhoneInput[K]) => onChange({ ...v, [k]: val });
  const used = v.status === "pre_owned";
  const opened = v.status === "activated" || used;
  const age = ageMonths(v.activatedOn);
  const i1 = v.imei1 && cleanImei(v.imei1).length >= 15 ? imeiProblem(v.imei1) : null;
  const i2 = v.imei2 && cleanImei(v.imei2).length >= 15 ? imeiProblem(v.imei2) : null;
  const models = MODEL_SUGGESTIONS[v.brand] ?? [];

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="IMEI 1" hint={i1 ?? "15 digits. Dial *#06# on the phone, or scan the box"}>
          <div className="flex gap-2">
            <Input
              ref={imeiRef}
              inputMode="numeric"
              autoComplete="off"
              value={v.imei1}
              disabled={lockIdentity}
              onChange={(e) => set("imei1", e.target.value.replace(/[^\d ]/g, ""))}
              className={cn("font-mono", i1 && "border-st-scrap")}
              placeholder="35 000000 000000 0"
            />
            {!lockIdentity && <ScanButton label="" className="w-11 justify-center" onScan={(t) => set("imei1", cleanImei(t).slice(0, 15))} />}
          </div>
        </Field>
        <Field label="IMEI 2 (optional)" hint={i2 ?? "Dual-SIM phones have a second IMEI"}>
          <Input
            inputMode="numeric"
            autoComplete="off"
            value={v.imei2 ?? ""}
            onChange={(e) => set("imei2", e.target.value.replace(/[^\d ]/g, ""))}
            className={cn("font-mono", i2 && "border-st-scrap")}
          />
        </Field>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="Brand">
          <Select value={v.brand} onChange={(e) => onChange({ ...v, brand: e.target.value, ram: e.target.value === "Apple" ? undefined : v.ram })}>
            {BRANDS.map((b) => (
              <option key={b}>{b}</option>
            ))}
          </Select>
        </Field>
        <Field label="Model" className="col-span-2 sm:col-span-1">
          <Input list={`models-${v.brand}`} value={v.model} onChange={(e) => set("model", e.target.value)} placeholder={models[0] ?? "Model"} />
          <datalist id={`models-${v.brand}`}>
            {models.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
        </Field>
        <Field label="Storage">
          <Select value={v.storage} onChange={(e) => set("storage", Number(e.target.value))}>
            {STORAGES.map((s) => (
              <option key={s} value={s}>
                {s >= 1024 ? `${s / 1024} TB` : `${s} GB`}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Colour">
          <Input value={v.colour} onChange={(e) => set("colour", e.target.value)} placeholder="Blue" />
        </Field>
        {v.brand !== "Apple" && (
          <Field label="RAM (GB)">
            <Input inputMode="numeric" value={v.ram ?? ""} onChange={(e) => set("ram", Number(e.target.value.replace(/\D/g, "")) || undefined)} />
          </Field>
        )}
      </div>

      <Field label="Status">
        <Choice
          className="grid-cols-2 sm:grid-cols-4"
          value={v.status}
          onChange={(s) =>
            onChange({
              ...v,
              status: s,
              contents: s === "sealed" ? "full_kit" : v.contents,
              // a used or activated phone must be checked by hand, so the tick starts empty
              lockOff: s === "sealed" || s === "seal_open" ? true : s === v.status ? v.lockOff : false,
              blacklistChecked: s === v.status ? v.blacklistChecked : false,
            })
          }
          options={STATUS_ORDER.map((s) => ({ value: s, label: STATUS[s].label, hint: STATUS[s].hint }))}
        />
      </Field>

      <Field label="What comes with it">
        <Choice
          className="grid-cols-3"
          value={v.contents}
          disabled={v.status === "sealed"}
          onChange={(c: Contents) => set("contents", c)}
          options={(Object.keys(CONTENTS) as Contents[]).map((c) => ({ value: c, label: CONTENTS[c] }))}
        />
      </Field>

      {opened && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Device age (months)" hint={v.activatedOn ? `Activated around ${new Date(v.activatedOn).toLocaleDateString("en-IN", { month: "short", year: "numeric" })}` : "How long since it was first activated"}>
            <Input
              inputMode="numeric"
              value={age ?? ""}
              onChange={(e) => {
                const n = e.target.value.replace(/\D/g, "");
                set("activatedOn", n === "" ? undefined : monthsAgo(Number(n)));
              }}
              placeholder="e.g. 6"
            />
          </Field>
          <Field label="Battery health %" hint={used && v.brand === "Apple" ? "Settings → Battery → Battery Health" : undefined}>
            <Input inputMode="numeric" value={v.battery ?? ""} onChange={(e) => set("battery", Number(e.target.value.replace(/\D/g, "").slice(0, 3)) || undefined)} placeholder="e.g. 88" />
          </Field>
        </div>
      )}

      {used && (
        <div className="space-y-3 rounded-2xl border border-s-used/25 bg-s-used-bg/40 p-4">
          <p className="text-sm font-semibold text-s-used">Pre-owned details</p>
          <div className="grid gap-3 sm:grid-cols-[auto_1fr]">
            <Field label="Grade">
              <Choice
                className="grid-cols-3"
                value={v.grade}
                onChange={(g) => set("grade", g)}
                options={GRADES.map((g) => ({ value: g, label: <span className="block w-8 text-center font-display text-lg">{g}</span> }))}
              />
            </Field>
            <Field label="Condition">
              <Select value={v.condition ?? ""} onChange={(e) => set("condition", (e.target.value || undefined) as Condition | undefined)}>
                <option value="">Pick one…</option>
                {(Object.keys(CONDITIONS) as Condition[]).map((c) => (
                  <option key={c} value={c}>
                    {CONDITIONS[c]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label={v.grade === "B" || v.grade === "C" ? `Why grade ${v.grade}? (required)` : "Remark (optional)"} hint="Say where: screen, back, frame, camera. Short is fine.">
            <Textarea className="min-h-16" value={v.conditionNote ?? ""} onChange={(e) => set("conditionNote", e.target.value)} placeholder="Light scratch on back, screen clean" />
          </Field>
        </div>
      )}

      {opened && (
        <div className="grid gap-2 sm:grid-cols-2">
          <Tick checked={v.lockOff} onChange={(b) => set("lockOff", b)} label="Find My / Google account removed" hint="A locked phone can't be sold" />
          {used && (
            <Tick
              checked={v.blacklistChecked}
              onChange={(b) => set("blacklistChecked", b)}
              label="Checked on Sanchar Saathi: not blocked"
              hint={
                <a href="https://sancharsaathi.gov.in/" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-brand" onClick={(e) => e.stopPropagation()}>
                  Open the IMEI check <ExternalLink className="size-3" />
                </a>
              }
            />
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="Warranty until" hint="Optional">
          <Input type="date" value={v.warrantyUntil ?? ""} onChange={(e) => set("warrantyUntil", e.target.value || undefined)} />
        </Field>
        <Field label="Kept at">
          <Select value={v.location} onChange={(e) => set("location", e.target.value as PhoneInput["location"])}>
            <option>Shop</option>
            <option>Godown</option>
          </Select>
        </Field>
        {showCost && (
          <Field label="Buying price ₹">
            <Input inputMode="numeric" disabled={lockIdentity} value={v.cost || ""} onChange={(e) => set("cost", Number(e.target.value.replace(/\D/g, "")))} />
          </Field>
        )}
        <Field label="Selling price ₹" hint={showCost ? "Never below buying" : undefined}>
          <Input inputMode="numeric" value={v.price || ""} onChange={(e) => set("price", Number(e.target.value.replace(/\D/g, "")))} />
        </Field>
        {showCost && (
          <Field label="Lowest price ₹ (optional)" hint="Staff can bargain down to this. Empty = selling price only">
            <Input inputMode="numeric" value={v.minPrice || ""} onChange={(e) => set("minPrice", Number(e.target.value.replace(/\D/g, "")) || undefined)} />
          </Field>
        )}
      </div>
    </div>
  );
}

export function Problems({ list }: { list: string[] }) {
  if (!list.length) return null;
  return (
    <ul className="space-y-1 rounded-xl bg-st-booked-bg px-4 py-3 text-[13.5px] text-st-booked">
      {list.map((p) => (
        <li key={p}>• {p}</li>
      ))}
    </ul>
  );
}
