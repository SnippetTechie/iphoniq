"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

export type Column<T> = {
  key: string;
  header: React.ReactNode;
  cell: (row: T) => React.ReactNode;
  /** give a value to make the column sortable */
  sort?: (row: T) => number | string;
  align?: "left" | "right";
  className?: string;
};

/**
 * One table for every list: sortable columns, paging, a card layout on phones.
 * On a phone, `card` is shown instead of the table when given.
 */
export function DataTable<T>({
  rows,
  columns,
  rowKey,
  onRowClick,
  card,
  pageSize = 25,
  empty = "Nothing here yet.",
  initialSort,
  footer,
}: {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  card?: (row: T) => React.ReactNode;
  pageSize?: number;
  empty?: React.ReactNode;
  initialSort?: { key: string; dir: "asc" | "desc" };
  footer?: React.ReactNode;
}) {
  const [sort, setSort] = useState(initialSort);
  const [page, setPage] = useState(0);

  const sorted = useMemo(() => {
    const col = columns.find((c) => c.key === sort?.key);
    if (!col?.sort || !sort) return rows;
    const get = col.sort;
    return [...rows].sort((a, b) => {
      const x = get(a);
      const y = get(b);
      const r = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
      return sort.dir === "asc" ? r : -r;
    });
  }, [rows, columns, sort]);

  const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const current = Math.min(page, pages - 1);
  const shown = sorted.slice(current * pageSize, current * pageSize + pageSize);

  if (!rows.length) return <div className="card px-6 py-14 text-center text-[15px] text-ink-3">{empty}</div>;

  return (
    <div className="card overflow-hidden">
      <div className={cn("overflow-x-auto", card && "hidden md:block")}>
        <table className="w-full text-[14px]">
          <thead>
            <tr className="border-b border-line-soft bg-mist/60">
              {columns.map((c) => {
                const on = sort?.key === c.key;
                return (
                  <th key={c.key} className={cn("whitespace-nowrap px-4 py-2.5 text-[12px] font-semibold uppercase tracking-wider text-ink-3", c.align === "right" ? "text-right" : "text-left", c.className)}>
                    {c.sort ? (
                      <button
                        onClick={() => {
                          setSort(on ? { key: c.key, dir: sort!.dir === "asc" ? "desc" : "asc" } : { key: c.key, dir: "desc" });
                          setPage(0);
                        }}
                        className={cn("inline-flex items-center gap-1 uppercase hover:text-ink", on && "text-ink")}
                      >
                        {c.header}
                        {on && (sort!.dir === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
                      </button>
                    ) : (
                      c.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr
                key={rowKey(r)}
                onClick={onRowClick ? () => onRowClick(r) : undefined}
                className={cn("border-b border-line-soft last:border-0", onRowClick && "cursor-pointer transition hover:bg-brand-soft/35")}
              >
                {columns.map((c) => (
                  <td key={c.key} className={cn("px-4 py-3 align-middle", c.align === "right" && "text-right", c.className)}>
                    {c.cell(r)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {card && (
        <ul className="divide-y divide-line-soft md:hidden">
          {shown.map((r) => (
            <li key={rowKey(r)}>
              {onRowClick ? (
                // a div, not a button, so a card can hold its own buttons (e.g. Share)
                <div
                  role="button"
                  tabIndex={0}
                  className="w-full cursor-pointer px-4 py-3 text-left outline-none focus-visible:bg-mist active:bg-mist"
                  onClick={() => onRowClick(r)}
                  onKeyDown={(e) => {
                    if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault();
                      onRowClick(r);
                    }
                  }}
                >
                  {card(r)}
                </div>
              ) : (
                <div className="px-4 py-3">{card(r)}</div>
              )}
            </li>
          ))}
        </ul>
      )}

      {(pages > 1 || footer) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-soft px-4 py-2.5 text-[13px] text-ink-3">
          <span>
            {pages > 1 ? `${current * pageSize + 1}–${Math.min(sorted.length, (current + 1) * pageSize)} of ${sorted.length}` : `${sorted.length} rows`}
            {footer && <span className="ml-3">{footer}</span>}
          </span>
          {pages > 1 && (
            <span className="flex items-center gap-1">
              <button disabled={current === 0} onClick={() => setPage(current - 1)} className="grid size-8 place-items-center rounded-lg border border-line bg-surface disabled:opacity-40" aria-label="Previous page">
                <ChevronLeft className="size-4" />
              </button>
              <span className="px-2 font-semibold text-ink-2">
                {current + 1} / {pages}
              </span>
              <button disabled={current >= pages - 1} onClick={() => setPage(current + 1)} className="grid size-8 place-items-center rounded-lg border border-line bg-surface disabled:opacity-40" aria-label="Next page">
                <ChevronRight className="size-4" />
              </button>
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/** Tabs that sit above a table: "All 120 · In stock 82 · Sold 38". */
export function TableTabs<V extends string>({ value, onChange, tabs }: { value: V; onChange: (v: V) => void; tabs: { value: V; label: string; count?: number }[] }) {
  return (
    <div className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line [scrollbar-width:none]">
      {tabs.map((t) => (
        <button
          key={t.value}
          onClick={() => onChange(t.value)}
          className={cn(
            "-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-[14px] font-semibold transition",
            value === t.value ? "border-brand text-ink" : "border-transparent text-ink-3 hover:text-ink-2",
          )}
        >
          {t.label}
          {t.count !== undefined && <span className={cn("rounded-full px-2 py-0.5 text-[12px]", value === t.value ? "bg-brand-soft text-brand" : "bg-line-soft text-ink-3")}>{t.count}</span>}
        </button>
      ))}
    </div>
  );
}
