"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Toaster, toast } from "sonner";
import {
  BarChart3,
  FileText,
  HandCoins,
  House,
  LogOut,
  Menu,
  PackagePlus,
  RotateCcw,
  ScanLine,
  Settings,
  Smartphone,
  Upload,
  UserRound,
  Users,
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
import { Logo, LogoMark } from "@/components/logo";

export const NAV = [
  { href: "/", label: "Home", short: "Home", icon: House },
  { href: "/sell", label: "Sell", short: "Sell", icon: ScanLine },
  { href: "/stock", label: "Stock", short: "Stock", icon: Smartphone },
  { href: "/add", label: "Add stock", short: "Add", icon: PackagePlus },
  { href: "/bills", label: "Bills", short: "Bills", icon: FileText },
  { href: "/buyers", label: "Buyers", short: "Buyers", icon: UserRound },
  { href: "/suppliers", label: "Suppliers", short: "Suppliers", icon: HandCoins },
  { href: "/reports", label: "Reports", short: "Reports", icon: BarChart3 },
  { href: "/import", label: "Import Excel", short: "Import", icon: Upload },
  { href: "/staff", label: "Staff", short: "Staff", icon: Users },
  { href: "/settings", label: "Settings", short: "Settings", icon: Settings },
];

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
      className={cn("flex items-center gap-2 text-[13px] transition", className)}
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

function UserChip({ light }: { light?: boolean }) {
  const user = useStore((s) => s.user)!;
  const signOut = useStore((s) => s.signOut);
  return (
    <div className={cn("flex items-center gap-3 rounded-xl p-2", light ? "bg-white/[.06]" : "bg-mist")}>
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-full font-display text-sm font-bold", light ? "bg-white/15 text-white" : "bg-brand-soft text-brand-deep")}>
        {user.name.trim()[0]}
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className={cn("block truncate text-sm font-semibold", light ? "text-white" : "text-ink")}>{user.name}</span>
        <span className={cn("block text-[12px]", light ? "text-white/50" : "text-ink-3")}>{ROLE_LABEL[user.role]}</span>
      </span>
      <button
        onClick={signOut}
        aria-label="Log out"
        title="Log out"
        className={cn("grid size-8 place-items-center rounded-lg transition", light ? "text-white/60 hover:bg-white/10 hover:text-white" : "text-ink-3 hover:bg-line")}
      >
        <LogOut className="size-4" />
      </button>
    </div>
  );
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
  const [moreOpen, setMoreOpen] = useState(false);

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

  const nav = NAV.filter((n) => canOpen(user.role, n.href));
  const mobile = nav.slice(0, 4);
  const shop = settings?.shopName || "iPhoniq";

  return (
    <div className="min-h-dvh lg:pl-[256px]">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[256px] flex-col bg-brand-deep px-4 py-6 lg:flex">
        <div className="px-2">
          <Logo light name={shop} />
        </div>
        <nav className="-mx-1 mt-8 flex flex-col gap-0.5 overflow-y-auto px-1">
          {nav.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "relative flex items-center gap-3 rounded-xl px-3 py-2 text-[15px] font-medium transition",
                  active ? "bg-white/[.09] text-white" : "text-white/60 hover:bg-white/[.05] hover:text-white",
                )}
              >
                {active && <span className="absolute -left-4 top-1/2 h-6 w-1 -translate-y-1/2 rounded-r-full bg-tag" />}
                <item.icon className="size-[18px]" strokeWidth={active ? 2.3 : 1.9} />
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto space-y-3">
          {can(user.role, "reset") && dataMode === "sample" && <ResetButton className="px-3 text-white/45 hover:text-white" />}
          <UserChip light />
        </div>
      </aside>

      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line-soft bg-mist/90 px-4 py-3 backdrop-blur lg:hidden">
        <Logo name={shop} />
      </header>

      <main className="mx-auto w-full max-w-[1240px] px-4 pb-28 pt-6 sm:px-6 lg:px-10 lg:pb-14 lg:pt-10">
        {dataMode === "sample" && can(user.role, "importStock") && !pathname.startsWith("/import") && (
          <div className="mb-6 flex flex-col gap-2 rounded-2xl border border-dashed border-brand/30 bg-brand-soft/60 px-4 py-3 text-[14px] text-brand-deep sm:flex-row sm:items-center sm:justify-between">
            <span>You&apos;re looking at <b>sample data</b>. When the shop is ready, clear it and bring in the real stock sheet.</span>
            <Link href="/import" className="font-semibold underline underline-offset-2">
              Start with real data →
            </Link>
          </div>
        )}
        {allowed ? (
          children
        ) : (
          <div className="rounded-[var(--radius-panel)] border border-dashed border-line bg-surface px-6 py-16 text-center">
            <p className="font-display text-xl font-bold">This page isn&apos;t part of your login</p>
            <p className="mt-1 text-ink-2">Ask the owner if you need access.</p>
            <Button asChild className="mt-5">
              <Link href={HOME_FOR[user.role]}>Go to my screen</Link>
            </Button>
          </div>
        )}
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {mobile.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <Link key={item.href} href={item.href} className={cn("flex flex-col items-center gap-1 py-2.5 text-[11.5px] font-semibold", active ? "text-brand" : "text-ink-3")}>
              <item.icon className="size-[21px]" strokeWidth={active ? 2.4 : 1.9} />
              {item.short}
            </Link>
          );
        })}
        <button onClick={() => setMoreOpen(true)} className="flex flex-col items-center gap-1 py-2.5 text-[11.5px] font-semibold text-ink-3">
          <Menu className="size-[21px]" strokeWidth={1.9} />
          More
        </button>
      </nav>

      <Sheet open={moreOpen} onOpenChange={setMoreOpen} title="All sections" side="center">
        <div className="p-5 pt-14">
          <div className="grid grid-cols-2 gap-2">
            {nav.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMoreOpen(false)}
                className={cn(
                  "flex items-center gap-3 rounded-xl border px-3.5 py-3.5 text-[15px] font-semibold",
                  isActive(pathname, item.href) ? "border-brand bg-brand-soft text-brand-deep" : "border-line text-ink",
                )}
              >
                <item.icon className="size-5" />
                {item.label}
              </Link>
            ))}
          </div>
          <div className="mt-4">
            <UserChip />
          </div>
          {can(user.role, "reset") && dataMode === "sample" && <ResetButton className="mx-auto mt-3 py-2 text-ink-3" />}
        </div>
      </Sheet>

      <PhoneSheet />
      <BillSheet />
      <Toaster position="top-center" richColors closeButton toastOptions={{ style: { fontFamily: "var(--font-sans)" } }} />
    </div>
  );
}
