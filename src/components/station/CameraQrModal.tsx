"use client";

import React, { useEffect, useRef, useState } from "react";
import { AlertTriangle, Camera, Keyboard, QrCode, X } from "lucide-react";

interface DetectedBarcode {
  rawValue?: string;
}

interface BarcodeDetectorInstance {
  detect(source: HTMLVideoElement): Promise<DetectedBarcode[]>;
}

interface BarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): BarcodeDetectorInstance;
  getSupportedFormats?: () => Promise<string[]>;
}

interface CameraQrModalProps {
  open: boolean;
  forceUnsupportedPreview?: boolean;
  onDetected: (rawCode: string) => void;
  onSwitchToManual: () => void;
  onClose: () => void;
}

type CameraStatus =
  | "initializing"
  | "scanning"
  | "unsupported"
  | "denied"
  | "unavailable"
  | "error";

const UNSUPPORTED_MESSAGE_AR =
  "مسح QR بالكاميرا غير مدعوم في هذا المتصفح. استخدم الماسح الخارجي أو أدخل رقم الباب يدوياً.";

export function CameraQrModal({
  open,
  forceUnsupportedPreview = false,
  onDetected,
  onSwitchToManual,
  onClose,
}: CameraQrModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const detectedOnceRef = useRef(false);

  const [status, setStatus] = useState<CameraStatus>("initializing");
  const [errorMessageAr, setErrorMessageAr] = useState<string>(
    UNSUPPORTED_MESSAGE_AR
  );

  useEffect(() => {
    if (!open) return;
    detectedOnceRef.current = false;
    let cancelled = false;

    const stopAllTracks = () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) {
          track.stop();
        }
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };

    const startCamera = async () => {
      if (forceUnsupportedPreview) {
        setStatus("unsupported");
        setErrorMessageAr(UNSUPPORTED_MESSAGE_AR);
        return;
      }

      const globalWin = window as unknown as {
        BarcodeDetector?: BarcodeDetectorConstructor;
      };
      const DetectorCtor = globalWin.BarcodeDetector;

      // Honest check: NEVER show a dead camera viewfinder pretending to read QR!
      if (!DetectorCtor) {
        setStatus("unsupported");
        setErrorMessageAr(UNSUPPORTED_MESSAGE_AR);
        return;
      }

      if (typeof DetectorCtor.getSupportedFormats === "function") {
        try {
          const formats = await DetectorCtor.getSupportedFormats();
          if (!formats.includes("qr_code")) {
            if (!cancelled) {
              setStatus("unsupported");
              setErrorMessageAr(UNSUPPORTED_MESSAGE_AR);
            }
            return;
          }
        } catch {
          // Proceed to instantiate detector directly
        }
      }

      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== "function"
      ) {
        if (!cancelled) {
          setStatus("unavailable");
          setErrorMessageAr(UNSUPPORTED_MESSAGE_AR);
        }
        return;
      }

      let detector: BarcodeDetectorInstance;
      try {
        detector = new DetectorCtor({ formats: ["qr_code"] });
      } catch {
        if (!cancelled) {
          setStatus("unsupported");
          setErrorMessageAr(UNSUPPORTED_MESSAGE_AR);
        }
        return;
      }

      setStatus("initializing");
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (cancelled) {
          for (const t of stream.getTracks()) t.stop();
          return;
        }
        streamRef.current = stream;

        const videoEl = videoRef.current;
        if (videoEl) {
          videoEl.srcObject = stream;
          await videoEl.play();
        }

        setStatus("scanning");

        let lastScanAt = 0;
        const loop = (ts: number) => {
          if (cancelled || detectedOnceRef.current) return;
          if (ts - lastScanAt >= 180 && videoRef.current && videoRef.current.readyState >= 2) {
            lastScanAt = ts;
            void detector
              .detect(videoRef.current)
              .then((barcodes) => {
                if (cancelled || detectedOnceRef.current) return;
                const firstVal = barcodes.find((b) => b.rawValue?.trim())?.rawValue;
                if (firstVal) {
                  detectedOnceRef.current = true;
                  stopAllTracks();
                  onDetected(firstVal.trim());
                }
              })
              .catch(() => undefined);
          }
          rafRef.current = requestAnimationFrame(loop);
        };
        rafRef.current = requestAnimationFrame(loop);
      } catch (err) {
        if (cancelled) return;
        const errName = (err as { name?: string } | null)?.name ?? "";
        if (errName === "NotAllowedError" || errName === "PermissionDeniedError") {
          setStatus("denied");
          setErrorMessageAr(
            "تم رفض إذن الكاميرا في المتصفح. اسمح بالوصول للكاميرا أو استخدم الماسح الخارجي أو الإدخال اليدوي."
          );
        } else if (errName === "NotFoundError" || errName === "DevicesNotFoundError") {
          setStatus("unavailable");
          setErrorMessageAr(
            "لم يتم العثور على كاميرا متاحة على هذا الجهاز. استخدم الماسح الخارجي أو أدخل رقم الباب يدوياً."
          );
        } else {
          setStatus("error");
          setErrorMessageAr(
            "تعذر بدء بث الكاميرا حالياً. استخدم الماسح الخارجي أو أدخل رقم الباب يدوياً."
          );
        }
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      stopAllTracks();
    };
  }, [open, forceUnsupportedPreview, onDetected]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="المسح بالكاميرا لرمز QR"
      data-testid="camera-qr-modal"
    >
      <div className="w-full max-w-xl overflow-hidden rounded-3xl border-2 border-[#E3D9CB] bg-[#FAF8F5] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E3D9CB] bg-[#171412] px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <Camera className="h-6 w-6 text-[#D19A5E]" />
            <h2 className="text-lg font-black">مسح رمز الباب بالكاميرا</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            data-testid="camera-close-top-btn"
            aria-label="إغلاق الكاميرا"
            className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-2xl bg-white/10 text-white hover:bg-white/20"
          >
            <X className="h-6 w-6" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5">
          {status === "scanning" || status === "initializing" ? (
            <div className="space-y-4">
              <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-[#171412]">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="h-full w-full object-cover"
                />
                {/* Visual QR Alignment Frame */}
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="relative h-48 w-48 rounded-2xl border-4 border-[#10B981] shadow-[0_0_0_9999px_rgba(23,20,18,0.45)]">
                    <QrCode className="absolute top-1/2 left-1/2 h-10 w-10 -translate-x-1/2 -translate-y-1/2 text-white/40" />
                  </div>
                </div>
                <div className="absolute right-3 bottom-3 rounded-xl bg-black/70 px-3 py-1.5 text-xs font-bold text-white">
                  {status === "initializing"
                    ? "جارٍ تشغيل الكاميرا وطلب الإذن..."
                    : "وجّه ملصق QR داخل الإطار الأخضر"}
                </div>
              </div>
            </div>
          ) : (
            <div
              data-testid="camera-unsupported-banner"
              className="space-y-4 rounded-2xl border-2 border-amber-400 bg-amber-50 p-5 text-amber-950"
            >
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-8 w-8 shrink-0 text-amber-700" />
                <div className="space-y-1.5">
                  <h3 className="text-lg font-black">
                    قراءة QR بالكاميرا غير متاحة
                  </h3>
                  <p className="text-base font-bold leading-relaxed">
                    {errorMessageAr}
                  </p>
                  <p className="text-xs font-semibold text-amber-900/80">
                    الماسح الخارجي (Keyboard Wedge) والإدخال اليدوي يعملان بكامل
                    طاقتهما دون الحاجة للكاميرا.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Large Glove-Friendly Footer Controls */}
          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onSwitchToManual();
              }}
              data-testid="camera-switch-manual-btn"
              className="flex min-h-[60px] items-center justify-center gap-2 rounded-2xl bg-[#0E6B4E] px-5 text-base font-black text-white shadow-md active:scale-[0.99]"
            >
              <Keyboard className="h-5 w-5" />
              <span>إدخال الرقم يدوياً</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              data-testid="camera-close-btn"
              className="flex min-h-[60px] items-center justify-center gap-2 rounded-2xl border-2 border-[#171412] bg-white px-5 text-base font-black text-[#171412] active:scale-[0.99]"
            >
              <X className="h-5 w-5" />
              <span>إغلاق الكاميرا</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
