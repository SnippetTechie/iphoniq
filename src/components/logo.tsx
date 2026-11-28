import Link from "next/link";
import { cn } from "@/lib/utils";

/** A phone outline with a lime "IQ" screen. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <span className={cn("relative grid h-11 w-8 place-items-center rounded-[9px] border-2 border-current", className)}>
      <span className="absolute top-1 h-[3px] w-2.5 rounded-full bg-current opacity-60" />
      <span className="mt-1 font-display text-[11px] font-extrabold leading-none">IQ</span>
    </span>
  );
}

export function Logo({ light, name = "iPhoniq", sub = "Phone stock & sales" }: { light?: boolean; name?: string; sub?: string }) {
  return (
    <Link href="/" className="flex items-center gap-3">
      <LogoMark className={light ? "text-tag" : "text-brand"} />
      <span className="leading-tight">
        <span className={cn("block font-display text-[18px] font-bold", light ? "text-white" : "text-ink")}>{name}</span>
        <span className={cn("block text-[12.5px]", light ? "text-white/55" : "text-ink-3")}>{sub}</span>
      </span>
    </Link>
  );
}
