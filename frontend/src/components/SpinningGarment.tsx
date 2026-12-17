"use client";

import { garmentSvg } from "@/lib/garments";
import { cn } from "@/lib/format";

/**
 * A garment rotating on a turntable. Pass `videoSrc` (a looping product-spin
 * video, ideally on a transparent or #e3e0da background) and it plays that;
 * until then a flat silhouette spins in 3D as a stand-in.
 */
export function SpinningGarment({
  kind,
  videoSrc,
  label,
  className,
}: {
  kind: "tee" | "jeans";
  videoSrc?: string | null;
  label: string;
  className?: string;
}) {
  const svg = kind === "tee" ? garmentSvg("top", "black") : garmentSvg("bottom", "denim");
  return (
    <figure className={cn("relative flex flex-col items-center", className)} aria-label={label}>
      <div className="relative w-full aspect-[3/4] grid place-items-center">
        {/* orbit arrows, like the sketch's circular arrows */}
        <svg viewBox="0 0 200 200" className="orbit absolute inset-[6%] text-walnut/35" aria-hidden>
          <defs>
            <marker id={`ah-${kind}`} viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
              <path d="M0 0 L10 5 L0 10 z" fill="currentColor" />
            </marker>
          </defs>
          <path d="M40 100 A60 60 0 0 1 150 62" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" markerEnd={`url(#ah-${kind})`} />
          <path d="M160 100 A60 60 0 0 1 50 138" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" markerEnd={`url(#ah-${kind})`} />
        </svg>

        {videoSrc ? (
          <video src={videoSrc} autoPlay loop muted playsInline className="relative size-[88%] object-contain mix-blend-multiply" />
        ) : (
          <div className="relative size-[72%] [perspective:700px]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={svg} alt="" className="turntable size-full object-contain drop-shadow-[0_18px_18px_rgba(40,30,20,0.25)]" />
          </div>
        )}
        {/* turntable shadow */}
        <div className="absolute bottom-[15%] h-4 w-1/2 rounded-[50%] bg-black/15 blur-md" aria-hidden />
      </div>
      <figcaption className="mt-1 text-xs uppercase tracking-[0.18em] text-black/40">{label}</figcaption>
    </figure>
  );
}
