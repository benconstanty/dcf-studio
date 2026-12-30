"use client";
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

/** The narrated video for one tour step, over the tour. Nothing downloads until it is opened. */
export function TourVideo({ src, title, onClose }: { src: string; title: string; onClose: () => void }) {
  const [failed, setFailed] = useState(false);
  const close = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    close.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.fullscreenElement && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      before?.focus({ preventScroll: true });
    };
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Video: ${title}`}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-3 sm:p-8"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full max-w-[min(1100px,calc((100dvh-8rem)*16/9))] rounded-[3px] border border-brass bg-surface font-sans">
        <div className="flex items-center justify-between gap-3 px-3 py-2">
          <h2 className="text-[14px] font-bold text-ink">{title}</h2>
          <button ref={close} onClick={onClose} aria-label="Close video" className="p-2 text-faint hover:text-ink">
            <X className="size-4" aria-hidden />
          </button>
        </div>
        {failed ? (
          <p className="px-3 pb-6 pt-3 text-[13px] text-muted">
            The video couldn&apos;t be loaded. Try again in a minute; the tour works without it.
          </p>
        ) : (
          <video
            src={src}
            controls
            autoPlay
            playsInline
            onError={() => setFailed(true)}
            className="block aspect-video w-full bg-black"
          />
        )}
      </div>
    </div>
  );
}
