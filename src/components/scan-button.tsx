"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Flashlight, Keyboard } from "lucide-react";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/fields";
import { cleanImei, findImeis, imeiProblem } from "@/lib/imei";
import { classifyScan, SCAN_FORMATS } from "@/lib/scan";
import { cn } from "@/lib/utils";

/**
 * Opens the camera and reads the IMEI barcode on the phone's box (or on our own label).
 * Only a valid IMEI ends the scan: the box sticker's other barcodes (product code, serial, model) are skipped.
 * `onScan` always receives a clean 15-digit IMEI.
 */
export function ScanButton({ onScan, className, label = "Scan" }: { onScan: (imei: string) => void; className?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Scan the IMEI barcode"
        title="Scan the IMEI barcode"
        className={cn("flex shrink-0 items-center gap-2 rounded-xl bg-ink px-3.5 text-sm font-semibold text-white transition hover:bg-brand-deep", className)}
      >
        <Camera className="size-4" /> {label}
      </button>
      <Sheet open={open} onOpenChange={setOpen} title="Scan the IMEI barcode" side="center">
        {open && (
          <Scanner
            onResult={(imei) => {
              setOpen(false);
              onScan(imei);
            }}
          />
        )}
      </Sheet>
    </>
  );
}

type Detector = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> };
type TorchTrack = Omit<MediaStreamTrack, "getCapabilities"> & { getCapabilities?: () => MediaTrackCapabilities & { torch?: boolean } };

/** Why the camera didn't start, in plain words. */
function cameraError(e: unknown): string {
  const name = (e as { name?: string })?.name ?? "";
  if (name === "NotAllowedError" || name === "SecurityError")
    return "Camera permission is blocked. Tap the lock icon next to the web address, allow Camera, then try again.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "No camera was found on this device. Type the IMEI below instead.";
  if (name === "NotReadableError" || name === "AbortError") return "The camera is busy in another app. Close it (WhatsApp, camera app…) and try again.";
  return "The camera couldn't start. Type the IMEI below instead.";
}

function Scanner({ onResult }: { onResult: (imei: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState(() =>
    typeof window !== "undefined" && !window.isSecureContext
      ? "The camera only works on the secure (https://) web address. Open the app from its https link, not a local http:// address."
      : "",
  );
  const [hint, setHint] = useState("");
  const [torch, setTorch] = useState<null | boolean>(null); // null = this camera has no torch
  const [typed, setTyped] = useState("");
  const track = useRef<TorchTrack | null>(null);
  const done = useRef(false);
  const cb = useRef(onResult);
  useEffect(() => {
    cb.current = onResult;
  }, [onResult]);

  useEffect(() => {
    if (error) return;
    let stopped = false;
    let stream: MediaStream | undefined;
    let stopDecoding: (() => void) | undefined;
    const seen = new Set<string>();

    /** Every barcode read goes through here; only a valid IMEI finishes. */
    const handle = (text: string) => {
      if (done.current || stopped) return;
      const r = classifyScan(text);
      if (!r) return;
      if ("imei" in r) {
        done.current = true;
        navigator.vibrate?.(60);
        cb.current(r.imei);
      } else if (!seen.has(text)) {
        seen.add(text);
        setHint(r.hint);
      }
    };

    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: "NotFoundError" });
        // a sharp picture matters: IMEI barcodes on box stickers are small and dense
        const wanted: MediaTrackConstraints = { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } };
        stream = await navigator.mediaDevices.getUserMedia({ video: wanted, audio: false }).catch((e) => {
          if ((e as { name?: string })?.name === "OverconstrainedError") return navigator.mediaDevices.getUserMedia({ video: true, audio: false });
          throw e;
        });
        if (stopped) return stream.getTracks().forEach((t) => t.stop());
        const v = video.current!;
        v.srcObject = stream;
        await v.play().catch(() => undefined);
        track.current = stream.getVideoTracks()[0] as TorchTrack;
        // keep refocusing: box stickers are read up close
        void track.current.applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] }).catch(() => undefined);
        if (track.current.getCapabilities?.().torch) setTorch(false);

        // 1) the phone's own barcode reader (Android Chrome): fast, reads several barcodes at once
        const BD = (window as unknown as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> } }).BarcodeDetector;
        const supported = BD ? await BD.getSupportedFormats?.().catch(() => [] as string[]) : [];
        if (BD && supported?.includes("code_128")) {
          const want = SCAN_FORMATS.filter((f) => supported.includes(f));
          const detector = new BD({ formats: want });
          let timer: ReturnType<typeof setTimeout>;
          const tick = async () => {
            if (stopped || done.current) return;
            if (v.readyState >= 2) {
              const codes = await detector.detect(v).catch(() => []);
              // prefer an IMEI if several barcodes are in view
              const best = codes.find((c) => findImeis(c.rawValue).length) ?? codes[0];
              if (best) handle(best.rawValue);
            }
            timer = setTimeout(tick, 120);
          };
          void tick();
          stopDecoding = () => clearTimeout(timer);
          return;
        }

        // 2) everywhere else (iPhone, desktop): the zxing reader, told which formats to look for and to try hard
        const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([import("@zxing/browser"), import("@zxing/library")]);
        const hints = new Map<unknown, unknown>([
          [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.CODE_128, BarcodeFormat.CODE_39, BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.ITF, BarcodeFormat.QR_CODE, BarcodeFormat.DATA_MATRIX]],
          [DecodeHintType.TRY_HARDER, true],
        ]);
        const reader = new BrowserMultiFormatReader(hints as never, { delayBetweenScanAttempts: 80, delayBetweenScanSuccess: 150 });
        if (stopped) return;
        const controls = await reader.decodeFromStream(stream, v, (result) => {
          if (result) handle(result.getText());
        });
        stopDecoding = () => controls.stop();
      } catch (e) {
        if (!stopped) setError(cameraError(e));
      }
    })();

    return () => {
      stopped = true;
      stopDecoding?.();
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [error]);

  const typedProblem = typed && cleanImei(typed).length >= 15 ? imeiProblem(typed) : null;

  return (
    <div className="p-5 pt-14">
      <p className="font-display text-xl font-bold">Point the camera at the IMEI barcode</p>
      <p className="mt-1 text-sm text-ink-2">On the box sticker, use the barcode labelled “IMEI”. Other barcodes there are skipped. Hold it 10–15 cm away, flat and steady.</p>
      {!error && (
        <div className="relative mt-4 aspect-[4/3] overflow-hidden rounded-2xl bg-ink">
          <video ref={video} className="size-full object-cover" muted playsInline autoPlay />
          <div className="pointer-events-none absolute inset-x-6 top-1/2 h-28 -translate-y-1/2 rounded-xl border-2 border-tag shadow-[0_0_0_9999px_rgba(0,0,0,.35)]">
            <div className="absolute inset-x-0 top-1/2 h-0.5 animate-pulse bg-tag/80" />
          </div>
          {torch !== null && (
            <button
              type="button"
              onClick={async () => {
                const next = !torch;
                await track.current?.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] }).catch(() => undefined);
                setTorch(next);
              }}
              className={cn("absolute bottom-3 right-3 flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold", torch ? "bg-tag text-ink" : "bg-black/50 text-white")}
            >
              <Flashlight className="size-4" /> {torch ? "Light on" : "Light"}
            </button>
          )}
        </div>
      )}
      {hint && !error && <p className="mt-3 rounded-xl bg-st-booked-bg px-3.5 py-2.5 text-sm text-st-booked">{hint}</p>}
      {error && <p className="mt-4 rounded-xl bg-st-repair-bg px-3.5 py-2.5 text-sm text-st-repair">{error}</p>}

      <form
        className="mt-4 flex items-start gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const imei = cleanImei(typed);
          if (!imeiProblem(imei)) {
            done.current = true;
            cb.current(imei);
          }
        }}
      >
        <div className="flex-1">
          <div className="relative">
            <Keyboard className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
            <Input
              inputMode="numeric"
              value={typed}
              onChange={(e) => setTyped(e.target.value.replace(/[^\d ]/g, ""))}
              placeholder="Or type the 15-digit IMEI"
              className="pl-10 font-mono"
              aria-label="Type the IMEI"
            />
          </div>
          {typedProblem && <p className="mt-1 text-[12.5px] text-st-scrap">{typedProblem}</p>}
        </div>
        <Button type="submit" disabled={!typed || !!imeiProblem(typed)} className="h-11">
          Use
        </Button>
      </form>
    </div>
  );
}
