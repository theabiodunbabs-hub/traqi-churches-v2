/**
 * The church's colours for emails: its primary colour (made dark enough for white text) and its secondary colour,
 * with the soft and deep shades the designs and the email artwork are drawn in. Shared by the email HTML and the
 * artwork images, so both always match.
 */
export const hex = (c?: string | null, fallback = "#4f46e5") => {
  const m = (c ?? "").trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return fallback;
  const h = m[1].length === 3 ? m[1].split("").map((x) => x + x).join("") : m[1];
  return `#${h.toLowerCase()}`;
};
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/** a mixed with b: t = 0 is all a, 1 is all b. */
export const mix = (a: string, b: string, t: number) => `#${rgb(a).map((x, i) => Math.round(x + (rgb(b)[i] - x) * t).toString(16).padStart(2, "0")).join("")}`;
export const lum = (h: string) => { const [r, g, b] = rgb(h).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };

export function palette(color?: string | null, accent?: string | null) {
  const base = hex(color);
  const brand = lum(base) > 0.4 ? mix(base, "#000000", 0.4) : base;
  const acc = accent ? hex(accent) : mix(base, "#f59e0b", 0.6);
  return {
    brand, base,
    ink: "#17151f", soft: "#3f3b4d", muted: "#7d798c", line: "#e9e7f0", page: "#f2f1f6",
    tint: mix(base, "#ffffff", 0.92), tint2: mix(base, "#ffffff", 0.8),
    deep: mix(brand, "#0b0a12", 0.62), deeper: mix(brand, "#0b0a12", 0.75),
    strong: lum(base) > 0.4 ? mix(base, "#000000", 0.55) : mix(base, "#000000", 0.15),
    accent: acc,
  };
}
export type Palette = ReturnType<typeof palette>;
