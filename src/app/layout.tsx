import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";

export const metadata: Metadata = {
  title: "iPhoniq",
  description: "Phone stock, sales and bills for iPhoniq, tracked by IMEI.",
  applicationName: "iPhoniq",
  appleWebApp: { capable: true, title: "iPhoniq", statusBarStyle: "default" },
  formatDetection: { telephone: false },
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
