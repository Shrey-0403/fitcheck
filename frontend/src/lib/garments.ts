import { categoryKey, colorToCss } from "./constants";

/** Flat garment silhouettes as SVG data URLs (mock images, decoration). */
const SHAPES: Record<string, string> = {
  top: "M60 40 L85 30 Q100 46 115 30 L140 40 L172 72 L152 92 L140 82 L140 172 L60 172 L60 82 L48 92 L28 72 Z",
  bottom: "M64 28 L136 28 L148 176 L110 176 L100 82 L90 176 L52 176 Z",
  outerwear:
    "M60 34 L86 26 L100 70 L114 26 L140 34 L170 60 L176 160 L154 160 L148 86 L146 176 L54 176 L52 86 L46 160 L24 160 L30 60 Z",
  dress: "M80 24 L120 24 L117 62 L152 178 L48 178 L83 62 Z",
  shoes: "M24 128 L26 92 L66 98 Q96 114 150 118 Q178 122 178 142 L178 152 L24 152 Z",
  accessory: "M50 80 L150 80 L160 170 L40 170 Z M75 80 Q75 40 100 40 Q125 40 125 80",
};

export function garmentSvg(category: string, color = "gray", pattern = "solid"): string {
  const k = categoryKey(category);
  const shape = SHAPES[k] ?? SHAPES.top;
  let fill = colorToCss(color) ?? "#8a8a8a";
  if (fill.startsWith("conic")) fill = "#c86";
  const stroke = "#00000022";
  const stripes =
    pattern === "striped"
      ? `<defs><pattern id="p" width="12" height="12" patternUnits="userSpaceOnUse"><rect width="12" height="12" fill="${fill}"/><rect width="12" height="4" fill="#ffffff88"/></pattern></defs>`
      : pattern === "plaid" || pattern === "checked"
        ? `<defs><pattern id="p" width="20" height="20" patternUnits="userSpaceOnUse"><rect width="20" height="20" fill="${fill}"/><rect width="20" height="5" fill="#00000030"/><rect width="5" height="20" fill="#00000030"/></pattern></defs>`
        : "";
  const f = stripes ? "url(#p)" : fill;
  const extra =
    k === "accessory"
      ? `<path d="M75 80 Q75 40 100 40 Q125 40 125 80" fill="none" stroke="${fill}" stroke-width="8"/>`
      : k === "outerwear"
        ? `<line x1="100" y1="70" x2="100" y2="176" stroke="#00000033" stroke-width="2"/>`
        : "";
  const d = k === "accessory" ? "M50 80 L150 80 L160 170 L40 170 Z" : shape;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">${stripes}<path d="${d}" fill="${f}" stroke="${stroke}" stroke-width="2" stroke-linejoin="round"/>${extra}</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
