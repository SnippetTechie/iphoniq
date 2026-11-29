import { cn } from "@/lib/utils";

/** Rough colour for a phone's colour name, so a list reads at a glance without photos. */
const SWATCH: [RegExp, string][] = [
  [/black|midnight|graphite|obsidian|charcoal|space/i, "#2a2b33"],
  [/white|starlight|silver|porcelain|natural/i, "#e9e7e1"],
  [/desert|gold|sand|cream|beige/i, "#d8c3a5"],
  [/orange|copper/i, "#e0813a"],
  [/pink|rose/i, "#f2b8c6"],
  [/red/i, "#c8323c"],
  [/purple|lavender|violet/i, "#b9a6dd"],
  [/ultramarine|deep blue|navy/i, "#3c4fb8"],
  [/blue|sierra/i, "#7fa6d6"],
  [/teal|aqua/i, "#5fb3ad"],
  [/sage|mint/i, "#a9c2a4"],
  [/green|alpine/i, "#4f7a5b"],
  [/yellow/i, "#f2d36b"],
  [/titanium|grey|gray/i, "#9a9790"],
];

export const swatch = (colour: string) => SWATCH.find(([re]) => re.test(colour))?.[1] ?? "#b8bccb";

/** A small phone silhouette in the phone's own colour. */
export function PhoneGlyph({ colour, className }: { colour: string; className?: string }) {
  const fill = swatch(colour);
  return (
    <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl bg-mist", className)} aria-hidden>
      <svg viewBox="0 0 20 32" className="h-[26px] w-auto">
        <rect x="1" y="1" width="18" height="30" rx="4.5" fill={fill} stroke="rgba(19,21,42,.28)" strokeWidth="1" />
        <rect x="3" y="3.5" width="14" height="25" rx="2.5" fill="rgba(255,255,255,.18)" />
        <rect x="7.5" y="2.4" width="5" height="1.6" rx=".8" fill="rgba(19,21,42,.45)" />
      </svg>
    </span>
  );
}
