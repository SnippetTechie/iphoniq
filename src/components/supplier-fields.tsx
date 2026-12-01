"use client";

import { Field, Input, Select } from "@/components/ui/fields";
import { Choice } from "@/components/phone-form";
import { ID_TYPES, SUPPLIER_KINDS, type SupplierKind } from "@/lib/data/types";
import type { SupplierInput } from "@/server/service";

export const blankSupplier = (kind: SupplierKind = "dealer"): SupplierInput => ({ name: "", kind, contactPerson: "", phone: "", city: "", idType: "", idNumber: "" });

/** Credit terms with a supplier: days, or months up to a year. */
export const DUE_TERMS = [
  ...[3, 7, 15, 30, 45].map((d) => ({ days: d, label: `${d} days` })),
  ...[2, 3, 4, 6, 9, 12].map((m) => ({ days: m * 30, label: `${m} months` })),
];

export function supplierProblem(s: SupplierInput) {
  if (!s.name.trim()) return s.kind === "walk_in" ? "Seller's name is missing" : "Supplier name is missing";
  if (s.kind === "walk_in") {
    if (!s.idType || !s.idNumber?.trim()) return "Record the seller's ID (needed for the police register)";
  }
  return null;
}

export function SupplierFields({ value: s, onChange }: { value: SupplierInput; onChange: (s: SupplierInput) => void }) {
  const walk = s.kind === "walk_in";
  return (
    <div className="space-y-3">
      <Choice
        className="grid-cols-3"
        value={s.kind}
        onChange={(k) => onChange({ ...s, kind: k })}
        options={(Object.keys(SUPPLIER_KINDS) as SupplierKind[]).map((k) => ({ value: k, label: SUPPLIER_KINDS[k] }))}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={walk ? "Seller's name" : "Supplier / shop name"}>
          <Input value={s.name} onChange={(e) => onChange({ ...s, name: e.target.value })} />
        </Field>
        {!walk && (
          <Field label="Contact person">
            <Input value={s.contactPerson ?? ""} onChange={(e) => onChange({ ...s, contactPerson: e.target.value })} />
          </Field>
        )}
        <Field label="Mobile (optional)">
          <Input inputMode="tel" value={s.phone ?? ""} onChange={(e) => onChange({ ...s, phone: e.target.value.replace(/[^\d+ ]/g, "") })} />
        </Field>
        <Field label="City / area">
          <Input value={s.city ?? ""} onChange={(e) => onChange({ ...s, city: e.target.value })} />
        </Field>
      </div>
      {walk && (
        <div className="grid gap-3 rounded-2xl border border-s-used/25 bg-s-used-bg/40 p-4 sm:grid-cols-2">
          <p className="text-[13.5px] text-s-used sm:col-span-2">
            <b>Buying a used phone from a person:</b> keep their ID. Shops are asked by police to keep a register of who sold each used phone.
          </p>
          <Field label="ID type">
            <Select value={s.idType ?? ""} onChange={(e) => onChange({ ...s, idType: e.target.value })}>
              <option value="">Pick…</option>
              {ID_TYPES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </Select>
          </Field>
          <Field label="ID number">
            <Input value={s.idNumber ?? ""} onChange={(e) => onChange({ ...s, idNumber: e.target.value })} />
          </Field>
        </div>
      )}
    </div>
  );
}
