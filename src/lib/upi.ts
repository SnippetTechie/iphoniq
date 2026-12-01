import type { Settings } from "@/lib/data/types";

/**
 * A UPI payment link (opens GPay, PhonePe, Paytm… with the amount filled in), or null when the shop has no UPI ID.
 * The same text inside a QR code can be scanned from any UPI app.
 */
export function upiLink(settings: Pick<Settings, "upiId" | "upiName" | "shopName">, amount: number, note: string) {
  if (!settings.upiId) return null;
  const q = new URLSearchParams({ pa: settings.upiId, pn: settings.upiName || settings.shopName, am: String(Math.round(amount)), cu: "INR", tn: note.slice(0, 50) });
  return `upi://pay?${q.toString().replace(/\+/g, "%20").replace(/%40/g, "@")}`;
}
