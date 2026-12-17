"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { garmentSvg } from "@/lib/garments";
import { cn } from "@/lib/format";

type Phase = "idle" | "open" | "enter";

/** Tilted cream tiles floating around the wardrobe (the matcha page's fruit cards, but clothes). */
const TILES: Array<{ cat: string; color: string; pattern?: string; className: string; rotate: number; delay: number }> = [
  { cat: "outerwear", color: "camel", className: "left-[3%] top-[44%] size-28 sm:size-40", rotate: -14, delay: 0 },
  { cat: "top", color: "white", className: "left-[16%] top-[24%] size-24 sm:size-36", rotate: 9, delay: 0.6 },
  { cat: "bottom", color: "denim", className: "right-[16%] top-[24%] size-24 sm:size-36", rotate: -8, delay: 0.3 },
  { cat: "dress", color: "black", className: "right-[3%] top-[44%] size-28 sm:size-40", rotate: 13, delay: 0.9 },
];

/** Garments visible inside the wardrobe once the doors swing open. */
const HANGING: Array<[string, string, string?]> = [
  ["outerwear", "camel"],
  ["top", "cream"],
  ["dress", "black"],
  ["top", "light blue"],
  ["bottom", "denim"],
  ["outerwear", "charcoal"],
];

export function EnterCloset() {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("idle");
  const timers = useRef<number[]>([]);

  useEffect(() => {
    router.prefetch("/closet");
    const t = timers.current;
    return () => t.forEach(clearTimeout);
  }, [router]);

  const enter = () => {
    if (phase !== "idle") return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setPhase("open");
    timers.current.push(window.setTimeout(() => setPhase("enter"), reduced ? 50 : 700));
    timers.current.push(window.setTimeout(() => router.push("/closet"), reduced ? 150 : 1900));
  };

  return (
    <div className="min-h-dvh bg-stone p-2.5 sm:p-4">
      <div
        className={cn(
          "relative min-h-[calc(100dvh-20px)] sm:min-h-[calc(100dvh-32px)] overflow-hidden rounded-[28px] sm:rounded-[40px]",
          "bg-[radial-gradient(120%_80%_at_50%_30%,#4a3a2e_0%,#2e241d_55%,#1f1914_100%)] text-[#f1ebe0]",
          phase !== "idle" && "wardrobe-open",
          phase === "enter" && "wardrobe-enter",
        )}
      >
        {/* top bar */}
        <div className="wardrobe-fade relative z-20 flex items-center justify-between px-6 sm:px-10 pt-6 sm:pt-8">
          <span className="font-display text-[28px] leading-none">fitcheck</span>
          <span className="hidden sm:inline text-xs tracking-[0.2em] uppercase text-[#f1ebe0]/50">Your digital wardrobe</span>
        </div>

        {/* Enter your closet */}
        <div className="wardrobe-fade relative z-20 flex justify-center mt-6 sm:mt-4">
          <button
            onClick={enter}
            className="group inline-flex items-center gap-3 rounded-full bg-[#f1ebe0] text-ink pl-7 pr-2 h-14 font-display text-xl sm:text-2xl shadow-[0_20px_50px_-15px_rgba(0,0,0,0.6)] transition hover:gap-4 active:scale-[0.98]"
          >
            Enter your closet
            <span className="grid place-items-center size-10 rounded-full bg-ink text-[#f1ebe0] transition-transform group-hover:translate-x-0.5">
              <ArrowRight className="size-5" />
            </span>
          </button>
        </div>

        {/* floating garment tiles */}
        {TILES.map((t, i) => (
          <div
            key={i}
            aria-hidden
            className={cn("wardrobe-fade absolute z-10 hidden md:block", t.className)}
            style={{ transform: `rotate(${t.rotate}deg)` }}
          >
            <div
              className="sway size-full rounded-[28%] bg-[#eee8dc] shadow-[0_30px_60px_-20px_rgba(0,0,0,0.55)] grid place-items-center"
              style={{ animationDelay: `${t.delay}s` }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={garmentSvg(t.cat, t.color, t.pattern)} alt="" className="w-[62%] drop-shadow-md" />
            </div>
          </div>
        ))}

        {/* the wardrobe */}
        <div className="wardrobe-stage relative z-10 flex justify-center mt-8 sm:mt-10">
          <div className="wardrobe-zoom relative" style={{ transformOrigin: "50% 48%" }}>
            <Wardrobe onOpen={enter} />
          </div>
        </div>

        {/* headline, like the matcha page's bottom line */}
        <h1
          aria-hidden
          className="wardrobe-fade pointer-events-none absolute inset-x-0 bottom-3 sm:bottom-5 z-20 text-center font-display font-medium [font-variation-settings:'SOFT'_100] text-[13vw] sm:text-[8.5vw] leading-[0.9] text-[#f1ebe0] [text-shadow:0_8px_40px_rgba(0,0,0,0.45)]"
        >
          Wear what you own
        </h1>

        {/* the light inside the closet fills the screen as we walk in */}
        <div
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-0 z-30 bg-paper transition-opacity duration-500",
            phase === "enter" ? "opacity-100 delay-[650ms]" : "opacity-0",
          )}
        />
      </div>
    </div>
  );
}

const WOOD =
  "repeating-linear-gradient(92deg, rgba(0,0,0,0.00) 0px, rgba(0,0,0,0.06) 2px, rgba(0,0,0,0.00) 5px, rgba(255,255,255,0.03) 9px, rgba(0,0,0,0.00) 13px), linear-gradient(180deg, #8d6a4b 0%, #7a5a3f 45%, #6a4c34 100%)";

function Wardrobe({ onOpen }: { onOpen: () => void }) {
  return (
    <div className="relative w-[min(78vw,340px)] sm:w-[360px]">
      {/* crown molding */}
      <div className="mx-[-4%] h-5 rounded-t-md bg-walnut-dark shadow-[inset_0_-3px_0_rgba(0,0,0,0.25)]" />
      <div className="mx-[-1.5%] h-2 bg-[#5d4330]" />

      {/* body */}
      <div className="relative aspect-[0.78] p-[4%] shadow-[0_40px_80px_-30px_rgba(0,0,0,0.8)]" style={{ background: WOOD }}>
        {/* interior, lit */}
        <div className="absolute inset-[4%] overflow-hidden bg-[radial-gradient(90%_70%_at_50%_20%,#f7f4ee_0%,#e7e2da_60%,#d3ccc1_100%)] shadow-[inset_0_10px_30px_rgba(0,0,0,0.25)]">
          {/* rail */}
          <div className="absolute left-[4%] right-[4%] top-[12%] h-[5px] rounded-full bg-gradient-to-b from-[#c9a86f] to-[#8f7148] shadow" />
          <div className="absolute left-[6%] right-[6%] top-[12%] flex justify-between">
            {HANGING.map(([cat, color], i) => (
              <div key={i} className="sway flex flex-col items-center w-[15%]" style={{ animationDelay: `${i * 0.35}s` }}>
                <div className="h-[10px] w-px bg-black/40" />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={garmentSvg(cat, color)} alt="" className="w-[210%] max-w-none -mt-1 drop-shadow" />
              </div>
            ))}
          </div>
          {/* shelf with folded knits */}
          <div className="absolute inset-x-0 bottom-[14%] h-[6px] bg-[#b39676]" />
          <div className="absolute bottom-[calc(14%+6px)] left-[10%] flex gap-1.5">
            {["#d9cbb8", "#8a8a8a", "#3a3a3a"].map((c) => (
              <div key={c} className="h-3 w-10 rounded-sm" style={{ background: c }} />
            ))}
          </div>
        </div>

        {/* doors */}
        <button
          type="button"
          onClick={onOpen}
          aria-label="Open the closet"
          style={{ perspective: "1100px" }}
          className="absolute inset-[4%] flex focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#f1ebe0]"
        >
          <Door side="left" />
          <Door side="right" />
        </button>
      </div>

      {/* base + feet */}
      <div className="mx-[-1.5%] h-3 bg-walnut-dark" />
      <div className="flex justify-between px-[6%]">
        <div className="h-3 w-5 rounded-b bg-[#3f2c1f]" />
        <div className="h-3 w-5 rounded-b bg-[#3f2c1f]" />
      </div>
      {/* floor shadow */}
      <div className="mx-auto -mt-1 h-6 w-[110%] -translate-x-[4.5%] rounded-[50%] bg-black/40 blur-xl" />
    </div>
  );
}

function Door({ side }: { side: "left" | "right" }) {
  return (
    <div
      className={cn("wardrobe-door relative h-full w-1/2", side)}
      style={{
        background: WOOD,
        boxShadow:
          side === "left"
            ? "inset -1px 0 0 rgba(0,0,0,0.35), 6px 0 18px -10px rgba(0,0,0,0.6)"
            : "inset 1px 0 0 rgba(255,255,255,0.08), -6px 0 18px -10px rgba(0,0,0,0.6)",
      }}
    >
      {/* raised panels */}
      <div className="absolute inset-x-[14%] top-[7%] h-[40%] rounded-[3px] border border-black/25 shadow-[inset_0_0_0_3px_rgba(255,255,255,0.05),inset_0_2px_10px_rgba(0,0,0,0.25)]" />
      <div className="absolute inset-x-[14%] bottom-[7%] h-[40%] rounded-[3px] border border-black/25 shadow-[inset_0_0_0_3px_rgba(255,255,255,0.05),inset_0_2px_10px_rgba(0,0,0,0.25)]" />
      {/* brass knob */}
      <span
        className={cn(
          "absolute top-1/2 -translate-y-1/2 size-3.5 rounded-full bg-[radial-gradient(circle_at_35%_35%,#f3d9a4,#b8935c_55%,#7c5f34)] shadow-[0_2px_4px_rgba(0,0,0,0.5)]",
          side === "left" ? "right-[9%]" : "left-[9%]",
        )}
      />
    </div>
  );
}
