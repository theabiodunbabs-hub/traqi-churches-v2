/**
 * The pictures in a message email, drawn in the church's own colours: the header's geometric panel, the footer's
 * pattern, and the social and contact icons. Gmail and most email apps don't show SVG, so /api/email/art turns these
 * into PNG images; every app then shows the same thing the preview shows. Only colours go in the link, never text.
 */
import { hex, mix, palette } from "./color";

type Art = { w: number; h: number; svg: (p: ReturnType<typeof palette>) => string };
const svg = (w: number, h: number, body: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
const dots = (x0: number, y0: number, cols: number, rows: number, gap: number, r: number, fill: string) =>
  Array.from({ length: cols * rows }, (_, i) => `<circle cx="${x0 + (i % cols) * gap}" cy="${y0 + Math.floor(i / cols) * gap}" r="${r}" fill="${fill}"/>`).join("");

// Icon glyphs on a 24 by 24 grid
const GLYPH = {
  ig: (c: string) => `<rect x="3.2" y="3.2" width="17.6" height="17.6" rx="5.2" fill="none" stroke="${c}" stroke-width="2"/><circle cx="12" cy="12" r="4.1" fill="none" stroke="${c}" stroke-width="2"/><circle cx="17.3" cy="6.7" r="1.25" fill="${c}"/>`,
  fb: (c: string) => `<path d="M13.4 21v-7.6h2.6l.4-3h-3V8.5c0-.9.3-1.5 1.5-1.5h1.6V4.3c-.3 0-1.2-.1-2.3-.1-2.3 0-3.8 1.4-3.8 3.9v2.3H7.8v3h2.6V21z" fill="${c}"/>`,
  yt: (c: string) => `<rect x="2.4" y="5.6" width="19.2" height="12.8" rx="3.6" fill="${c}"/><path d="M10.2 9.2v5.6l4.8-2.8z" fill="#ffffff"/>`,
  x: (c: string) => `<path d="M17.8 3.5h2.9l-6.3 7.2 7.4 9.8h-5.8l-4.5-5.9-5.2 5.9H3.4l6.7-7.7L3 3.5h5.9l4.1 5.4zm-1 15.3h1.6L8.1 5.1H6.4z" fill="${c}"/>`,
  phone: (c: string) => `<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
  mail: (c: string) => `<rect x="2" y="4" width="20" height="16" rx="2" fill="none" stroke="${c}" stroke-width="2"/><path d="m22 7-9 5.7a2 2 0 0 1-2 0L2 7" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
  pin: (c: string) => `<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="10" r="3" fill="none" stroke="${c}" stroke-width="2"/>`,
};
const social = (g: keyof typeof GLYPH): Art => ({ w: 34, h: 34, svg: (p) => svg(34, 34, `<circle cx="17" cy="17" r="17" fill="#ffffff"/><g transform="translate(7 7) scale(.8333)">${GLYPH[g](p.deep)}</g>`) });
const contact = (g: keyof typeof GLYPH): Art => ({ w: 16, h: 16, svg: (p) => svg(16, 16, `<g transform="scale(.6667)">${GLYPH[g](p.tint2)}</g>`) });

export const ART: Record<string, Art> = {
  /** The header's right side: diagonal panels in the church's colours, with a dot grid, on white. */
  head: { w: 230, h: 116, svg: (p) => svg(230, 116, `<rect width="230" height="116" fill="#ffffff"/>
${dots(14, 18, 5, 4, 9, 1.6, p.tint2)}
<polygon points="88,0 112,0 64,116 40,116" fill="${p.tint2}"/>
<polygon points="114,0 126,0 78,116 66,116" fill="${p.accent}"/>
<polygon points="128,0 230,0 230,116 80,116" fill="${p.brand}"/>
<polygon points="178,0 206,0 158,116 130,116" fill="${mix(p.brand, "#ffffff", 0.12)}"/>
<polygon points="214,0 230,0 230,38 198,116 182,116" fill="${mix(p.brand, "#000000", 0.14)}"/>`) },
  /** The footer's side: soft rounded bands and a fine line in the secondary colour, on the footer's deep colour. */
  // Rounded bands coming in from the top-right corner; their rounded ends sit inside, and the bottom stays plain, so
  // the picture melts into the footer whatever its height.
  foot: { w: 170, h: 230, svg: (p) => svg(170, 230, `<rect width="170" height="230" fill="${p.deep}"/>
<rect x="114" y="-110" width="52" height="250" rx="26" transform="rotate(40 140 15)" fill="${mix(p.deep, p.brand, 0.6)}"/>
<rect x="149" y="-75" width="52" height="250" rx="26" transform="rotate(40 175 50)" fill="${mix(p.deep, p.brand, 0.32)}"/>
<rect x="80" y="-140" width="52" height="250" rx="26" transform="rotate(40 106 -15)" fill="none" stroke="${p.accent}" stroke-width="1.6"/>
${dots(124, 172, 4, 3, 8, 1.4, mix(p.deep, "#ffffff", 0.28))}`) },
  ig: social("ig"), fb: social("fb"), yt: social("yt"), x: social("x"),
  phone: contact("phone"), mail: contact("mail"), pin: contact("pin"),
};
export type ArtKind = keyof typeof ART;

/** The link to one picture, in this church's colours (2x size for sharp screens). */
export const artUrl = (base: string, kind: ArtKind, color?: string | null, accent?: string | null) =>
  `${base}/api/email/art/${kind}?c=${hex(color).slice(1)}${accent ? `&a=${hex(accent).slice(1)}` : ""}`;

/** The SVG for a picture, or null for a kind that doesn't exist. */
export function artSvg(kind: string, c?: string | null, a?: string | null) {
  const art = ART[kind];
  if (!art) return null;
  return { ...art, svg: art.svg(palette(c ? `#${c}` : null, a ? `#${a}` : null)) };
}
