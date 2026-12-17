"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Info,
  Layers,
  RotateCcw,
  Scale,
  ShoppingBag,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Upload,
  Wand2,
} from "lucide-react";
import { api } from "@/lib/api";
import { prepareImage } from "@/lib/image";
import type { Attributes, DetectResponse, EvaluateResponse, Item } from "@/lib/types";
import { categoryKey, categoryLabel, templateLabel } from "@/lib/constants";
import { EST_PRICE_NOTE, cn, estMoney, money, pct, titleCase } from "@/lib/format";
import { Button, Card, ErrorBanner, FormalityDots, ItemImage, Sheet } from "@/components/ui";
import { FilePicker } from "@/components/FilePicker";
import { PhotoWithBoxes, boxColor } from "@/components/PhotoWithBoxes";
import { AttributeEditor, AttributeSummary, diffAttributes } from "@/components/AttributeEditor";
import { OutfitCard } from "@/components/OutfitCard";
import { OutfitModal } from "@/components/OutfitModal";
import { SuggestionsSection } from "@/components/Suggestions";
import { SustainabilityCard } from "@/components/Sustainability";
import { useToast } from "@/components/Toast";
import { usePlusAction } from "@/components/PlusAction";
import { SpinningGarment } from "@/components/SpinningGarment";

/**
 * Rotating product videos for the start screen. Drop the files in
 * frontend/public/spin/ and set the paths here, e.g. "/spin/black-tee.mp4".
 */
const SPIN_VIDEOS: { tee: string | null; jeans: string | null } = { tee: null, jeans: null };

/** Verdict colours, kept inside the closet's neutral palette. */
const DECISION_TONE = {
  BUY: "bg-gradient-to-br from-[#6d8062] to-[#46583f]",
  CONSIDER: "bg-gradient-to-br from-[#bf9a62] to-[#8c6a3c]",
  SKIP: "bg-gradient-to-br from-[#a35c49] to-[#6e3628]",
  UNSUPPORTED: "bg-gradient-to-br from-[#6f665d] to-[#433c36]",
} as const;

type Step = "start" | "detecting" | "select" | "evaluating" | "result";

export default function BuyPage() {
  const toast = useToast();
  const [step, setStep] = useState<Step>("start");
  const [preview, setPreview] = useState<string | null>(null);
  const [det, setDet] = useState<DetectResponse | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [draft, setDraft] = useState<Attributes>({});
  const [price, setPrice] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<EvaluateResponse | null>(null);
  const [editing, setEditing] = useState(false);
  const [added, setAdded] = useState(false);
  const [adding, setAdding] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [scanOpen, setScanOpen] = useState(false);

  usePlusAction(() => setScanOpen(true));

  /** Quick scan ("+") finished and the user wants the full breakdown: hand its result to this page. */
  const showFullResult = (d: DetectResponse, itemId: string, r: EvaluateResponse, photo: string) => {
    const it = d.items.find((x) => x.id === itemId);
    setPreview(photo);
    setDet(d);
    setSelected(itemId);
    setDraft({ ...(it?.attributes ?? {}) });
    setPrice("");
    setError(null);
    setAdded(false);
    setEditing(false);
    setResult(r);
    setStep("result");
    setScanOpen(false);
    window.scrollTo({ top: 0 });
  };

  const scanSheet = <QuickScanSheet open={scanOpen} onClose={() => setScanOpen(false)} onFull={showFullResult} />;

  useEffect(() => {
    if (step !== "detecting" && step !== "evaluating") return;
    setElapsed(0);
    const s = Date.now();
    const t = setInterval(() => setElapsed(Math.round((Date.now() - s) / 1000)), 500);
    return () => clearInterval(t);
  }, [step]);

  const selItem = det?.items.find((i) => i.id === selected) ?? null;

  const choose = (id: string) => {
    const it = det?.items.find((i) => i.id === id);
    if (!it) return;
    setSelected(id);
    setDraft({ ...it.attributes });
    setPrice(it.attributes.price != null ? String(it.attributes.price) : "");
    setEditing(false);
  };

  const onFiles = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    reset(false);
    setPreview(URL.createObjectURL(f));
    setStep("detecting");
    try {
      const { blob, name } = await prepareImage(f);
      const res = await api.detect(blob, "candidate", name);
      setDet(res);
      setStep("select");
      if (res.items.length === 1) {
        const it = res.items[0];
        setSelected(it.id);
        setDraft({ ...it.attributes });
        setPrice(it.attributes.price != null ? String(it.attributes.price) : "");
      }
    } catch (e) {
      setError((e as Error).message);
      setStep("start");
    }
  };

  const reset = (clearPreview = true) => {
    setDet(null);
    setSelected(null);
    setDraft({});
    setPrice("");
    setError(null);
    setResult(null);
    setAdded(false);
    setEditing(false);
    if (clearPreview) setPreview(null);
    setStep("start");
  };

  const priceNum = price === "" ? NaN : Number(price);
  // the price is optional: blank -> the backend estimates it from brand + type (the verdict labels it "est.")
  const priceOk = price === "" || (Number.isFinite(priceNum) && priceNum >= 0);

  const evaluate = async () => {
    if (!selItem || !priceOk) return;
    setError(null);
    setStep("evaluating");
    try {
      const changes = diffAttributes(selItem.attributes, draft);
      if (Object.keys(changes).length) {
        try {
          await api.updateItem(selItem.id, changes);
        } catch {
          toast("Couldn't save attribute edits — evaluating with detected tags", "error");
        }
      }
      const r = await api.evaluate(selItem.id, price === "" ? null : priceNum);
      setResult(r);
      setStep("result");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      setError((e as Error).message);
      setStep("select");
    }
  };

  /** Results page: enter / override the price and re-run the verdict (a user price always beats the estimate). */
  const recheck = async (p: number) => {
    const id = result?.item?.id ?? selected;
    if (!id) return;
    const r = await api.evaluate(id, p);
    setResult(r);
    setPrice(String(p));
  };

  const addToCloset = async () => {
    if (!result) return;
    setAdding(true);
    try {
      await api.candidateToCloset(result.item?.id ?? selected!);
      setAdded(true);
      toast("Added to your closet 🎉");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setAdding(false);
    }
  };

  if (step === "result" && result) {
    return (
      <div className="mx-auto max-w-2xl">
      {scanSheet}
      <ResultView
        r={result}
        fallbackImage={selItem?.image_url || selItem?.cutout_url}
        onAdd={addToCloset}
        adding={adding}
        added={added}
        onAgain={() => reset()}
        onBack={() => setStep("select")}
        onRecheck={recheck}
      />
      </div>
    );
  }

  return (
    <div>
      {scanSheet}
      <div className="pt-2 sm:pt-6">
        <h1 className="font-display text-[44px] sm:text-[64px] leading-[0.95]">Should I buy it?</h1>
        <p className="text-sm text-black/50 mt-2">Snap the item in the store — on a hanger, a rack, or on you.</p>
      </div>

      {error && (
        <div className="mt-4 mx-auto max-w-2xl">
          <ErrorBanner message={error} />
        </div>
      )}

      {step === "start" && (
        <div className="mt-8 sm:mt-12 grid grid-cols-2 lg:grid-cols-[1fr_1.35fr_1fr] items-center gap-x-4 gap-y-6 lg:gap-10">
          <SpinningGarment kind="tee" label="Black tee" videoSrc={SPIN_VIDEOS.tee} className="order-1 max-w-[170px] lg:max-w-[260px] w-full justify-self-center" />
          <div className="order-3 col-span-2 lg:order-2 lg:col-span-1">
            <CaptureCards onFiles={onFiles} />
            <p className="text-center text-[13px] text-black/45 mt-4 max-w-sm mx-auto">
              We count the new outfits it unlocks with your closet, check for look-alikes you already own, and work out
              the cost per wear.
            </p>
          </div>
          <SpinningGarment kind="jeans" label="Denim" videoSrc={SPIN_VIDEOS.jeans} className="order-2 lg:order-3 max-w-[170px] lg:max-w-[260px] w-full justify-self-center" />
        </div>
      )}

      {(step === "detecting" || step === "select" || step === "evaluating") && preview && (
        <div className="space-y-4 mt-6 mx-auto max-w-2xl">
          <PhotoWithBoxes
            src={det?.image_url || preview}
            boxes={(det?.items ?? []).map((i) => ({ id: i.id, bbox: i.bbox, label: i.label }))}
            selectedId={selected}
            onSelect={step === "select" ? choose : undefined}
            scanning={step === "detecting"}
          />

          {step === "detecting" && (
            <LoadingLine
              elapsed={elapsed}
              msgs={["Finding the item…", "Cutting it out…", "Reading color, fabric & price tag…"]}
            />
          )}

          {step === "select" && det && det.items.length === 0 && (
            <Card className="p-5 text-center">
              <p className="font-semibold">We couldn&apos;t find a clothing item</p>
              <p className="text-sm text-black/55 mt-1">Try again with the item filling more of the frame.</p>
              <Button className="mt-4" variant="secondary" onClick={() => reset()}>
                <RotateCcw className="size-4" /> Try another photo
              </Button>
            </Card>
          )}

          {step === "select" && det && det.items.length > 1 && (
            <div>
              <p className="text-sm font-semibold mb-2">
                {selected ? "Considering:" : `We found ${det.items.length} items — which one are you considering?`}
              </p>
              <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4 pb-1">
                {det.items.map((it, i) => (
                  <button
                    key={it.id}
                    onClick={() => choose(it.id)}
                    className={cn(
                      "shrink-0 w-24 rounded-2xl border-2 bg-white p-1 transition",
                      selected === it.id ? "border-accent" : "border-transparent",
                    )}
                  >
                    <div className="relative">
                      <ItemImage src={it.image_url || it.cutout_url} className="aspect-square rounded-xl" pad={false} />
                      <span
                        className="absolute top-1 left-1 grid place-items-center size-5 rounded-full text-[10px] font-bold text-white"
                        style={{ background: boxColor(i) }}
                      >
                        {i + 1}
                      </span>
                    </div>
                    <div className="text-[11px] font-medium mt-1 truncate px-0.5">
                      {titleCase(it.attributes.subcategory || it.label)}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {(step === "select" || step === "evaluating") && selItem && (
            <Card className="p-4">
              <div className="flex gap-3">
                <ItemImage src={selItem.image_url || selItem.cutout_url} className="size-24 rounded-2xl border border-black/5 shrink-0" pad={false} />
                <div className="flex-1 min-w-0">
                  <AttributeSummary a={draft} />
                  <div className="flex flex-wrap items-center gap-1.5 mt-2">
                    <Tag>{categoryLabel(draft.category)}</Tag>
                    {(draft.seasons ?? []).slice(0, 3).map((s) => (
                      <Tag key={s}>{titleCase(s)}</Tag>
                    ))}
                    {(draft.style_tags ?? []).slice(0, 2).map((s) => (
                      <Tag key={s}>{s}</Tag>
                    ))}
                  </div>
                  <div className="flex items-center gap-2 mt-2 text-xs text-black/50">
                    Formality <FormalityDots value={draft.formality} />
                    {draft.brand ? <span>· {draft.brand}</span> : null}
                  </div>
                </div>
              </div>
              <button
                onClick={() => setEditing((e) => !e)}
                className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-black/55"
              >
                {editing ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                {editing ? "Hide details" : "Fix details"}
              </button>
              {editing && (
                <div className="mt-3">
                  <AttributeEditor value={draft} onChange={setDraft} showPrice={false} />
                </div>
              )}

              <div className="mt-4">
                <label className="block text-[11px] font-semibold uppercase tracking-wide text-black/45 mb-1">
                  Price {selItem.attributes.price != null ? "· from tag" : "· optional"}
                </label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-lg text-black/40">$</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="0.01"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    placeholder={
                      draft.estimated_price_usd != null
                        ? `Optional · ${estMoney(Number(draft.estimated_price_usd))}`
                        : "Optional · we'll estimate it"
                    }
                    className={cn(
                      "w-full h-14 rounded-2xl border bg-white pl-9 pr-4 text-xl font-semibold outline-none focus:ring-2 focus:ring-accent/15",
                      !priceOk && price !== "" ? "border-rose-300" : "border-black/10 focus:border-accent",
                    )}
                  />
                </div>
                {price === "" && (
                  <p className="text-[11px] text-black/45 mt-1.5 flex items-center gap-1" data-testid="price-optional-hint">
                    <Info className="size-3.5 shrink-0" />
                    Leave it blank and we&apos;ll estimate it from the brand and type.
                  </p>
                )}
              </div>

              <Button
                size="lg"
                variant="accent"
                className="mt-4"
                onClick={() => evaluate()}
                loading={step === "evaluating"}
                disabled={!priceOk}
              >
                {!priceOk ? (
                  "Enter a valid price"
                ) : step === "evaluating" ? (
                  "Evaluating…"
                ) : (
                  <>
                    <Wand2 className="size-5" /> Evaluate
                  </>
                )}
              </Button>
              {step === "evaluating" && (
                <div className="mt-3">
                  <LoadingLine
                    elapsed={elapsed}
                    msgs={["Pairing with your closet…", "Scoring outfit compatibility…", "Checking for look-alikes…"]}
                  />
                </div>
              )}
            </Card>
          )}

          {step === "select" && (
            <button onClick={() => reset()} className="w-full text-sm font-semibold text-black/50 py-2">
              Use a different photo
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Tag({ children }: { children: React.ReactNode }) {
  return <span className="rounded-full bg-black/5 px-2 py-0.5 text-[11px] font-medium text-black/60">{children}</span>;
}

function LoadingLine({ elapsed, msgs }: { elapsed: number; msgs: string[] }) {
  const i = Math.min(msgs.length - 1, Math.floor(elapsed / 4));
  return (
    <div className="space-y-2">
      <div className="h-1.5 rounded-full bg-black/5 overflow-hidden">
        <div className="h-full bg-accent transition-all duration-500" style={{ width: `${Math.min(92, 10 + elapsed * 7)}%` }} />
      </div>
      <p className="text-xs text-black/50">
        {msgs[i]} <span className="tabular-nums">{elapsed}s</span>
      </p>
    </div>
  );
}

/* ------------------------------ Results ------------------------------ */

function ResultView({
  r,
  fallbackImage,
  onAdd,
  adding,
  added,
  onAgain,
  onBack,
  onRecheck,
}: {
  r: EvaluateResponse;
  fallbackImage?: string;
  onAdd: () => void;
  adding: boolean;
  added: boolean;
  onAgain: () => void;
  onBack: () => void;
  onRecheck?: (price: number) => Promise<void>;
}) {
  const decision = String(r.verdict?.decision ?? "").toUpperCase();
  const buy = decision === "BUY";
  const consider = decision === "CONSIDER";
  const unsupported = decision === "UNSUPPORTED" || r.supported === false;
  const item = r.item;
  const a = item?.attributes ?? {};
  const currency = r.value?.currency || a.currency || "USD";
  const n = r.total_new_outfits ?? r.outfits?.length ?? 0;
  const score = r.verdict?.score ?? r.value?.value_score ?? null; // 0-100
  const maxPossible = r.value?.versatility?.max_possible ?? null;
  const cpw = r.value?.cost_per_wear ?? null;
  const bar = r.value?.price_bar ?? null;
  const barSource = r.value?.price_bar_source;
  const personalBar = barSource === "closet_median" || barSource === "closet_estimates";
  const barApprox = barSource === "closet_estimates" ? "~" : "";
  const estimated = r.value?.price_source === "estimated";
  const priceText =
    r.value?.price == null ? "" : estimated ? estMoney(r.value.price, currency) : money(r.value.price, currency);
  const catNoun = CATEGORY_NOUN[categoryKey(item?.category) ?? ""] ?? "item";

  const groups = useMemo(() => {
    const m = new Map<string, typeof r.outfits>();
    for (const o of r.outfits ?? []) {
      if (!m.has(o.template)) m.set(o.template, []);
      m.get(o.template)!.push(o);
    }
    for (const list of m.values()) list.sort((x, y) => y.score - x.score);
    const names = Array.from(new Set([...(r.template_names ?? []), ...Object.keys(r.outfit_count_by_template ?? {}), ...m.keys()]));
    return names.map((t) => ({ t, list: m.get(t) ?? [], count: r.outfit_count_by_template?.[t] ?? m.get(t)?.length ?? 0 }));
  }, [r]);

  // Flat list (in on-screen order) so the zoom modal can step through every outfit.
  const flat = useMemo(() => groups.flatMap((g) => g.list), [groups]);
  const offsets = useMemo(() => {
    const o: Record<string, number> = {};
    let acc = 0;
    for (const g of groups) {
      o[g.t] = acc;
      acc += g.list.length;
    }
    return o;
  }, [groups]);
  const [zoom, setZoom] = useState<number | null>(null);
  const closeZoom = useCallback(() => setZoom(null), []);

  return (
    <div className="space-y-4">
      <button onClick={onBack} className="inline-flex items-center gap-1 text-sm font-semibold text-black/55 -mt-1">
        <ArrowLeft className="size-4" /> Back
      </button>

      {/* Verdict hero */}
      <div
        className={cn(
          "pop rounded-[28px] p-5 text-white relative overflow-hidden",
          unsupported
            ? DECISION_TONE.UNSUPPORTED
            : buy
              ? DECISION_TONE.BUY
              : consider
                ? DECISION_TONE.CONSIDER
                : DECISION_TONE.SKIP,
        )}
        data-testid="verdict-card"
        data-decision={decision}
      >
        <div className="absolute -right-8 -top-8 size-40 rounded-full bg-white/10" />
        <div className="flex items-start gap-4 relative">
          <div className="flex-1 min-w-0">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-2.5 py-1 text-xs font-semibold">
              {unsupported ? (
                <Info className="size-3.5" />
              ) : buy ? (
                <ThumbsUp className="size-3.5" />
              ) : consider ? (
                <Scale className="size-3.5" />
              ) : (
                <ThumbsDown className="size-3.5" />
              )}
              {unsupported ? "Heads up" : "Our verdict"}
            </div>
            <div
              className={cn(
                "font-display font-semibold mt-2 leading-none",
                unsupported ? "text-3xl" : consider ? "text-4xl sm:text-6xl" : "text-6xl",
              )}
            >
              {unsupported ? "Can't score outfits" : buy ? "BUY" : consider ? "CONSIDER" : "SKIP"}
            </div>
            {!unsupported && score != null && (
              <div className="mt-2 leading-none" aria-label={`Score ${score} out of 100`} data-testid="verdict-score">
                <span className="text-3xl font-black tabular-nums">{score}</span>
                <span className="text-sm font-semibold text-white/75">/100</span>
              </div>
            )}
            <div className="text-sm text-white/85 mt-2 font-medium">
              {titleCase([a.primary_color, a.subcategory || a.category].filter(Boolean).join(" "))}
              {priceText ? ` · ${priceText}` : ""}
            </div>
          </div>
          <div className="size-28 rounded-3xl bg-white shadow-lg overflow-hidden shrink-0 rotate-3">
            <ItemImage src={item?.image_url || item?.cutout_url || fallbackImage} className="size-full" />
          </div>
        </div>
        {!unsupported && score != null && <ScoreBar score={score} bands={r.verdict?.bands} />}
        {r.verdict?.reasons?.length > 0 && (
          <ul className="mt-4 space-y-1.5 relative">
            {r.verdict.reasons.slice(0, 2).map((x, i) => (
              <li key={i} className="flex gap-2 text-sm leading-snug">
                <span className="size-1.5 rounded-full bg-white mt-[7px] shrink-0 opacity-90" />
                <span>{x}</span>
              </li>
            ))}
          </ul>
        )}
        {!unsupported && r.verdict?.components && (
          <ScoreBreakdown c={r.verdict.components} cappedBy={r.verdict.capped_by} />
        )}
      </div>

      {/* Headline stats */}
      <Card className="p-5" data-testid="headline-stats">
        <div className="flex items-baseline gap-2">
          <span className="text-5xl font-black tracking-tight tabular-nums">{n}</span>
          <span className="text-lg font-semibold leading-tight">
            new outfit{n === 1 ? "" : "s"}
            <span className="block text-xs font-medium text-black/50">
              {maxPossible != null && !unsupported
                ? `of ${maxPossible} a ${catNoun} could make with your closet`
                : "created with your closet"}
            </span>
          </span>
        </div>
        <div className="grid grid-cols-3 gap-2 mt-4">
          <Stat
            label="Cost / wear"
            value={cpw == null ? "—" : money(cpw, currency, 2)}
            note={
              cpw != null && bar != null
                ? `${personalBar ? (barApprox ? "usual" : "your usual") : "typical"} ${barApprox}${money(bar, currency, 2)}`
                : r.value?.expected_wears
                  ? `~${Math.round(r.value.expected_wears)} wears`
                  : undefined
            }
            tone={cpw != null && bar != null ? (cpw <= bar ? "good" : cpw > 2 * bar ? "bad" : "warn") : undefined}
          />
          <Stat
            label="Versatility"
            value={maxPossible == null || unsupported ? "—" : `${n}`}
            suffix={maxPossible == null || unsupported ? "" : `/${maxPossible}`}
            bar={r.verdict?.components?.versatility?.score ?? null}
            note={maxPossible ? `${Math.round((100 * n) / maxPossible)}% of max` : undefined}
          />
          <Stat
            label={estimated ? "Price · est." : "Price"}
            value={estimated ? `~${money(Math.round(r.value.price ?? 0), currency, 0)}` : money(r.value?.price, currency)}
            note={r.value?.expected_wears ? `~${Math.round(r.value.expected_wears)} wears` : undefined}
          />
        </div>
        {onRecheck && !unsupported && <PriceCheck r={r} currency={currency} onRecheck={onRecheck} />}
      </Card>

      <RedundancyCard r={r} />

      {/* Outfits */}
      <div>
        <div className="flex items-center gap-2 mb-2 mt-2">
          <Sparkles className="size-4 text-accent" />
          <h2 className="font-bold text-lg tracking-tight">Outfits it unlocks</h2>
        </div>
        {n === 0 ? (
          <Card className="p-5 text-sm text-black/55">
            {unsupported
              ? r.message || "Outfit scoring isn't available for this category yet."
              : "Nothing matched well enough yet. Try setting outfit matching to Chill in Settings, or add more of your closet."}
          </Card>
        ) : (
          <div className="space-y-5">
            {groups
              .filter((g) => g.count > 0 || g.list.length > 0)
              .map((g) => (
                <OutfitGroup
                  key={g.t}
                  template={g.t}
                  list={g.list}
                  count={g.count}
                  candidateId={item?.id}
                  onOpen={(i) => setZoom(offsets[g.t] + i)}
                />
              ))}
            {r.outfits_truncated && (
              <p className="text-xs text-center text-black/45">Showing the top-scoring outfits for each combination.</p>
            )}
          </div>
        )}
      </div>

      {/* Sustainability estimate (informational; hidden for unsupported items such as accessories) */}
      <SustainabilityCard s={r.sustainability} />

      {/* Live-shopping picks: fetched after the verdict renders (SKIP / CONSIDER -> alternatives, BUY -> pairings) */}
      {!unsupported && (buy || consider || decision === "SKIP") && (
        <SuggestionsSection key={r.evaluation_id} evaluationId={r.evaluation_id} decision={decision} />
      )}

      <OutfitModal outfits={flat} index={zoom} candidateId={item?.id} onIndex={setZoom} onClose={closeZoom} />

      {/* Actions */}
      <div className="sticky bottom-28 z-10 pt-2">
        <div className="rounded-3xl bg-white/95 backdrop-blur border border-black/5 shadow-xl p-2.5 flex gap-2">
          <Button variant="secondary" onClick={onAgain} className="shrink-0 w-11 !px-0 sm:w-auto sm:!px-5" aria-label="Try another" title="Try another">
            <RotateCcw className="size-4" /> <span className="hidden sm:inline">Try another</span>
          </Button>
          {added ? (
            <Link
              href="/closet"
              className="flex-1 inline-flex items-center justify-center gap-2 h-11 rounded-full bg-emerald-500 text-white font-semibold"
            >
              <Check className="size-4" /> In your closet · View
            </Link>
          ) : (
            <Button onClick={onAdd} loading={adding} className="flex-1 min-w-0 px-3">
              <ShoppingBag className="size-4 shrink-0" /> <span className="truncate">I bought it — add to closet</span>
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

const CATEGORY_NOUN: Record<string, string> = {
  top: "top",
  bottom: "bottom",
  outerwear: "layer",
  dress: "dress",
  shoes: "pair of shoes",
};

/** Estimated price note ("est. ~$60 · Estimated from brand and type …") + enter / override the price and re-check. */
function PriceCheck({
  r,
  currency,
  onRecheck,
}: {
  r: EvaluateResponse;
  currency: string;
  onRecheck: (price: number) => Promise<void>;
}) {
  const toast = useToast();
  const estimated = r.value?.price_source === "estimated";
  const [open, setOpen] = useState(false);
  const [val, setVal] = useState("");
  const [busy, setBusy] = useState(false);
  const n = Number(val);
  const ok = val !== "" && Number.isFinite(n) && n >= 0;
  const submit = async () => {
    if (!ok) return;
    setBusy(true);
    try {
      await onRecheck(n);
      setOpen(false);
      setVal("");
      toast("Verdict updated with your price");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };
  if (!estimated && !open) {
    return (
      <button onClick={() => setOpen(true)} className="mt-3 text-xs font-semibold text-accent" data-testid="change-price">
        Change price &amp; re-check
      </button>
    );
  }
  const conf = r.value?.price_confidence;
  return (
    <div
      className={cn("mt-3 rounded-2xl p-3", estimated ? "bg-amber-50 border border-amber-200" : "bg-paper")}
      data-testid="price-estimate-note"
    >
      {estimated && (
        <div className="flex gap-2 text-xs text-amber-900 leading-snug" title={EST_PRICE_NOTE}>
          <Info className="size-4 shrink-0 mt-px" aria-label={EST_PRICE_NOTE} />
          <span>
            <b>{estMoney(r.value?.price, currency)}</b> — {EST_PRICE_NOTE}.
            {conf ? <span className="text-amber-900/60"> ({conf} confidence)</span> : null}
          </span>
        </div>
      )}
      <div className={cn("flex gap-2", estimated && "mt-2.5")}>
        <div className="relative flex-1 min-w-0">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-black/40">$</span>
          <input
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            value={val}
            onChange={(e) => setVal(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submit()}
            placeholder={estimated ? "Actual price" : "New price"}
            aria-label="Price"
            className="w-full h-9 rounded-full border border-black/10 bg-white pl-6 pr-3 text-sm font-semibold outline-none focus:border-accent"
          />
        </div>
        <Button size="sm" variant="accent" onClick={submit} loading={busy} disabled={!ok}>
          Re-check
        </Button>
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  suffix,
  bar,
  note,
  tone,
}: {
  label: string;
  value: string;
  suffix?: string;
  bar?: number | null;
  note?: string;
  tone?: "good" | "warn" | "bad";
}) {
  return (
    <div className="rounded-2xl bg-paper px-3 py-2.5 min-w-0">
      <div className="text-[10px] font-semibold uppercase tracking-wide text-black/45">{label}</div>
      <div
        className={cn(
          "text-lg font-bold tabular-nums mt-0.5",
          tone === "good" ? "text-emerald-700" : tone === "bad" ? "text-rose-600" : tone === "warn" ? "text-amber-700" : "",
        )}
      >
        {value}
        {suffix && <span className="text-xs font-medium text-black/40">{suffix}</span>}
      </div>
      {bar != null && (
        <div className="h-1 rounded-full bg-black/10 mt-1 overflow-hidden">
          <div className="h-full bg-accent" style={{ width: `${Math.max(0, Math.min(100, bar))}%` }} />
        </div>
      )}
      {note && <div className="text-[11px] text-black/45 mt-0.5 truncate">{note}</div>}
    </div>
  );
}

/** 0-100 score with the SKIP | CONSIDER | BUY bands marked. */
function ScoreBar({ score, bands }: { score: number; bands?: { BUY: number; CONSIDER: number } }) {
  const buyAt = bands?.BUY ?? 65;
  const considerAt = bands?.CONSIDER ?? 45;
  const pos = Math.max(0, Math.min(100, score));
  return (
    <div className="relative mt-4" aria-hidden>
      <div className="relative h-2 rounded-full bg-white/25 overflow-hidden">
        <div className="absolute inset-y-0 left-0 bg-white/85 rounded-full" style={{ width: `${pos}%` }} />
      </div>
      <div className="absolute -top-0.5 h-3 w-px bg-white/70" style={{ left: `${considerAt}%` }} />
      <div className="absolute -top-0.5 h-3 w-px bg-white/70" style={{ left: `${buyAt}%` }} />
      <div className="relative h-3.5 mt-1 text-[10px] font-semibold uppercase tracking-wide text-white/75">
        <span className="absolute left-0">Skip</span>
        <span className="absolute -translate-x-1/2" style={{ left: `${(considerAt + buyAt) / 2}%` }}>
          Consider
        </span>
        <span className="absolute right-0">Buy</span>
      </div>
    </div>
  );
}

/** Compact sub-score line: versatility, outfit quality, cost per wear (0-100) + gap-fill / similarity points. */
function ScoreBreakdown({
  c,
  cappedBy,
}: {
  c: NonNullable<EvaluateResponse["verdict"]["components"]>;
  cappedBy?: string | null;
}) {
  const parts: string[] = [];
  const sc = (k: string, label: string) => {
    const v = c[k]?.score;
    if (v != null) parts.push(`${label} ${Math.max(0, Math.round(Number(v)))}`);
  };
  sc("versatility", "Versatility");
  sc("outfit_quality", "Match quality");
  sc("cost", "Cost/wear");
  const gap = Number(c.gap_fill?.points ?? 0);
  if (gap) parts.push(`${gap > 0 ? "+" : ""}${gap} ${gap > 0 ? "fills a gap" : "crowded"}`);
  const sim = Number(c.similarity?.points ?? 0);
  if (sim) parts.push(`${sim} similar`);
  if (cappedBy === "near_duplicate") parts.push("capped: near-duplicate");
  else if (cappedBy === "no_outfits") parts.push("capped: no outfits");
  else if (cappedBy) parts.push("capped: nothing to pair with yet");
  if (!parts.length) return null;
  return <div className="mt-3 text-[11px] font-medium text-white/80 relative">{parts.join(" · ")}</div>;
}

function RedundancyCard({ r }: { r: EvaluateResponse }) {
  const level = r.redundancy?.level ?? "none";
  const matches = r.redundancy?.matches ?? [];
  const cfg =
    level === "near_duplicate"
      ? { t: "You basically own this", sub: "Near-duplicate of something in your closet", c: "bg-rose-50 text-rose-700 border-rose-200", icon: Copy }
      : level === "similar"
        ? { t: "Similar to what you own", sub: "Some overlap with your closet", c: "bg-amber-50 text-amber-700 border-amber-200", icon: Layers }
        : { t: "Fills a gap", sub: "Nothing quite like it in your closet", c: "bg-emerald-50 text-emerald-700 border-emerald-200", icon: Sparkles };
  const Icon = cfg.icon;
  return (
    <Card className="p-4">
      <div className="flex items-center gap-3">
        <div className={cn("grid place-items-center size-10 rounded-2xl border", cfg.c)}>
          <Icon className="size-5" />
        </div>
        <div className="flex-1">
          <div className="font-semibold leading-tight">{cfg.t}</div>
          <div className="text-xs text-black/50">{cfg.sub}</div>
        </div>
        <span className={cn("rounded-full border px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide", cfg.c)}>
          {level === "near_duplicate" ? "Duplicate" : level === "similar" ? "Similar" : "Unique"}
        </span>
      </div>
      {matches.length > 0 && (
        <div className="mt-4">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-black/45 mb-2">Closest items you own</div>
          <div className="flex gap-2.5 overflow-x-auto no-scrollbar -mx-1 px-1">
            {matches.map((m) => (
              <MatchTile key={m.item.id} item={m.item} sim={m.similarity} />
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}

function MatchTile({ item, sim }: { item: Item; sim: number }) {
  const v = sim <= 1 ? sim * 100 : sim;
  return (
    <div className="shrink-0 w-28">
      <div className="relative rounded-2xl border border-black/5 overflow-hidden">
        <ItemImage src={item.image_url || item.cutout_url} className="aspect-square" />
        <span
          className={cn(
            "absolute bottom-1.5 right-1.5 rounded-full px-1.5 py-0.5 text-[11px] font-bold text-white tabular-nums",
            v >= 90 ? "bg-rose-500" : v >= 75 ? "bg-amber-500" : "bg-black/60",
          )}
        >
          {pct(sim)}
        </span>
      </div>
      <div className="text-xs font-medium mt-1 truncate">
        {titleCase(item.attributes?.subcategory || categoryLabel(item.category))}
      </div>
    </div>
  );
}

function OutfitGroup({
  template,
  list,
  count,
  candidateId,
  onOpen,
}: {
  template: string;
  list: EvaluateResponse["outfits"];
  count: number;
  candidateId?: string;
  onOpen?: (index: number) => void;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? list : list.slice(0, 4);
  const isDress = template.startsWith("dress") || list[0]?.items.some((i) => categoryKey(i.category) === "dress");
  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <div className="font-semibold">{templateLabel(template)}</div>
        <span className="rounded-full bg-ink text-white text-xs font-bold px-2.5 py-0.5 tabular-nums">{count}</span>
      </div>
      {list.length === 0 ? (
        <p className="text-sm text-black/45">{count} combinations (not returned by the server).</p>
      ) : (
        <div className={cn("grid gap-2.5", isDress ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2 sm:grid-cols-3")}>
          {shown.map((o, i) => (
            <OutfitCard key={i} outfit={o} candidateId={candidateId} onOpen={onOpen ? () => onOpen(i) : undefined} />
          ))}
        </div>
      )}
      {list.length > 4 && (
        <button onClick={() => setAll((x) => !x)} className="w-full mt-2 text-sm font-semibold text-accent py-2">
          {all ? "Show fewer" : `Show all ${list.length}`}
        </button>
      )}
    </div>
  );
}


/* --------------------------- Start: capture cards --------------------------- */

function CaptureCards({ onFiles }: { onFiles: (files: File[]) => void }) {
  const cam = useRef<HTMLInputElement>(null);
  const lib = useRef<HTMLInputElement>(null);
  const handle = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).filter((f) => f.type.startsWith("image/") || f.type === "");
    if (files.length) onFiles(files);
    e.target.value = "";
  };
  const card =
    "group relative flex flex-col justify-between text-left rounded-[24px] p-5 h-52 sm:h-64 overflow-hidden transition duration-300 hover:-translate-y-1 active:scale-[0.99]";
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4">
      <input ref={lib} type="file" accept="image/*" className="hidden" onChange={handle} />
      <input ref={cam} type="file" accept="image/*" capture="environment" className="hidden" onChange={handle} />
      <button type="button" onClick={() => lib.current?.click()} className={cn(card, "bg-oat hover:bg-stone")}>
        <span className="grid place-items-center size-12 rounded-2xl bg-white/80">
          <Upload className="size-5" />
        </span>
        <span>
          <span className="block font-display text-2xl sm:text-3xl leading-none">Upload</span>
          <span className="block text-[13px] text-black/50 mt-1.5">A photo from your camera roll</span>
        </span>
      </button>
      <button type="button" onClick={() => cam.current?.click()} className={cn(card, "bg-ink text-[#f1ebe0]")}>
        <span className="grid place-items-center size-12 rounded-2xl bg-white/10">
          <Camera className="size-5" />
        </span>
        <span>
          <span className="block font-display text-2xl sm:text-3xl leading-none">Take photo</span>
          <span className="block text-[13px] text-white/50 mt-1.5">Snap it right in the store</span>
        </span>
      </button>
    </div>
  );
}

/* ------------------------- "+" : quick scan & score ------------------------- */

const RING_COLOR: Record<string, string> = {
  BUY: "#5a6e50",
  CONSIDER: "#a8834d",
  SKIP: "#8f4a3a",
  UNSUPPORTED: "#6f665d",
};

function ScoreRing({ score, decision }: { score: number | null; decision: string }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, score ?? 0));
  const color = RING_COLOR[decision] ?? RING_COLOR.UNSUPPORTED;
  return (
    <div className="relative size-36 shrink-0" aria-label={score != null ? `Score ${score} out of 100` : undefined}>
      <svg viewBox="0 0 120 120" className="size-full -rotate-90">
        <circle cx="60" cy="60" r={r} fill="none" stroke="#e3e0da" strokeWidth="9" />
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - v / 100)}
          style={{ transition: "stroke-dashoffset 1s cubic-bezier(0.2,0.8,0.2,1)" }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <div className="font-display text-4xl leading-none tabular-nums">{score ?? "–"}</div>
          <div className="text-[11px] text-black/45 mt-1">out of 100</div>
        </div>
      </div>
    </div>
  );
}

type ScanPhase = "pick" | "scanning" | "scoring" | "done";

function QuickScanSheet({
  open,
  onClose,
  onFull,
}: {
  open: boolean;
  onClose: () => void;
  onFull: (det: DetectResponse, itemId: string, r: EvaluateResponse, photo: string) => void;
}) {
  const [phase, setPhase] = useState<ScanPhase>("pick");
  const [photo, setPhoto] = useState<string | null>(null);
  const [det, setDet] = useState<DetectResponse | null>(null);
  const [itemId, setItemId] = useState<string | null>(null);
  const [res, setRes] = useState<EvaluateResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const run = useRef(0);

  const reset = () => {
    run.current++;
    setPhase("pick");
    setPhoto(null);
    setDet(null);
    setItemId(null);
    setRes(null);
    setErr(null);
  };

  const close = () => {
    reset();
    onClose();
  };

  const scan = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    const id = ++run.current;
    setErr(null);
    setPhoto(URL.createObjectURL(f));
    setPhase("scanning");
    try {
      const { blob, name } = await prepareImage(f);
      const d = await api.detect(blob, "candidate", name);
      if (id !== run.current) return;
      if (!d.items.length) throw new Error("We couldn't find a clothing item. Try again with it filling more of the frame.");
      // score the biggest thing in frame
      const area = (b: number[]) => (b[2] - b[0]) * (b[3] - b[1]);
      const main = d.items.reduce((a, b) => (area(b.bbox) > area(a.bbox) ? b : a));
      setDet(d);
      setItemId(main.id);
      setPhase("scoring");
      const r = await api.evaluate(main.id, main.attributes.price ?? null);
      if (id !== run.current) return;
      setRes(r);
      setPhase("done");
    } catch (e) {
      if (id !== run.current) return;
      setErr((e as Error).message);
      setPhase("pick");
    }
  };

  const decision = String(res?.verdict?.decision ?? "").toUpperCase();
  const unsupported = decision === "UNSUPPORTED" || res?.supported === false;
  const score = res?.verdict?.score ?? res?.value?.value_score ?? null;
  const a = res?.item?.attributes ?? {};
  const cpw = res?.value?.cost_per_wear ?? null;

  return (
    <Sheet open={open} onClose={close} title={phase === "done" ? "Your score" : "Scan an item"}>
      {phase === "pick" && (
        <div>
          <p className="text-sm text-black/55 mb-4">Point at the piece you&apos;re eyeing. We&apos;ll scan it and score it against your closet.</p>
          {err && (
            <div className="mb-4">
              <ErrorBanner message={err} />
            </div>
          )}
          <FilePicker onFiles={scan} multiple={false} cameraLabel="Take photo" libraryLabel="Upload photo" />
        </div>
      )}

      {(phase === "scanning" || phase === "scoring") && photo && (
        <div>
          <div className="relative aspect-[4/3] rounded-3xl overflow-hidden bg-oat">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo} alt="" className="absolute inset-0 size-full object-cover" />
            <div className="absolute inset-0 bg-ink/15" />
            <div className="scanline" />
          </div>
          <div className="mt-4 space-y-2 text-sm">
            <ScanStep done={phase === "scoring"} active={phase === "scanning"} label="Scanning the item" />
            <ScanStep done={false} active={phase === "scoring"} label="Scoring it against your closet" />
          </div>
        </div>
      )}

      {phase === "done" && res && det && itemId && photo && (
        <div className="pop">
          <div className="flex items-center gap-5">
            <ScoreRing score={unsupported ? null : score} decision={unsupported ? "UNSUPPORTED" : decision} />
            <div className="min-w-0">
              <span
                className={cn(
                  "inline-block rounded-full px-3 py-1 text-xs font-bold tracking-wide text-white",
                  DECISION_TONE[(unsupported ? "UNSUPPORTED" : decision) as keyof typeof DECISION_TONE] ?? DECISION_TONE.UNSUPPORTED,
                )}
              >
                {unsupported ? "CAN'T SCORE" : decision}
              </span>
              <div className="font-display text-2xl leading-tight mt-2 truncate">
                {titleCase([a.primary_color, a.subcategory || a.category].filter(Boolean).join(" ")) || "This item"}
              </div>
              <div className="text-[13px] text-black/50 mt-1">
                {res.total_new_outfits ?? 0} new outfit{res.total_new_outfits === 1 ? "" : "s"}
                {cpw != null ? ` · ${money(cpw, res.value?.currency || "USD")}/wear` : ""}
              </div>
            </div>
          </div>
          {(res.verdict?.reasons?.length ?? 0) > 0 && (
            <ul className="mt-5 space-y-2">
              {res.verdict.reasons.slice(0, 2).map((x, i) => (
                <li key={i} className="flex gap-2.5 text-sm text-black/70 leading-snug">
                  <span className="size-1.5 rounded-full bg-walnut mt-[7px] shrink-0" />
                  {x}
                </li>
              ))}
            </ul>
          )}
          {unsupported && res.message && <p className="mt-4 text-sm text-black/60">{res.message}</p>}
          <div className="mt-6 grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={reset}>
              <RotateCcw className="size-4" /> Scan another
            </Button>
            <Button
              onClick={() => {
                onFull(det, itemId, res, photo);
                run.current++;
                setPhase("pick");
              }}
            >
              Full breakdown
            </Button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

function ScanStep({ done, active, label }: { done: boolean; active: boolean; label: string }) {
  return (
    <div className={cn("flex items-center gap-2.5", !done && !active && "text-black/35")}>
      <span
        className={cn(
          "grid place-items-center size-5 rounded-full",
          done ? "bg-walnut text-white" : active ? "border-2 border-walnut border-t-transparent animate-spin" : "border border-black/15",
        )}
      >
        {done && <Check className="size-3" />}
      </span>
      {label}
      {active && "…"}
    </div>
  );
}
