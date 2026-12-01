"use client";

import { useEffect } from "react";
import Link from "next/link";
import { RotateCcw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Shown inside the app frame when a page fails to draw. Nothing is lost: every save happens on the server. */
export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const digest = error instanceof Error && "digest" in error ? String((error as Error & { digest?: string }).digest ?? "") : "";
  return (
    <div className="card mx-auto mt-10 max-w-md p-8 text-center">
      <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-st-repair-bg text-st-repair">
        <TriangleAlert className="size-6" />
      </span>
      <h1 className="font-display mt-4 text-[22px] font-bold">This page didn&apos;t load</h1>
      <p className="mt-2 text-[14.5px] text-ink-2">Nothing you saved is lost. Try again, or go back to the dashboard. If it keeps happening, check the internet connection.</p>
      <div className="mt-6 flex justify-center gap-2">
        <Button onClick={() => retry()}>
          <RotateCcw /> Try again
        </Button>
        <Button variant="outline" asChild>
          <Link href="/">Dashboard</Link>
        </Button>
      </div>
      {digest && <p className="mt-5 font-mono text-[11.5px] text-ink-3">Error code {digest}</p>}
    </div>
  );
}
