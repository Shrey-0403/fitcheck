"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Shirt, Sparkles, Trash2, Wand2 } from "lucide-react";
import { api } from "@/lib/api";
import { prepareImage } from "@/lib/image";
import type { Attributes, Item } from "@/lib/types";
import { CATEGORIES, categoryKey, categoryLabel } from "@/lib/constants";
import { cn, estMoney, money, titleCase } from "@/lib/format";
import { Button, EmptyState, ErrorBanner, ItemImage, Sheet, ColorDot } from "@/components/ui";
import { AttributeEditor, diffAttributes } from "@/components/AttributeEditor";
import { ItemSustainability } from "@/components/Sustainability";
import { FilePicker } from "@/components/FilePicker";
import { usePlusAction } from "@/components/PlusAction";
import { useToast } from "@/components/Toast";

/** Closet filters (accessories still exist as items and show under "All"). */
const FILTERS = [{ key: "all", label: "All" }, ...CATEGORIES.filter((c) => c.key !== "accessory")];

/** Cards per rack row: 2 on phones, 3 on tablets, 4 on desktop. */
function useColumns() {
  const [cols, setCols] = useState(2);
  useEffect(() => {
    const md = window.matchMedia("(min-width: 640px)");
    const lg = window.matchMedia("(min-width: 1024px)");
    const update = () => setCols(lg.matches ? 4 : md.matches ? 3 : 2);
    update();
    md.addEventListener("change", update);
    lg.addEventListener("change", update);
    return () => {
      md.removeEventListener("change", update);
      lg.removeEventListener("change", update);
    };
  }, []);
  return cols;
}

function chunk<T>(xs: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}

type Slot = { kind: "item"; item: Item } | { kind: "adding"; key: string; preview: string };

export default function ClosetPage() {
  const toast = useToast();
  const cols = useColumns();
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>("all");
  const [open, setOpen] = useState<Item | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [adding, setAdding] = useState<Array<{ key: string; preview: string }>>([]);

  const load = useCallback(async () => {
    setError(null);
    try {
      setItems(await api.listCloset());
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  usePlusAction(() => setAddOpen(true));

  // Clean product images render in the background after an item is added: poll while any is pending.
  const anyPending = (items ?? []).some((it) => it.render_status === "pending");
  useEffect(() => {
    if (!anyPending) return;
    const t = setInterval(async () => {
      try {
        const fresh = await api.listCloset();
        setItems(fresh);
        setOpen((o) => (o ? (fresh.find((x) => x.id === o.id) ?? o) : o));
      } catch {
        /* keep polling */
      }
    }, 3000);
    return () => clearInterval(t);
  }, [anyPending]);

  const replaceItem = useCallback((u: Item) => {
    setItems((xs) => xs?.map((x) => (x.id === u.id ? u : x)) ?? null);
    setOpen((o) => (o && o.id === u.id ? u : o));
  }, []);

  /** Upload / take photo -> detect every piece -> straight into the closet (no review step). */
  const addPhotos = async (files: File[]) => {
    setAddOpen(false);
    setFilter("all");
    const jobs = files.map((f, i) => ({ key: `${Date.now()}-${i}`, preview: URL.createObjectURL(f), file: f }));
    setAdding((a) => [...jobs.map(({ key, preview }) => ({ key, preview })), ...a]);
    for (const job of jobs) {
      try {
        const { blob, name } = await prepareImage(job.file);
        const det = await api.detect(blob, "closet", name);
        const ids = det.items.map((it) => it.id);
        if (!ids.length) {
          toast("Couldn't spot any clothes in that photo", "error");
        } else {
          const added = await api.addToCloset(ids);
          setItems((xs) => [...added, ...(xs ?? [])]);
          toast(`Added ${added.length} item${added.length === 1 ? "" : "s"} to your closet`);
        }
      } catch (e) {
        toast((e as Error).message, "error");
      } finally {
        setAdding((a) => a.filter((x) => x.key !== job.key));
        URL.revokeObjectURL(job.preview);
      }
    }
  };

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const it of items ?? []) {
      const k = categoryKey(it.category ?? it.attributes?.category);
      c[k] = (c[k] ?? 0) + 1;
    }
    return c;
  }, [items]);

  const shown = useMemo(
    () =>
      (items ?? []).filter((it) => filter === "all" || categoryKey(it.category ?? it.attributes?.category) === filter),
    [items, filter],
  );

  const slots: Slot[] = [
    ...adding.map((a) => ({ kind: "adding" as const, ...a })),
    ...shown.map((item) => ({ kind: "item" as const, item })),
  ];

  return (
    <div>
      <div className="flex items-end justify-between gap-4 pt-2 sm:pt-6">
        <div>
          <h1 className="font-display text-[44px] sm:text-[64px] leading-[0.95]">My Closet</h1>
          <p className="text-sm text-black/50 mt-2">
            {items ? `${items.length} item${items.length === 1 ? "" : "s"}` : "Loading…"}
            {adding.length > 0 && ` · adding ${adding.length} photo${adding.length === 1 ? "" : "s"}…`}
          </p>
        </div>
      </div>

      <div className="-mx-4 px-4 sm:mx-0 sm:px-0 mt-6 flex gap-2 overflow-x-auto no-scrollbar pb-1" role="tablist" aria-label="Filter by category">
        {FILTERS.map((f) => {
          const active = filter === f.key;
          const n = f.key === "all" ? (items?.length ?? 0) : (counts[f.key] ?? 0);
          return (
            <button
              key={f.key}
              role="tab"
              aria-selected={active}
              onClick={() => setFilter(f.key)}
              className={cn(
                "shrink-0 h-10 px-4 rounded-lg text-sm font-medium transition whitespace-nowrap",
                active ? "bg-ink text-white" : "bg-oat text-black/70 hover:bg-stone",
              )}
            >
              {f.label}
              {items && <span className={cn("ml-1.5 tabular-nums text-xs", active ? "text-white/55" : "text-black/35")}>{n}</span>}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="mt-4">
          <ErrorBanner message={error} onRetry={load} />
        </div>
      )}

      <div className="mt-10">
        {items === null && !error ? (
          <Rack cols={cols} slots={Array.from({ length: cols * 2 }, (_, i) => ({ kind: "adding" as const, key: `sk${i}`, preview: "" }))} skeleton />
        ) : items && items.length === 0 && adding.length === 0 ? (
          <EmptyState
            icon={<Shirt className="size-7" />}
            title="Your closet is empty"
            body="Lay a few clothes on your bed or floor and snap a photo. We'll cut out and tag each piece."
            action={
              <Button onClick={() => setAddOpen(true)}>
                <Plus className="size-4" /> Add clothes
              </Button>
            }
          />
        ) : slots.length === 0 ? (
          <p className="text-center text-sm text-black/50 py-12">No {categoryLabel(filter, false).toLowerCase()} yet.</p>
        ) : (
          <Rack cols={cols} slots={slots} onOpen={setOpen} />
        )}
      </div>

      <Sheet open={addOpen} onClose={() => setAddOpen(false)} title="Add to your closet">
        <p className="text-sm text-black/55 mb-4">
          Snap one piece or a few laid flat. Every item we find goes straight onto your rack.
        </p>
        <FilePicker onFiles={addPhotos} cameraLabel="Take photo" libraryLabel="Upload photos" />
      </Sheet>

      <ItemSheet
        item={open}
        onClose={() => setOpen(null)}
        onSaved={(u) => {
          setItems((xs) => xs?.map((x) => (x.id === u.id ? u : x)) ?? null);
          setOpen(null);
        }}
        onDeleted={(id) => {
          setItems((xs) => xs?.filter((x) => x.id !== id) ?? null);
          setOpen(null);
        }}
        onChanged={replaceItem}
      />
    </div>
  );
}

/** Rows of cards hanging on a clothes rail; the rail runs behind the cards and ends in wall brackets. */
function Rack({
  cols,
  slots,
  onOpen,
  skeleton,
}: {
  cols: number;
  slots: Slot[];
  onOpen?: (it: Item) => void;
  skeleton?: boolean;
}) {
  return (
    <div className="space-y-12 sm:space-y-16">
      {chunk(slots, cols).map((row, r) => (
        <div key={r} className="grid gap-x-4 sm:gap-x-6" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {row.map((slot, i) => (
            <div key={slot.kind === "item" ? slot.item.id : slot.key} className="relative">
              <RailSegment first={i === 0} last={i === row.length - 1} />
              {slot.kind === "item" ? (
                <HangingCard item={slot.item} onClick={() => onOpen?.(slot.item)} />
              ) : (
                <AddingCard preview={slot.preview} skeleton={skeleton} />
              )}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function RailSegment({ first, last }: { first: boolean; last: boolean }) {
  return (
    <div
      aria-hidden
      className={cn(
        "absolute top-[18%] h-2.5 bg-gradient-to-b from-[#a4825c] via-walnut to-walnut-dark shadow-[0_3px_6px_-2px_rgba(60,40,20,0.45)]",
        first ? "left-[-12px] sm:left-[-28px] rounded-l-full" : "left-[-8px] sm:left-[-12px]",
        last ? "right-[-12px] sm:right-[-28px] rounded-r-full" : "right-[-8px] sm:right-[-12px]",
      )}
    >
      {first && <span className="absolute -left-1 top-1/2 -translate-y-1/2 h-7 w-2 rounded-sm bg-walnut-dark" />}
      {last && <span className="absolute -right-1 top-1/2 -translate-y-1/2 h-7 w-2 rounded-sm bg-walnut-dark" />}
    </div>
  );
}

function HangingCard({ item, onClick }: { item: Item; onClick: () => void }) {
  const a = item.attributes ?? {};
  const cost = a.price
    ? money(a.price, a.currency ?? "USD")
    : a.estimated_price_usd != null
      ? estMoney(Number(a.estimated_price_usd))
      : null;
  return (
    <button onClick={onClick} className="group relative z-10 block w-full text-left">
      <div className="relative aspect-[4/5] rounded-[20px] bg-oat overflow-hidden shadow-[0_18px_30px_-22px_rgba(60,40,20,0.55)] transition duration-300 group-hover:-translate-y-1 group-hover:shadow-[0_26px_40px_-24px_rgba(60,40,20,0.6)]">
        {/* multiply knocks the white photo background into the oat card */}
        <div className="absolute inset-0 mix-blend-multiply">
          <ItemImage src={item.clean_image_url || item.image_url || item.cutout_url} alt={a.description ?? ""} className="size-full" />
        </div>
        {item.render_status === "pending" && (
          <span className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-full bg-white/85 px-2 py-0.5 text-[10px] font-semibold text-black/60">
            <Sparkles className="size-3 animate-pulse" /> Polishing…
          </span>
        )}
      </div>
      <div className="pt-3 px-0.5">
        <div className="flex items-center gap-2 text-[15px] font-medium leading-tight">
          <ColorDot color={a.primary_color} />
          <span className="truncate">{titleCase(a.subcategory || categoryLabel(item.category))}</span>
        </div>
        <div className="text-[13px] text-black/50 mt-1 truncate">
          {categoryLabel(item.category ?? a.category)}
          {a.primary_color ? ` · ${titleCase(a.primary_color)}` : ""}
          {cost ? ` · ${cost}` : ""}
        </div>
      </div>
    </button>
  );
}

function AddingCard({ preview, skeleton }: { preview: string; skeleton?: boolean }) {
  return (
    <div className="relative z-10">
      <div className={cn("relative aspect-[4/5] rounded-[20px] overflow-hidden", skeleton ? "skeleton" : "bg-oat")}>
        {preview && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="" className="absolute inset-0 size-full object-cover opacity-70" />
        )}
        {!skeleton && <div className="scanline" />}
      </div>
      <div className="pt-3 px-0.5">
        <div className={cn("h-4 w-2/3 rounded", skeleton ? "skeleton" : "bg-oat")} />
        {!skeleton && <div className="text-[13px] text-black/45 mt-1.5">Finding each piece…</div>}
      </div>
    </div>
  );
}

function ItemSheet({
  item,
  onClose,
  onSaved,
  onDeleted,
  onChanged,
}: {
  item: Item | null;
  onClose: () => void;
  onSaved: (i: Item) => void;
  onDeleted: (id: string) => void;
  onChanged: (i: Item) => void;
}) {
  const toast = useToast();
  const [draft, setDraft] = useState<Attributes>({});
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);
  const [rendering, setRendering] = useState(false);

  // reset only when a different item opens (background polling refreshes the same item's image fields)
  useEffect(() => {
    if (item) {
      setDraft({ ...item.attributes, category: item.attributes?.category ?? item.category });
      setConfirm(false);
      setShowOriginal(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id]);

  if (!item) return null;
  const changes = diffAttributes({ ...item.attributes, category: item.attributes?.category ?? item.category }, draft);
  const dirty = Object.keys(changes).length > 0;

  const save = async () => {
    setSaving(true);
    try {
      const updated = await api.updateItem(item.id, changes);
      onSaved(updated?.id ? updated : { ...item, attributes: { ...item.attributes, ...changes } });
      toast("Saved");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setSaving(false);
    }
  };

  const del = async () => {
    if (!confirm) {
      setConfirm(true);
      return;
    }
    setDeleting(true);
    try {
      await api.deleteItem(item.id);
      onDeleted(item.id);
      toast("Removed from closet");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setDeleting(false);
    }
  };

  const rerender = async () => {
    setRendering(true);
    try {
      onChanged(await api.renderItem(item.id));
      setShowOriginal(false);
      toast("Re-rendering the product image…");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setRendering(false);
    }
  };

  const pending = item.render_status === "pending";
  const originalSrc = item.crop_url || item.original_image_url || item.cutout_url;
  const mainSrc = showOriginal ? originalSrc : item.clean_image_url || item.image_url || item.cutout_url;
  const methodLabel =
    item.clean_method === "gemini"
      ? "AI product render · verified"
      : item.clean_method === "template"
        ? "Brand-style render · your colours & logos"
        : item.clean_method === "cleanup"
          ? "Auto-cleaned photo"
          : item.render_status === "failed"
            ? "Couldn't polish this photo"
            : null;

  return (
    <Sheet
      open={!!item}
      onClose={onClose}
      title={titleCase(item.attributes?.subcategory || categoryLabel(item.category))}
      footer={
        <div className="flex gap-2">
          <Button variant="danger" onClick={del} loading={deleting} className="shrink-0">
            <Trash2 className="size-4" />
            {confirm ? "Tap to confirm" : "Delete"}
          </Button>
          <Button onClick={save} loading={saving} disabled={!dirty} className="flex-1">
            {dirty ? "Save changes" : "No changes"}
          </Button>
        </div>
      }
    >
      <div className="relative rounded-3xl border border-black/5 overflow-hidden mb-2">
        <ItemImage src={mainSrc} className="aspect-[4/3]" pad={showOriginal || !item.clean_image_url} />
        {pending && (
          <span className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-full bg-white/90 border border-black/5 px-2.5 py-1 text-xs font-semibold text-black/60">
            <Sparkles className="size-3.5 animate-pulse" /> Polishing product image…
          </span>
        )}
      </div>
      <div className="flex items-center gap-2 mb-4 text-xs">
        <div className="inline-flex rounded-full bg-black/5 p-0.5" role="group" aria-label="Image view">
          <button
            onClick={() => setShowOriginal(false)}
            className={`h-7 px-3 rounded-full font-semibold ${!showOriginal ? "bg-white shadow-sm" : "text-black/50"}`}
          >
            Clean
          </button>
          <button
            onClick={() => setShowOriginal(true)}
            className={`h-7 px-3 rounded-full font-semibold ${showOriginal ? "bg-white shadow-sm" : "text-black/50"}`}
          >
            View original
          </button>
        </div>
        <span className="flex-1 truncate text-black/45">{pending ? "Rendering…" : methodLabel}</span>
        <button
          onClick={rerender}
          disabled={rendering || pending}
          className="inline-flex items-center gap-1 h-7 px-3 rounded-full border border-black/10 bg-white font-semibold disabled:opacity-40"
        >
          <Wand2 className={`size-3.5 ${rendering || pending ? "animate-pulse" : ""}`} /> Re-render
        </button>
      </div>
      {item.attributes?.description && (
        <p className="text-sm text-black/60 mb-4">{String(item.attributes.description)}</p>
      )}
      <ItemSustainability key={item.id} itemId={item.id} />
      {item.attributes?.price == null && item.attributes?.estimated_price_usd != null && (
        <p className="text-xs text-black/50 mb-3" data-testid="closet-est-price">
          Price <b>{estMoney(Number(item.attributes.estimated_price_usd))}</b>, estimated from brand and type. Enter the
          real price below for more accurate verdicts.
        </p>
      )}
      <AttributeEditor value={draft} onChange={setDraft} />
    </Sheet>
  );
}
