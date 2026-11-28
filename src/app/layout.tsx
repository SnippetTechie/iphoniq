import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";

export const metadata: Metadata = {
  title: "iPhoniq: Stock",
  description: "Phone stock, sales and bills for iPhoniq, tracked by IMEI.",
};

export const viewport: Viewport = {
  themeColor: "#15143b",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-IN" className="h-full antialiased">
      <body className="min-h-full">
        <Suspense>
          <AppShell>{children}</AppShell>
        </Suspense>
      </body>
    </html>
  );
}
