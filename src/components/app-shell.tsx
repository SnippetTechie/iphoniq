"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Toaster, toast } from "sonner";
import {
  BarChart3,
  FileText,
  HandCoins,
  LayoutDashboard,
  LogOut,
  Menu,
  PackagePlus,
  RotateCcw,
  ScanLine,
  Search,
  Settings,
  Smartphone,
  Upload,
  UserRound,
  Users,
  Wallet,
  WifiOff,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useStore } from "@/lib/data/store";
import { can, canOpen, HOME_FOR, ROLE_LABEL } from "@/lib/roles";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { LoginScreen } from "@/components/login-screen";
import { PhoneSheet } from "@/components/phone-sheet";
import { BillSheet } from "@/components/bill-view";
import { QuickSearch } from "@/components/quick-search";
import { LogoMark } from "@/components/logo";

type Item = { href: string; label: string; icon: React.ComponentType<{ className?: string; strokeWidth?: number }> };

/** The menu, in the groups a shop thinks in. Each person sees only what their login allows. */
export const NAV_GROUPS: { title: string; items: Item[] }[] = [
  {
    title: "Shop",
    items: [
      { href: "/", label: "Dashboard", icon: LayoutDashboard },
      { href: "/sell", label: "Sell", icon: ScanLine },
      { href: "/stock", label: "Stock", icon: Smartphone },
      { href: "/bills", label: "Bills", icon: FileText },
    ],
  },
  {
    title: "Inward",
    items: [
      { href: "/add", label: "Add stock", icon: PackagePlus },
      { href: "/suppliers", label: "Suppliers", icon: HandCoins },
      { href: "/import", label: "Import Excel", icon: Upload },
    ],
  },
  {
    title: "Outward",
    items: [
      { href: "/buyers", label: "Buyers", icon: UserRound },
      { href: "/money", label: "Money", icon: Wallet },
      { href: "/reports", label: "Reports", icon: BarChart3 },
    ],
  },
  {
    title: "Admin",
    items: [
      { href: "/staff", label: "Staff", icon: Users },
      { href: "/settings", label: "Settings", icon: Settings },
    ],
  },
];
const ALL = NAV_GROUPS.flatMap((g) => g.items);

const isActive = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

function ResetButton({ className }: { className?: string }) {
  const resetSample = useStore((s) => s.resetSample);
  return (
    <button
      onClick={async () => {
        if (!confirm("Reset all stock, sales and buyers back to the sample data? Staff and PINs are kept.")) return;
        const res = await resetSample();
        if (res.ok) toast.success("Sample data restored");
        else toast.error(res.error);
      }}
      className={cn("flex items-center gap-2 text-[13px] text-ink-3 transition hover:text-ink", className)}
    >
      <RotateCcw className="size-3.5" /> Reset sample data
    </button>
  );
}

function Splash({ text }: { text: string }) {
  return (
    <div className="grid min-h-dvh place-items-center">
      <div className="flex flex-col items-center gap-4">
        <LogoMark className="animate-pulse text-brand" />
        <span className="text-sm text-ink-3">{text}</span>
      </div>
    </div>
  );
}

/** The shop's own logo if the owner added one, otherwise the iPhoniq mark. */
function ShopMark({ logo }: { logo?: string }) {
  if (logo)
    return (
      // eslint-disable-next-line @next/next/no-img-element -- a small data-URL logo
      <img src={logo} alt="" className="size-9 rounded-xl border border-line-soft bg-surface object-contain" />
    );
  return (
    <span className="grid size-9 place-items-center rounded-xl bg-brand-deep text-tag">
      <LogoMark className="h-7 w-5 rounded-[6px] border-[1.5px] [&>span:last-child]:text-[8px]" />
    </span>
  );
}

function Avatar({ name, className }: { name: string; className?: string }) {
  return <span className={cn("grid size-9 shrink-0 place-items-center rounded-full bg-brand-soft font-display text-sm font-bold text-brand-deep", className)}>{name.trim()[0]}</span>;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // the customer's bill link opens without a login
  if (pathname.startsWith("/b/")) return <>{children}</>;
  return <StaffApp pathname={pathname}>{children}</StaffApp>;
}

function StaffApp({ children, pathname }: { children: React.ReactNode; pathname: string }) {
  const router = useRouter();
  const status = useStore((s) => s.status);
  const user = useStore((s) => s.user);
  const settings = useStore((s) => s.settings);
  const dataMode = useStore((s) => s.dataMode);
  const load = useStore((s) => s.load);
  const signOut = useStore((s) => s.signOut);
  const [moreOpen, setMoreOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    void load();
    const refresh = () => document.visibilityState === "visible" && useStore.getState().status === "ready" && load(true);
    const t = setInterval(refresh, 45_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);

  // Ctrl+K or "/" opens search from anywhere (but not while typing in a box)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest?.("input, textarea, select, [contenteditable]");
      if ((e.key === "k" && (e.ctrlKey || e.metaKey)) || (e.key === "/" && !typing)) {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const allowed = user ? canOpen(user.role, pathname) : true;
  useEffect(() => {
    if (user && pathname === "/" && !allowed) router.replace(HOME_FOR[user.role]);
  }, [user, pathname, allowed, router]);

  if (status === "loading") return <Splash text="Opening your stock…" />;
  if (status === "signed-out") return <LoginScreen />;
  if (status === "offline")
    return (
      <div className="grid min-h-dvh place-items-center px-6 text-center">
        <div>
          <WifiOff className="mx-auto size-8 text-ink-3" />
          <p className="font-display mt-3 text-xl font-bold">Can&apos;t reach the server</p>
          <p className="mt-1 text-ink-2">Check the internet connection, then try again.</p>
          <Button className="mt-5" onClick={() => load()}>
            Try again
          </Button>
        </div>
      </div>
    );
  if (!user) return <Splash text="Opening your stock…" />;

  const groups = NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => canOpen(user.role, i.href)) })).filter((g) => g.items.length);
  const visible = groups.flatMap((g) => g.items);
  const mobile = visible.slice(0, 4);
  const shop = settings?.shopName || "iPhoniq";
  const title = ALL.find((i) => isActive(pathname, i.href))?.label ?? "";

  return (
    <div className="min-h-dvh lg:pl-[248px]">
      {/* sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col border-r border-line-soft bg-surface lg:flex">
        <Link href={HOME_FOR[user.role]} className="flex items-center gap-3 px-5 pb-4 pt-5">
          <ShopMark logo={settings?.logo} />
          <span className="leading-tight">
            <span className="block font-display text-[17px] font-bold">{shop}</span>
            <span className="block text-[12px] text-ink-3">Phone stock & sales</span>
          </span>
        </Link>
        <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-4 pt-2">
          {groups.map((g) => (
            <div key={g.title}>
              <p className="eyebrow px-3 pb-1.5">{g.title}</p>
              <div className="space-y-0.5">
                {g.items.map((item) => {
                  const active = isActive(pathname, item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={cn(
                        "relative flex items-center gap-3 rounded-xl px-3 py-2 text-[14.5px] font-medium transition",
                        active ? "bg-brand-soft font-semibold text-brand-deep" : "text-ink-2 hover:bg-mist hover:text-ink",
                      )}
                    >
                      {active && <span className="absolute -left-3 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-brand" />}
                      <item.icon className={cn("size-[18px]", active ? "text-brand" : "text-ink-3")} strokeWidth={active ? 2.3 : 1.9} />
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
        <div className="space-y-3 border-t border-line-soft p-3">
          {can(user.role, "reset") && dataMode === "sample" && <ResetButton className="px-3" />}
          <div className="flex items-center gap-3 rounded-xl bg-mist p-2">
            <Avatar name={user.name} />
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate text-sm font-semibold">{user.name}</span>
              <span className="block text-[12px] text-ink-3">{ROLE_LABEL[user.role]}</span>
            </span>
            <button onClick={signOut} aria-label="Log out" title="Log out" className="grid size-8 place-items-center rounded-lg text-ink-3 transition hover:bg-line hover:text-ink">
              <LogOut className="size-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* top bar */}
      <header className="sticky top-0 z-20 border-b border-line-soft bg-mist/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1320px] items-center gap-3 px-4 sm:px-6 lg:px-8">
          <Link href={HOME_FOR[user.role]} className="flex items-center gap-2 lg:hidden" aria-label={shop}>
            <ShopMark logo={settings?.logo} />
          </Link>
          <span className="hidden font-display text-[17px] font-bold text-ink-2 xl:block">{title}</span>
          <button
            onClick={() => setSearchOpen(true)}
            className="flex h-10 flex-1 items-center gap-2.5 rounded-xl border border-line bg-surface px-3.5 text-left text-[14px] text-ink-3 transition hover:border-ink-3 sm:max-w-[420px] xl:ml-6"
          >
            <Search className="size-4" />
            <span className="flex-1 truncate">Search IMEI, model or bill…</span>
            <kbd className="hidden rounded-md border border-line px-1.5 text-[11px] font-semibold sm:block">Ctrl K</kbd>
          </button>
          <div className="ml-auto hidden items-center gap-2 sm:flex">
            {can(user.role, "addStock") && (
              <Button asChild variant="outline">
                <Link href="/add">
                  <PackagePlus /> Add stock
                </Link>
              </Button>
            )}
            <Button asChild>
              <Link href="/sell">
                <ScanLine /> Sell
              </Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1320px] px-4 pb-28 pt-6 sm:px-6 lg:px-8 lg:pb-14 lg:pt-8">
        {dataMode === "sample" && can(user.role, "importStock") && !pathname.startsWith("/import") && (
          <div className="mb-6 flex flex-col gap-2 rounded-2xl border border-dashed border-brand/30 bg-brand-soft/50 px-4 py-3 text-[14px] text-brand-deep sm:flex-row sm:items-center sm:justify-between">
            <span>
              You&apos;re looking at <b>sample data</b>. When the shop is ready, clear it and bring in the real stock sheet.
            </span>
            <Link href="/import" className="shrink-0 font-semibold underline underline-offset-2">
              Start with real data →
            </Link>
          </div>
        )}
        {allowed ? (
          children
        ) : (
          <div className="card px-6 py-16 text-center">
            <p className="font-display text-xl font-bold">This page isn&apos;t part of your login</p>
            <p className="mt-1 text-ink-2">Ask the owner if you need access.</p>
            <Button asChild className="mt-5">
              <Link href={HOME_FOR[user.role]}>Go to my screen</Link>
            </Button>
          </div>
        )}
      </main>

      {/* phone tab bar */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 grid border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
        style={{ gridTemplateColumns: `repeat(${mobile.length + 1}, minmax(0, 1fr))` }}
      >
        {mobile.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn("relative flex flex-col items-center gap-1 py-2.5 text-[11.5px] font-semibold transition-colors", active ? "text-brand" : "text-ink-3")}
            >
              {active && <span className="absolute inset-x-1/4 top-0 h-[3px] rounded-b-full bg-brand" />}
              <item.icon className="size-[22px]" strokeWidth={active ? 2.4 : 1.9} />
              {item.label === "Dashboard" ? "Home" : item.label}
            </Link>
          );
        })}
        <button onClick={() => setMoreOpen(true)} className="flex flex-col items-center gap-1 py-2.5 text-[11.5px] font-semibold text-ink-3">
          <Menu className="size-[21px]" strokeWidth={1.9} />
          More
        </button>
      </nav>

      <Sheet open={moreOpen} onOpenChange={setMoreOpen} title="All sections" side="center">
        <div className="space-y-4 p-5 pt-14">
          {groups.map((g) => (
            <div key={g.title}>
              <p className="eyebrow pb-2">{g.title}</p>
              <div className="grid grid-cols-2 gap-2">
                {g.items.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMoreOpen(false)}
                    className={cn(
                      "flex items-center gap-3 rounded-xl border px-3.5 py-3 text-[15px] font-semibold",
                      isActive(pathname, item.href) ? "border-brand bg-brand-soft text-brand-deep" : "border-line text-ink",
                    )}
                  >
                    <item.icon className="size-5" />
                    {item.label}
                  </Link>
                ))}
              </div>
            </div>
          ))}
          <div className="flex items-center gap-3 rounded-xl bg-mist p-2">
            <Avatar name={user.name} />
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate text-sm font-semibold">{user.name}</span>
              <span className="block text-[12px] text-ink-3">{ROLE_LABEL[user.role]}</span>
            </span>
            <button onClick={signOut} aria-label="Log out" className="grid size-8 place-items-center rounded-lg text-ink-3 hover:bg-line">
              <LogOut className="size-4" />
            </button>
          </div>
          {can(user.role, "reset") && dataMode === "sample" && <ResetButton className="mx-auto py-1" />}
        </div>
      </Sheet>

      <QuickSearch open={searchOpen} onOpenChange={setSearchOpen} />
      <PhoneSheet />
      <BillSheet />
      <Toaster position="top-center" richColors closeButton toastOptions={{ style: { fontFamily: "var(--font-sans)" } }} />
    </div>
  );
}
