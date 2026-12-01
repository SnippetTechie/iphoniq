import { cn } from "@/lib/utils";

export function PageHeader({
  title,
  sub,
  actions,
  className,
}: {
  title: React.ReactNode;
  sub?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="max-w-2xl">
        <h1 className="font-display text-[26px] font-bold leading-[1.15] sm:text-[30px]">{title}</h1>
        {sub && <p className="mt-1.5 text-[15px] leading-relaxed text-ink-2">{sub}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** A card with a header row: title on the left, an optional action on the right. */
export function Panel({ title, action, children, className, bodyClassName }: { title: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string; bodyClassName?: string }) {
  return (
    <section className={cn("card", className)}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-5 pb-1 pt-4">
        <h2 className="font-display text-[16.5px] font-bold">{title}</h2>
        {action}
      </div>
      <div className={cn("px-5 pb-5 pt-2", bodyClassName)}>{children}</div>
    </section>
  );
}
