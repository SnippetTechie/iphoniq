"use client";

import { Download } from "lucide-react";

export function PrintButton() {
  return (
    <button onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-ink-2 hover:bg-line-soft">
      <Download className="size-4" /> Save as PDF / print
    </button>
  );
}
