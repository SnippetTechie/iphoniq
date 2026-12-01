import QRCode from "qrcode";

/** A QR code drawn as one SVG path, so it prints sharp and renders on the server too. */
export function QrCode({ text, size = 132, className }: { text: string; size?: number; className?: string }) {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: "M" });
  const n = modules.size;
  const quiet = 2;
  let d = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (modules.get(r, c)) d += `M${c + quiet} ${r + quiet}h1v1h-1z`;
  return (
    <svg viewBox={`0 0 ${n + quiet * 2} ${n + quiet * 2}`} width={size} height={size} className={className} shapeRendering="crispEdges" role="img" aria-label="UPI QR code">
      <rect width="100%" height="100%" fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}
