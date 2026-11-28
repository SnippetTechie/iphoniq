"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { useStore } from "@/lib/data/store";
import { ROLE_HINT, ROLE_LABEL } from "@/lib/roles";
import type { Role, Staff } from "@/lib/data/types";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/fields";
import { Sheet } from "@/components/ui/sheet";
import { Choice } from "@/components/phone-form";
import { cn } from "@/lib/utils";

type Draft = { id?: string; name: string; role: Role; pin: string; active: boolean };

export default function StaffPage() {
  const staff = useStore((s) => s.staff);
  const [edit, setEdit] = useState<Draft | null>(null);
  return (
    <div>
      <PageHeader
        title="Staff"
        sub="Who can log in, and what they can see. Staff logins never see buying prices or suppliers."
        actions={
          <Button onClick={() => setEdit({ name: "", role: "staff", pin: "", active: true })}>
            <Plus /> Add person
          </Button>
        }
      />
      <ul className="space-y-2">
        {staff.map((s: Staff) => (
          <li key={s.id}>
            <button onClick={() => setEdit({ ...s, pin: "" })} className={cn("flex w-full items-center gap-4 rounded-2xl border border-line bg-surface px-4 py-3.5 text-left transition hover:border-ink-3", !s.active && "opacity-55")}>
              <span className="grid size-11 place-items-center rounded-full bg-brand-soft font-display font-bold text-brand-deep">{s.name.trim()[0]}</span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">
                  {s.name} {!s.active && <span className="text-[12.5px] font-normal text-ink-3">· switched off</span>}
                </span>
                <span className="block text-[13px] text-ink-3">
                  {ROLE_LABEL[s.role]} · {ROLE_HINT[s.role]}
                </span>
              </span>
              <span className="text-sm font-semibold text-brand">Edit</span>
            </button>
          </li>
        ))}
      </ul>
      <Sheet open={!!edit} onOpenChange={(o) => !o && setEdit(null)} title="Staff member" side="center">
        {edit && <StaffForm value={edit} onDone={() => setEdit(null)} />}
      </Sheet>
    </div>
  );
}

function StaffForm({ value, onDone }: { value: Draft; onDone: () => void }) {
  const save = useStore((s) => s.saveStaff);
  const [d, setD] = useState(value);
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-4 p-5 pt-14 sm:p-7 sm:pt-14">
      <h2 className="font-display text-xl font-bold">{d.id ? `Edit ${value.name}` : "New person"}</h2>
      <Field label="Name">
        <Input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} />
      </Field>
      <Field label="Role">
        <Choice className="grid-cols-1 sm:grid-cols-3" value={d.role} onChange={(r) => setD({ ...d, role: r })} options={(["owner", "manager", "staff"] as Role[]).map((r) => ({ value: r, label: ROLE_LABEL[r], hint: ROLE_HINT[r] }))} />
      </Field>
      <Field label={d.id ? "New PIN (leave empty to keep)" : "PIN"} hint="4 digits">
        <Input inputMode="numeric" maxLength={4} value={d.pin} onChange={(e) => setD({ ...d, pin: e.target.value.replace(/\D/g, "").slice(0, 4) })} className="w-32 font-mono tracking-[.4em]" />
      </Field>
      {d.id && (
        <label className="flex items-center gap-2 text-[14.5px]">
          <input type="checkbox" checked={d.active} onChange={(e) => setD({ ...d, active: e.target.checked })} className="size-4" />
          Can log in
        </label>
      )}
      <Button
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const res = await save({ ...d, pin: d.pin || undefined });
          setBusy(false);
          if (res.ok) {
            toast.success("Saved");
            onDone();
          } else toast.error(res.error);
        }}
      >
        Save
      </Button>
    </div>
  );
}
