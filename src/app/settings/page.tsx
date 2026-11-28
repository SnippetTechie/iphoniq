"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useStore } from "@/lib/data/store";
import type { Settings } from "@/lib/data/types";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/fields";

export default function SettingsPage() {
  const settings = useStore((s) => s.settings)!;
  return (
    <div>
      <PageHeader title="Settings" sub="What's printed on every bill." />
      <SettingsForm key={JSON.stringify(settings)} initial={settings} />
    </div>
  );
}

function SettingsForm({ initial }: { initial: Settings }) {
  const save = useStore((s) => s.saveSettings);
  const [s, setS] = useState(initial);
  const [busy, setBusy] = useState(false);
  return (
    <div className="max-w-2xl space-y-4 rounded-[var(--radius-panel)] border border-line bg-surface p-5 sm:p-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Shop name">
          <Input value={s.shopName} onChange={(e) => setS({ ...s, shopName: e.target.value })} />
        </Field>
        <Field label="Shop phone">
          <Input value={s.phone} onChange={(e) => setS({ ...s, phone: e.target.value })} />
        </Field>
      </div>
      <Field label="Address">
        <Textarea value={s.address} onChange={(e) => setS({ ...s, address: e.target.value })} />
      </Field>
      <Field label="Note at the bottom of every bill" hint="Warranty terms, return policy, “No GST on pre-owned phones”…">
        <Textarea value={s.billNote} onChange={(e) => setS({ ...s, billNote: e.target.value })} />
      </Field>
      <Field label="Bill number prefix" hint={`Bills are numbered ${s.billPrefix || "IQ"}-0001, ${s.billPrefix || "IQ"}-0002…`}>
        <Input value={s.billPrefix} maxLength={6} onChange={(e) => setS({ ...s, billPrefix: e.target.value.toUpperCase() })} className="w-32" />
      </Field>
      <Button
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const res = await save(s);
          setBusy(false);
          if (res.ok) toast.success("Saved");
          else toast.error(res.error);
        }}
      >
        Save settings
      </Button>
    </div>
  );
}
