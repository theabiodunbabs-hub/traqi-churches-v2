/* Celebration cards. 540 × 675 (4:5, Instagram portrait), exported at 2× (1080 × 1350).
   Nine templates reproduced from flyers the church chose (docs/card-inspiration): six for birthdays and three
   for wedding anniversaries. Each keeps its flyer's layout, type, texture and ornaments, and:
   - stands the celebrant in front of the lettering, cut out from their photo on the phone (lib/cutout), or
     frames the photo where the flyer does; the photo can be zoomed and moved (CardData.fit);
   - without a photo, sets the person's full name as lettering: never initials or an empty box;
   - takes its colours from the palette (the church's colour or the admin's colour style);
   - carries the church's logo (or its name when there's no logo) and "Powered by Traqi". */
"use client";

import "@fontsource/great-vibes/400.css";
import "@fontsource/allura/400.css";
import "@fontsource/luckiest-guy/400.css";
import "@fontsource/mr-dafoe/400.css";
import "@fontsource/cinzel-decorative/900.css";
import "@fontsource/playfair-display/400.css";
import "@fontsource/playfair-display/700.css";
import "@fontsource/playfair-display/900.css";
import "@fontsource-variable/bodoni-moda/index.css";
import type { CSSProperties, ReactNode } from "react";
import type { CardDesign, CardOccasion, PhotoFit } from "@/lib/types";
import type { Palette } from "@/lib/cards";
import { cutOut, useCutout } from "@/lib/cutout";

export const CARD_W = 540, CARD_H = 675;
const sans = "'Figtree Variable', system-ui, sans-serif";
const chunky = "'Luckiest Guy', 'Lilita One', sans-serif";
const vibes = "'Great Vibes', cursive";
const brush = "'Mr Dafoe', 'Great Vibes', cursive";
const allura = "'Allura', cursive";
const play = "'Playfair Display', Georgia, serif";
const bodoni = "'Bodoni Moda Variable', 'Playfair Display', serif";
const deco = "'Cinzel Decorative', 'Playfair Display', serif";
const cond = "'Archivo Variable', system-ui, sans-serif";

export type { PhotoFit };
export type CardData = {
  design: CardDesign; occasion: CardOccasion; palette: Palette;
  heading: [string, string]; names: string; message: string; signOff: string;
  church: { name: string; logo?: string };
  photo?: string;
  /** The photo with its background removed (worked out on the phone). */
  cutout?: string;
  /** Keep the photo's own background. */
  plain?: boolean;
  fit?: PhotoFit;
  /** The day being celebrated (YYYY-MM-DD). */
  date: string;
  /** Age, or years married or saved. */
  n?: number | null; showN: boolean;
  scripture?: { text: string; ref: string } | null;
  /** e.g. "Golden" for 50 years married */
  badge?: string;
};
/** Templates that stand the person in front of the design when their photo can be cut out. */
export const CUTOUT_DESIGNS = new Set<CardDesign>(["namecard", "spotlight", "bigtype", "script", "numeral", "seal"]);

// ------------------------------------------------------------------ Shared pieces
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const dayOf = (d: CardData) => Number(d.date.slice(8, 10));
const monthOf = (d: CardData) => MONTHS[Number(d.date.slice(5, 7)) - 1] ?? "";
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd", "th", "th", "th", "th", "th", "th"][n % 10]}`;
const nLine = (d: CardData) => !d.showN || !d.n ? "" : d.occasion === "anniversary" ? `${d.n} years together` : d.occasion === "salvation" ? `${d.n} years in Christ` : d.occasion === "baptism" ? `${d.n} years since baptism` : `${ordinal(d.n)} birthday`;
const word = (d: CardData) => d.heading[1];
const isWedding = (d: CardData) => d.occasion === "anniversary";
const isBirthday = (d: CardData) => d.occasion.endsWith("birthday");
const annWord = (d: CardData) => (d.badge && d.badge !== "Tin" ? `${d.badge} Anniversary` : "Anniversary");

/** Font size so a line fills `width` at most, for a face whose average glyph is `k` em wide. */
const size = (text: string, width: number, k: number, max: number, min = 16) => Math.max(min, Math.min(max, width / (Math.max(text.length, 1) * k)));
/** A full name broken for lettering: "Chinedu" / "Bamidele"; "Femi & Titi" / "Oyelaran". */
export function nameLines(name: string): string[] {
  const n = name.trim().replace(/\s+/g, " ");
  if (n.includes(" & ")) {
    const [a, b] = n.split(" & ");
    if (a.includes(" ")) return [`${a} &`, b];
    const bw = b.split(" ");
    return bw.length > 1 ? [`${a} & ${bw[0]}`, bw.slice(1).join(" ")] : [n];
  }
  const w = n.split(" ");
  return w.length === 1 ? w : [w[0], w.slice(1).join(" ")];
}
const fade = (to: string): CSSProperties => ({ WebkitMaskImage: to, maskImage: to, WebkitMaskSize: "100% 100%", maskSize: "100% 100%" });

/** Film grain, made once on the phone. */
let grainUrl = "";
function grain() {
  if (grainUrl || typeof document === "undefined") return grainUrl;
  const c = document.createElement("canvas"); c.width = c.height = 140;
  const x = c.getContext("2d")!; const im = x.createImageData(140, 140);
  let s = 7;
  for (let i = 0; i < im.data.length; i += 4) { s = (s * 9301 + 49297) % 233280; const v = (s / 233280) * 255; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 40; }
  x.putImageData(im, 0, 0);
  return (grainUrl = c.toDataURL());
}
const Grain = ({ opacity = 1 }: { opacity?: number }) => <div style={{ position: "absolute", inset: 0, backgroundImage: `url(${grain()})`, opacity, mixBlendMode: "overlay" }} />;

/** A photo (or cut-out) in a box, with the person's zoom and nudge applied. */
function Pic({ src, d, box, pos = "50% 22%", clip = true, style }: { src: string; d: CardData; box: CSSProperties; pos?: string; clip?: boolean; style?: CSSProperties }) {
  const f = d.fit ?? { z: 1, x: 0, y: 0 };
  return (
    <div style={{ position: "absolute", overflow: clip ? "hidden" : "visible", ...box }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" crossOrigin="anonymous" draggable={false} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", objectPosition: pos, transform: `translate(${f.x}%, ${f.y}%) scale(${f.z})`, transformOrigin: "50% 35%", ...style }} />
    </div>
  );
}
const Frame = ({ children, style }: { children: ReactNode; style: CSSProperties }) => <div style={{ width: CARD_W, height: CARD_H, position: "relative", overflow: "hidden", boxSizing: "border-box", fontFamily: sans, ...style }}>{children}</div>;
const Abs = ({ style, children }: { style: CSSProperties; children?: ReactNode }) => <div style={{ position: "absolute", ...style }}>{children}</div>;
const Txt = ({ style, children }: { style: CSSProperties; children: ReactNode }) => <p style={{ position: "absolute", margin: 0, ...style }}>{children}</p>;

/** The church: its logo and name, or its name alone when there's no logo. */
function Brand({ d, color, logo = 30, text = 12, style, side }: { d: CardData; color: string; logo?: number; text?: number; style?: CSSProperties; side?: boolean }) {
  return (
    <div style={{ position: "absolute", display: "flex", flexDirection: side ? "row" : "column", alignItems: "center", justifyContent: "center", gap: side ? 8 : 5, left: 0, right: 0, ...style }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {d.church.logo && <img src={d.church.logo} alt="" crossOrigin="anonymous" style={{ width: logo, height: logo, borderRadius: 999, objectFit: "cover", background: "#fff", boxShadow: "0 1px 4px rgba(0,0,0,.25)" }} />}
      <span style={{ fontFamily: sans, fontSize: d.church.logo ? text : text + 1, fontWeight: 700, letterSpacing: d.church.logo ? 0.6 : 2.6, textTransform: "uppercase", color, lineHeight: 1.15, maxWidth: side ? 190 : 320, textAlign: side && d.church.logo ? "left" : "center" }}>{d.church.name}</span>
    </div>
  );
}
function Powered({ color, bottom = 9 }: { color: string; bottom?: number }) {
  return <p style={{ position: "absolute", bottom, left: 0, right: 0, margin: 0, textAlign: "center", fontFamily: sans, fontSize: 9, letterSpacing: 1.4, color, opacity: 0.8 }}>Powered by <b style={{ fontWeight: 800 }}>Traqi</b></p>;
}
/** The full name as lettering, for cards without a photo. */
function NameArt({ d, font, k, width, max, color, style, lh = 1 }: { d: CardData; font: string; k: number; width: number; max: number; color: string; style?: CSSProperties; lh?: number }) {
  const lines = nameLines(d.names);
  const s = Math.min(...lines.map((l) => size(l, width, k, max)));
  return <div style={{ fontFamily: font, fontSize: s, lineHeight: lh, color, textAlign: "center", ...style }}>{lines.map((l) => <div key={l} style={{ whiteSpace: "nowrap" }}>{l}</div>)}</div>;
}

// Gold ornaments
const GOLD = (
  <defs>
    <linearGradient id="tq-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff3b8" /><stop offset="0.35" stopColor="#f2c94c" /><stop offset="0.7" stopColor="#c8901e" /><stop offset="1" stopColor="#7a5410" /></linearGradient>
    <linearGradient id="tq-gold2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff7cf" /><stop offset="0.5" stopColor="#e9b93a" /><stop offset="1" stopColor="#8f6212" /></linearGradient>
    <radialGradient id="tq-star" cx="0.4" cy="0.35" r="0.75"><stop offset="0" stopColor="#fff6c9" /><stop offset="0.45" stopColor="#f0c040" /><stop offset="1" stopColor="#9c6a12" /></radialGradient>
  </defs>
);
const CURL = "M4 60 C 20 20, 48 18, 52 44 C 56 70, 30 76, 34 52 C 38 26, 70 20, 82 46 C 92 70, 70 80, 72 58 C 74 34, 108 30, 118 56 C 124 72, 136 74, 146 66";
/** A curled gold ribbon. */
function Curl({ x, y, s = 1, rot = 0, blur = 0 }: { x: number; y: number; s?: number; rot?: number; blur?: number }) {
  return (
    <svg width={150 * s} height={110 * s} viewBox="0 0 150 110" style={{ position: "absolute", left: x, top: y, transform: `rotate(${rot}deg)`, overflow: "visible", filter: `${blur ? `blur(${blur}px) ` : ""}drop-shadow(0 4px 4px rgba(0,0,0,.35))` }} aria-hidden>
      {GOLD}
      <path d={CURL} stroke="url(#tq-gold)" strokeWidth={10} fill="none" strokeLinecap="round" />
      <path d={CURL} stroke="#fff8d6" strokeWidth={2} fill="none" strokeLinecap="round" opacity={0.75} transform="translate(-1.5 -2.5)" />
    </svg>
  );
}
/** A loose gold ribbon twist (the small floating pieces). */
function Twist({ x, y, s = 1, rot = 0, blur = 0 }: { x: number; y: number; s?: number; rot?: number; blur?: number }) {
  return (
    <svg width={60 * s} height={40 * s} viewBox="0 0 60 40" style={{ position: "absolute", left: x, top: y, transform: `rotate(${rot}deg)`, filter: `${blur ? `blur(${blur}px) ` : ""}drop-shadow(0 3px 3px rgba(0,0,0,.3))` }} aria-hidden>
      {GOLD}<path d="M4 30 C 14 4, 28 4, 30 20 C 32 36, 46 36, 56 8" stroke="url(#tq-gold2)" strokeWidth={8} fill="none" strokeLinecap="round" />
    </svg>
  );
}
function Star({ x, y, r, rot = 0, blur = 0 }: { x: number; y: number; r: number; rot?: number; blur?: number }) {
  const pts = Array.from({ length: 10 }, (_, i) => { const a = (Math.PI / 5) * i - Math.PI / 2; const rr = i % 2 ? r * 0.5 : r; return `${r + rr * Math.cos(a)},${r + rr * Math.sin(a)}`; }).join(" ");
  return (
    <svg width={r * 2} height={r * 2} style={{ position: "absolute", left: x, top: y, transform: `rotate(${rot}deg)`, filter: `${blur ? `blur(${blur}px) ` : ""}drop-shadow(0 6px 8px rgba(0,0,0,.4))` }} aria-hidden>
      {GOLD}<polygon points={pts} fill="url(#tq-star)" stroke="#8a5c0c" strokeWidth={1.2} strokeLinejoin="round" />
    </svg>
  );
}
const Sparkle = ({ x, y, r, color }: { x: number; y: number; r: number; color: string }) => (
  <svg width={r * 2} height={r * 2} style={{ position: "absolute", left: x, top: y }} aria-hidden><path d={`M${r} 0 Q${r * 1.12} ${r * 0.88} ${r * 2} ${r} Q${r * 1.12} ${r * 1.12} ${r} ${r * 2} Q${r * 0.88} ${r * 1.12} 0 ${r} Q${r * 0.88} ${r * 0.88} ${r} 0Z`} fill={color} stroke="#8a5c0c" strokeWidth={0.6} /></svg>
);

// ------------------------------------------------------------------ 1. Big name (the magenta flyer)
function Namecard({ d }: { d: CardData }) {
  const p = d.palette;
  const words = `${d.message} ${d.message}`.split(" ");
  const lines = Array.from({ length: 24 }, (_, i) => words.slice(i % 6, (i % 6) + 7).join(" "));
  const fig = d.cutout ?? d.photo;
  const pill = isBirthday(d) ? `${d.heading[0]} ${word(d)}` : d.heading.join(" ");
  return (
    <Frame style={{ background: `radial-gradient(ellipse 80% 60% at 50% 28%, ${p.main} 0%, ${p.main} 45%, ${p.deep} 125%)` }}>
      <svg width={CARD_W} height={CARD_H} style={{ position: "absolute", inset: 0, opacity: 0.3 }} aria-hidden>
        <path d="M40 540 C 20 320, 110 40, 190 110 C 250 160, 150 430, 245 405 C 330 380, 330 70, 425 100 C 505 125, 420 420, 530 480" stroke={p.deep} strokeWidth={70} fill="none" strokeLinecap="round" />
      </svg>
      <Abs style={{ left: 66, top: 36, width: 410, transform: "rotate(-6deg)", fontSize: 12.5, lineHeight: 1.32, color: p.tint, opacity: 0.3 }}>
        {lines.map((l, i) => <div key={i} style={{ marginLeft: i % 3 ? 0 : 22, whiteSpace: "nowrap" }}>{l}</div>)}
      </Abs>
      {fig && (d.cutout
        ? <Pic src={d.cutout} d={d} box={{ left: 40, top: 46, width: 460, height: 629 }} pos="50% 0%" clip={false} />
        : <Pic src={d.photo!} d={d} box={{ left: 40, top: 40, width: 460, height: 560 }} style={fade("radial-gradient(ellipse 55% 70% at 50% 40%, #000 60%, transparent 100%)")} />)}
      <Abs style={{ inset: 0, background: `linear-gradient(180deg, transparent 52%, ${p.deeper}cc 80%, ${p.deeper} 100%)` }} />
      <Brand d={d} color="#fff" logo={24} text={10} side style={{ top: 16 }} />
      {isBirthday(d) && <Abs style={{ left: 72, top: fig ? 372 : 100, width: 54, height: 54, borderRadius: 99, background: "rgba(255,255,255,.22)", border: "1.5px solid rgba(255,255,255,.45)", display: "grid", placeItems: "center", color: "#fff", fontWeight: 900, fontSize: 22 }}>+1</Abs>}
      <Abs style={{ right: 76, top: fig ? 372 : 96, width: 46, padding: "7px 0 6px 9px", border: "2.5px solid #fff", borderBottom: "none", fontWeight: 800, fontSize: 15, lineHeight: 1.18, color: "#fff" }}>
        {[String(dayOf(d)).padStart(2, "0"), d.date.slice(5, 7), d.date.slice(2, 4)].map((x, i) => <div key={i}>{x}<span style={{ fontSize: 12 }}>•</span></div>)}
      </Abs>
      {fig ? (
        <Abs style={{ left: 20, right: 20, top: 480, display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center" }}>
          <span style={{ padding: "4px 22px", borderRadius: 7, background: "rgba(255,255,255,.22)", fontWeight: 800, fontSize: 20, color: "#fff" }}>{pill}</span>
          <p style={{ margin: "6px 0 0", fontFamily: chunky, fontSize: size(d.names, 480, 0.74, 60, 26), lineHeight: 1.08, color: "#fff", textShadow: `0 3px 0 ${p.deeper}, 0 6px 14px rgba(0,0,0,.4)`, textTransform: "uppercase" }}>{d.names}</p>
          <p style={{ margin: "4px 0 0", maxWidth: 330, fontSize: 11.5, lineHeight: 1.35, color: "#fff" }}>{d.message}</p>
        </Abs>
      ) : (
        <Abs style={{ left: 20, right: 20, top: 170, bottom: 90, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center" }}>
          <span style={{ padding: "6px 26px", borderRadius: 8, background: "rgba(255,255,255,.22)", fontWeight: 800, fontSize: 26, color: "#fff" }}>{pill}</span>
          <NameArt d={d} font={chunky} k={0.74} width={450} max={104} color="#fff" style={{ marginTop: 16, textTransform: "uppercase", textShadow: `0 5px 0 ${p.deeper}, 0 10px 24px rgba(0,0,0,.35)` }} lh={1.04} />
          <p style={{ margin: "14px 0 0", maxWidth: 360, fontSize: 14, lineHeight: 1.4, color: "#fff" }}>{d.message}</p>
        </Abs>
      )}
      <p style={{ position: "absolute", bottom: 26, left: 0, right: 0, margin: 0, textAlign: "center", fontSize: 9.5, fontWeight: 600, letterSpacing: 4.5, color: "#fff" }}>WITH LOVE: {d.church.name.toUpperCase()}</p>
      <Curl x={-40} y={fig ? 404 : 420} s={0.8} rot={-62} />
      <Curl x={424} y={fig ? 520 : 470} s={0.85} rot={-120} />
      <Star x={-34} y={548} r={64} rot={-14} blur={1.5} />
      <Star x={428} y={588} r={58} rot={18} blur={1.5} />
      <Powered color="#fff" bottom={8} />
    </Frame>
  );
}

// ------------------------------------------------------------------ 2. Spotlight (the black flyer)
function Spotlight({ d }: { d: CardData }) {
  const p = d.palette;
  const w = word(d);
  const disc: CSSProperties = { left: 82, top: 74, width: 376, height: 376, borderRadius: 999 };
  return (
    <Frame style={{ background: `radial-gradient(circle at 50% 39%, #2a2a2a 0%, ${p.deeper} 38%, #000 70%)` }}>
      <Abs style={{ ...disc, background: "#fff", boxShadow: `0 0 30px 8px rgba(255,255,255,.7), 0 0 90px 36px rgba(255,255,255,.22), 0 0 180px 70px ${p.main}33` }} />
      {d.cutout
        ? <Pic src={d.cutout} d={d} box={{ left: 70, top: 86, width: 420, height: 589 }} pos="50% 0%" clip={false} />
        : d.photo
          ? <Pic src={d.photo} d={d} box={{ ...disc, left: 88, top: 80, width: 364, height: 364 }} />
          : <Abs style={{ ...disc, display: "grid", placeItems: "center" }}><NameArt d={d} font={vibes} k={0.42} width={290} max={86} color="#141414" lh={1.08} /></Abs>}
      {d.cutout && <Abs style={{ left: 0, right: 0, bottom: 0, height: 250, background: "linear-gradient(180deg, transparent, rgba(0,0,0,.78) 70%)" }} />}
      <Brand d={d} color="#fff" logo={22} text={9.5} side style={{ top: 12 }} />
      <Txt style={{ top: 44, left: 0, right: 0, textAlign: "center", fontSize: 11.5, fontWeight: 600, letterSpacing: 5.5, color: "#fff" }}>{`${d.heading[0]} ${w}!!!`.toUpperCase()}</Txt>
      <Abs style={{ right: 20, top: 478, width: 330, textAlign: "right" }}>
        <p style={{ margin: "0 64px -20px 0", fontWeight: 700, fontSize: 15, letterSpacing: 6, color: "#fff" }}>{d.heading[0].toUpperCase()}</p>
        <p style={{ margin: 0, fontFamily: vibes, fontSize: size(w, 320, 0.4, 104, 50), lineHeight: 1.12, backgroundImage: "linear-gradient(180deg, #ffffff 15%, #c9c9c9 55%, #ffffff 100%)", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent", filter: "drop-shadow(0 2px 3px rgba(0,0,0,.7))", paddingRight: 10 }}>{w}</p>
        <svg width={320} height={70} viewBox="0 0 320 70" style={{ position: "absolute", right: -6, top: -6 }} aria-hidden>
          <path d="M210 40 C 250 0, 320 8, 300 30 C 284 46, 240 30, 262 18" stroke="#eaeaea" strokeWidth={2.2} fill="none" strokeLinecap="round" />
          <circle cx={222} cy={30} r={4} fill="#fff" />
        </svg>
        <svg width={330} height={28} viewBox="0 0 330 28" style={{ display: "block", marginLeft: "auto", marginTop: -16 }} aria-hidden><path d="M4 22 C 90 4, 200 30, 326 8" stroke="#e1e1e1" strokeWidth={2} fill="none" strokeLinecap="round" /></svg>
        <p style={{ margin: "4px 40px 0 0", fontWeight: 600, fontSize: 11, letterSpacing: 1, textTransform: "uppercase", color: "#efefef" }}>{d.photo ? d.names : nLine(d) || d.church.name}</p>
      </Abs>
      <Abs style={{ left: 36, top: 540, width: 140 }}>
        <p style={{ margin: 0, fontSize: 13, letterSpacing: 1, color: "#f4f4f4" }}>★★★★★</p>
        <p style={{ margin: "3px 0 0", fontSize: 11, lineHeight: 1.3, color: "#fff" }}>{d.message}</p>
      </Abs>
      <Powered color="#fff" />
    </Frame>
  );
}

// ------------------------------------------------------------------ 3. Giant Happy (the grey-blue flyer)
function Bigtype({ d }: { d: CardData }) {
  const p = d.palette;
  const big = d.heading[0].split(" ")[0].toUpperCase();
  const band = (d.heading[0].split(" ").slice(1).join(" ") + " " + word(d)).trim().toUpperCase();
  const fig = d.cutout ?? d.photo;
  return (
    <Frame style={{ background: `linear-gradient(180deg, ${p.mist} 0%, ${p.mist} 58%, ${p.mistDeep} 100%)` }}>
      <Grain opacity={0.9} />
      <Txt style={{ top: 40, left: -100, right: -100, textAlign: "center", fontFamily: cond, fontStretch: "62%", fontWeight: 700, fontSize: 345, lineHeight: 0.8, letterSpacing: -6, color: "transparent", WebkitTextStroke: "4px #fff", transform: `scaleX(${Math.min(1, 5 / Math.max(big.length, 1)) * 0.8})`, transformOrigin: "50% 0" }}>{big}</Txt>
      {fig && <Pic src={fig} d={{ ...d, fit: undefined }} box={{ left: 330, top: 90, width: 330, height: 480 }} pos="50% 0%" clip={false} style={{ opacity: 0.22, filter: "blur(1px)" }} />}
      <Abs style={{ top: 112, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
        <span style={{ padding: "3px 16px", background: `${p.mist}cc`, border: "1.5px solid #fff", fontSize: size(band, 360, 0.95, 24, 13), fontWeight: 500, letterSpacing: 9, color: "#fff" }}>{band}</span>
      </Abs>
      <Brand d={d} color="#fff" logo={22} text={8} style={{ top: 8 }} />
      {d.cutout
        ? <Pic src={d.cutout} d={d} box={{ left: 70, top: 150, width: 400, height: 525 }} pos="50% 0%" clip={false} />
        : d.photo && <Pic src={d.photo} d={d} box={{ left: 100, top: 180, width: 340, height: 495 }} style={fade("linear-gradient(90deg, transparent 0%, #000 16%, #000 84%, transparent 100%)")} />}
      <Abs style={{ left: 0, right: 0, bottom: 0, height: 210, background: `linear-gradient(180deg, transparent, ${p.mistDeep}f0 70%)` }} />
      <Abs style={{ left: 400, top: fig ? 276 : 200, width: 70, height: 70, borderRadius: 99, background: "rgba(255,255,255,.28)", display: "grid", placeItems: "center", textAlign: "center", color: "#fff", fontWeight: 500, fontSize: 14, lineHeight: 1.2 }}>
        <span>{ordinal(dayOf(d)).toUpperCase()}<br />{monthOf(d).slice(0, 3).toUpperCase()}.</span>
      </Abs>
      {fig ? (
        <>
          <Txt style={{ top: 540, left: 20, right: 20, textAlign: "center", fontFamily: allura, fontSize: size(d.names, 470, 0.36, 58, 30), lineHeight: 1.1, color: "#fff", textShadow: "0 2px 8px rgba(0,0,0,.35)" }}>{d.names}</Txt>
          <Txt style={{ top: 600, left: 100, right: 100, textAlign: "center", fontSize: 11.5, lineHeight: 1.35, color: "#fff" }}>{d.message}</Txt>
        </>
      ) : (
        <Abs style={{ left: 30, right: 30, top: 270, bottom: 50, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center" }}>
          <NameArt d={d} font={allura} k={0.38} width={440} max={110} color="#fff" style={{ textShadow: "0 3px 12px rgba(0,0,0,.35)" }} lh={1.02} />
          <p style={{ margin: "14px 0 0", maxWidth: 360, fontSize: 13.5, lineHeight: 1.4, color: "#fff" }}>{d.message}</p>
        </Abs>
      )}
      <Curl x={-50} y={40} s={0.9} rot={80} />
      <Curl x={-40} y={398} s={0.75} rot={-8} />
      <Curl x={400} y={575} s={0.9} rot={-150} />
      <Powered color="#fff" bottom={6} />
    </Frame>
  );
}

// ------------------------------------------------------------------ 4. Postage stamp (the blue and lime flyer)
function Stamp({ d }: { d: CardData }) {
  const p = d.palette;
  const W = 280, H = 318, X = 130, Y = 192, r = 7, step = 19;
  const edge: ReactNode[] = [];
  for (let x = X + step / 2; x < X + W; x += step) edge.push(<circle key={`t${x}`} cx={x} cy={Y} r={r} />, <circle key={`b${x}`} cx={x} cy={Y + H} r={r} />);
  for (let y = Y + step / 2; y < Y + H; y += step) edge.push(<circle key={`l${y}`} cx={X} cy={y} r={r} />, <circle key={`r${y}`} cx={X + W} cy={y} r={r} />);
  const tab = `color-mix(in srgb, ${p.main} 55%, #6fd0ff)`;
  return (
    <Frame style={{ background: p.main }}>
      <svg width={CARD_W} height={CARD_H} style={{ position: "absolute", inset: 0 }} aria-hidden>
        {Array.from({ length: 8 }, (_, i) => (
          <path key={i} d={`M-60 ${i * 95 - 40} C 40 ${i * 95 - 120}, 120 ${i * 95 + 50}, 230 ${i * 95 - 10} S 420 ${i * 95 - 90}, 600 ${i * 95 + 10}`} stroke={i % 2 ? p.deep : `color-mix(in srgb, ${p.main} 80%, #fff)`} strokeOpacity={i % 2 ? 0.45 : 0.25} strokeWidth={42} fill="none" strokeLinecap="round" />
        ))}
      </svg>
      <svg width={CARD_W} height={CARD_H} style={{ position: "absolute", inset: 0 }} aria-hidden>
        <path d="M-40 110 C 10 70, 40 70, 70 120 C 40 130, 30 170, 50 210 C 10 190, -20 200, -40 220Z" fill={p.pop} />
        <g transform="translate(528 196)">{[0, 90, 180, 270].map((a) => <ellipse key={a} cx={0} cy={-26} rx={19} ry={28} fill={p.pop} transform={`rotate(${a + 20})`} />)}</g>
        <path d="M-30 520 L 40 568 L -30 616Z" fill={p.pop} />
        <path d="M560 560 C 500 556, 486 620, 520 650 C 540 668, 560 660, 560 640Z" fill={p.pop} />
      </svg>
      <Brand d={d} color="#fff" logo={30} text={11} side style={{ top: 22 }} />
      <Abs style={{ top: 66, left: 0, right: 0, textAlign: "center", fontWeight: 800, fontSize: d.heading[0].length > 6 ? 38 : 46, lineHeight: 0.98, color: "#fff", letterSpacing: -0.5 }}>
        <div>{d.heading[0]}</div><div>{word(d)}</div>
      </Abs>
      <Sparkle x={172} y={74} r={9} color={p.gold} /><Sparkle x={358} y={122} r={8} color={p.gold} />
      <svg width={CARD_W} height={CARD_H} style={{ position: "absolute", inset: 0, filter: "drop-shadow(0 8px 12px rgba(0,0,0,.3))" }} aria-hidden>
        <rect x={X} y={Y} width={W} height={H} fill="#fff" />
        <g fill={p.main}>{edge}</g>
      </svg>
      <Abs style={{ left: X + 15, top: Y + 15, width: W - 30, height: H - 30, overflow: "hidden", background: `repeating-conic-gradient(from 0deg at 50% 62%, color-mix(in srgb, ${p.main} 30%, #8fd3ff) 0deg 6deg, color-mix(in srgb, ${p.main} 20%, #b9e5ff) 6deg 12deg)` }}>
        {d.photo
          ? <Pic src={d.photo} d={d} box={{ inset: 0 }} />
          : <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", padding: 10 }}><NameArt d={d} font={vibes} k={0.42} width={220} max={70} color={p.deep} lh={1.08} /></div>}
      </Abs>
      {[{ t: monthOf(d).slice(0, 3).toUpperCase(), x: 84, y: 296 }, { t: String(dayOf(d)), x: 378, y: 430 }].map((x) => (
        <Abs key={x.t} style={{ left: x.x, top: x.y, padding: "7px 16px", minWidth: 58, textAlign: "center", borderRadius: 8, background: tab, color: "#fff", boxShadow: `0 5px 0 ${p.deep}`, fontFamily: cond, fontStretch: "70%", fontWeight: 700, fontSize: 30, lineHeight: 1 }}>{x.t}</Abs>
      ))}
      <Abs style={{ left: 20, right: 20, top: 530, textAlign: "center" }}>
        <p style={{ margin: 0, fontWeight: 900, fontSize: size(d.names, 470, 0.68, 27, 16), letterSpacing: 0.3, textTransform: "uppercase", color: "#fff" }}>{d.names}</p>
        <p style={{ margin: "3px auto 0", maxWidth: 420, fontSize: nLine(d) ? 16 : 13, lineHeight: 1.3, color: "#fff", opacity: 0.95 }}>{nLine(d) ? `Celebrating a ${nLine(d)}` : d.message}</p>
        {nLine(d) && <p style={{ margin: "8px auto 0", maxWidth: 400, fontSize: 11.5, lineHeight: 1.35, color: "#fff", opacity: 0.85 }}>{d.message}</p>}
      </Abs>
      <Powered color="#fff" />
    </Frame>
  );
}

// ------------------------------------------------------------------ 5. Gold frame (the red satin flyer)
function Bow({ x, y, flip }: { x: number; y: number; flip?: boolean }) {
  return (
    <svg width={120} height={130} viewBox="0 0 120 130" style={{ position: "absolute", left: x, top: y, transform: flip ? "scaleX(-1)" : undefined, filter: "drop-shadow(0 4px 4px rgba(0,0,0,.35))" }} aria-hidden>
      {GOLD}
      <path d="M86 52 C 50 10, 6 18, 14 50 C 20 76, 60 66, 86 52z" fill="url(#tq-gold)" />
      <path d="M86 52 C 60 78, 40 92, 8 100" stroke="url(#tq-gold)" strokeWidth={9} fill="none" strokeLinecap="round" />
      <path d="M86 52 C 76 86, 70 106, 76 124" stroke="url(#tq-gold)" strokeWidth={8} fill="none" strokeLinecap="round" />
      <path d="M30 40 C 44 44, 60 46, 80 50" stroke="#fff6cc" strokeWidth={1.4} fill="none" opacity={0.7} />
      <ellipse cx={88} cy={52} rx={9} ry={11} fill="url(#tq-gold2)" />
    </svg>
  );
}
function Goldframe({ d }: { d: CardData }) {
  const p = d.palette;
  const w = word(d);
  const FX = 146, FY = 108, FW = 248, FH = 254;
  return (
    <Frame style={{ background: p.main }}>
      <svg width={CARD_W} height={CARD_H} style={{ position: "absolute", inset: 0 }} aria-hidden>
        <defs><filter id="tq-satin"><feGaussianBlur stdDeviation="22" /></filter></defs>
        <g filter="url(#tq-satin)">
          <path d="M-40 120 C 120 60, 200 220, 360 140 S 520 40, 600 120" stroke="rgba(255,255,255,.22)" strokeWidth={70} fill="none" />
          <path d="M-40 300 C 140 220, 240 400, 420 300 S 560 240, 600 280" stroke="rgba(0,0,0,.28)" strokeWidth={90} fill="none" />
          <path d="M-40 470 C 120 420, 260 560, 380 470 S 540 420, 600 480" stroke="rgba(255,255,255,.18)" strokeWidth={60} fill="none" />
          <path d="M-40 640 C 160 560, 300 700, 600 600" stroke="rgba(0,0,0,.3)" strokeWidth={110} fill="none" />
          <ellipse cx={270} cy={250} rx={200} ry={120} fill="rgba(255,255,255,.12)" />
        </g>
      </svg>
      <Brand d={d} color="#fff" logo={30} text={11.5} side style={{ top: 28 }} />
      <Abs style={{ left: FX, top: FY, width: FW, height: FH, padding: 13, boxSizing: "border-box", background: "linear-gradient(135deg, #fff1b0, #e2b13c 28%, #a8761a 50%, #f5d47a 72%, #9c6b12)", boxShadow: "0 14px 30px rgba(0,0,0,.45), inset 0 0 0 2px rgba(255,255,255,.4), inset 0 0 0 5px #b8862a" }}>
        <div style={{ position: "relative", width: "100%", height: "100%", boxShadow: "inset 0 0 0 3px #8c5f10, inset 0 2px 10px rgba(0,0,0,.45)", background: "#fff", overflow: "hidden" }}>
          {d.photo
            ? <Pic src={d.photo} d={d} box={{ inset: 0 }} />
            : <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", padding: 6, background: "linear-gradient(180deg, #fffdf8, #f3ead6)" }}><NameArt d={d} font={vibes} k={0.42} width={200} max={64} color={p.deep} lh={1.08} /></div>}
        </div>
      </Abs>
      <Bow x={FX - 84} y={FY + 82} /><Bow x={FX + FW - 36} y={FY + 82} flip />
      <Abs style={{ left: 80, top: FY + FH - 58, minWidth: 190, maxWidth: 260, padding: "9px 16px", background: "#f5c518", boxShadow: "0 6px 14px rgba(0,0,0,.3)", color: "#111", fontFamily: "Arial, Helvetica, sans-serif", fontSize: 16, lineHeight: 1.15, textAlign: "center" }}>
        {d.photo ? nameLines(d.names).map((l, i) => <div key={l} style={{ fontWeight: i ? 400 : 700 }}>{l.toUpperCase()}</div>) : <div><b>{nLine(d) ? nLine(d).toUpperCase() : `${dayOf(d)} ${monthOf(d).toUpperCase()}`}</b></div>}
      </Abs>
      <Abs style={{ left: 280, top: 354, width: 15, height: 15, borderRadius: 99, background: "#fff" }} />
      <svg width={60} height={50} style={{ position: "absolute", left: 300, top: 304 }} aria-hidden>{[0, 1, 2].map((i) => <line key={i} x1={6 + i * 12} y1={44} x2={30 + i * 12} y2={8} stroke="#ffd34d" strokeWidth={2.2} />)}</svg>
      <Txt style={{ left: 286, top: 384, fontSize: 17, fontWeight: 700, letterSpacing: 4, color: "#fff" }}>• {d.heading[0].toUpperCase()} •</Txt>
      <Txt style={{ left: 0, right: 0, top: 392, textAlign: "center", fontFamily: brush, fontSize: size(w, 440, 0.36, 120, 56), lineHeight: 1.1, color: "#fff", textShadow: "0 4px 10px rgba(0,0,0,.3)" }}>{w}</Txt>
      <svg width={80} height={80} style={{ position: "absolute", left: 140, top: 478 }} aria-hidden>{[0, 1, 2].map((i) => <line key={i} x1={6 + i * 12} y1={70} x2={40 + i * 12} y2={14} stroke="#fff" strokeWidth={2} />)}</svg>
      <Abs style={{ left: 236, top: 510, width: 18, height: 18, borderRadius: 99, background: "#f5c518" }} />
      <Abs style={{ left: 214, top: 530, width: 9, height: 9, borderRadius: 99, background: "#f5c518" }} />
      <Txt style={{ top: 556, left: 80, right: 80, textAlign: "center", fontSize: 12, lineHeight: 1.35, color: "#fff", opacity: 0.92 }}>{d.message}</Txt>
      <Twist x={420} y={70} s={1.3} rot={20} /><Twist x={70} y={120} s={1} rot={-30} blur={1} /><Twist x={40} y={480} s={1.2} rot={-10} blur={1.2} /><Twist x={440} y={500} s={1} rot={60} />
      <Powered color="#fff" bottom={12} />
    </Frame>
  );
}

// ------------------------------------------------------------------ 6. Script over faint wishes (the plum flyer)
function Script({ d }: { d: CardData }) {
  const p = d.palette;
  const w = word(d);
  const blush = `color-mix(in srgb, ${p.tint} 45%, #ffe1e8)`;
  const prayer = [d.message, d.scripture?.text, d.message, d.scripture?.text].filter(Boolean).join(" ");
  const fig = d.cutout ?? d.photo;
  return (
    <Frame style={{ background: `radial-gradient(ellipse 60% 40% at 62% 0%, ${p.main} 0%, transparent 100%), radial-gradient(ellipse 50% 40% at 0% 100%, ${p.main}66 0%, transparent 100%), linear-gradient(180deg, ${p.deep} 0%, ${p.deeper} 100%)` }}>
      <Abs style={{ inset: 0, backgroundImage: "radial-gradient(rgba(0,0,0,.35) 1.4px, transparent 1.6px)", backgroundSize: "6px 6px" }} />
      <Grain opacity={0.5} />
      <Brand d={d} color="#fff" logo={22} text={9.5} side style={{ top: 14 }} />
      <Txt style={{ left: 152, top: 120, fontSize: 18, fontWeight: 500, letterSpacing: 5, color: "#fff" }}>{d.heading[0].toUpperCase()}</Txt>
      <Txt style={{ left: 30, right: 30, top: 126, textAlign: "center", fontFamily: brush, fontSize: size(w, 440, 0.34, 150, 66), lineHeight: 1.05, color: blush, textShadow: "0 4px 10px rgba(0,0,0,.35)" }}>{w}</Txt>
      <svg width={CARD_W} height={300} style={{ position: "absolute", left: 0, top: 80 }} aria-hidden>
        <path d="M330 60 C 380 52, 420 46, 460 42" stroke={blush} strokeWidth={7} fill="none" strokeLinecap="round" />
        <path d="M340 76 C 380 70, 410 66, 440 64" stroke={blush} strokeWidth={4} fill="none" strokeLinecap="round" />
        <path d="M20 190 C 60 150, 120 150, 90 200 C 70 230, 30 220, 60 200 C 160 150, 300 190, 460 150" stroke={blush} strokeWidth={3} fill="none" strokeLinecap="round" />
        <path d="M90 250 C 140 230, 170 220, 220 196" stroke={blush} strokeWidth={3} fill="none" strokeLinecap="round" />
      </svg>
      <Abs style={{ left: 280, top: 92, width: 30, height: 30, borderRadius: 99, background: "linear-gradient(135deg, #ffa06b, #e0457b)" }} />
      <Abs style={{ left: 280, top: 140, width: 10, height: 10, borderRadius: 99, background: "#e05a8a" }} />
      <Abs style={{ left: 164, top: 266, width: 26, height: 26, borderRadius: 99, background: "linear-gradient(135deg, #f7c46a, #d08a2a)" }} />
      <Abs style={{ left: 138, top: 296, width: 11, height: 11, borderRadius: 99, background: "#d4567f" }} />
      <Txt style={{ left: 92, right: 90, top: fig ? 330 : 388, textAlign: "justify", fontSize: 10.5, lineHeight: 1.45, color: "#fff", opacity: 0.14 }}>{prayer}</Txt>
      <Txt style={{ left: -16, top: fig ? 382 : 450, fontFamily: brush, fontSize: 130, lineHeight: 1, color: p.tint, opacity: 0.16, whiteSpace: "nowrap" }}>{nameLines(d.names)[0]}</Txt>
      {fig ? (
        <>
          {d.cutout
            ? <Pic src={d.cutout} d={d} box={{ left: 60, top: 392, width: 420, height: 283 }} pos="50% 0%" clip={false} />
            : <Pic src={d.photo!} d={d} box={{ left: 70, top: 380, width: 400, height: 295 }} style={fade("linear-gradient(180deg, transparent 0%, #000 30%)")} />}
          <Abs style={{ left: 0, right: 0, bottom: 0, height: 130, background: `linear-gradient(180deg, transparent, ${p.deeper} 75%)` }} />
          <Txt style={{ left: 20, right: 20, top: 588, textAlign: "center", fontWeight: 800, fontSize: size(d.names, 460, 0.62, 22, 14), letterSpacing: 3, textTransform: "uppercase", color: "#fff" }}>{d.names}</Txt>
          <Txt style={{ left: 70, right: 70, top: 616, textAlign: "center", fontSize: 11, lineHeight: 1.35, color: "#fff", opacity: 0.85 }}>{d.message}</Txt>
        </>
      ) : (
        <Abs style={{ left: 30, right: 30, top: 340, bottom: 50, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center" }}>
          <NameArt d={d} font={brush} k={0.38} width={440} max={100} color="#fff" style={{ textShadow: "0 3px 10px rgba(0,0,0,.4)" }} lh={1.08} />
          <p style={{ margin: "12px 0 0", maxWidth: 360, fontSize: 13, lineHeight: 1.4, color: "#fff", opacity: 0.9 }}>{d.message}</p>
        </Abs>
      )}
      <Powered color="#fff" />
    </Frame>
  );
}

// ------------------------------------------------------------------ 7. Photo panes (the red and navy anniversary flyer)
function Panes({ d }: { d: CardData }) {
  const p = d.palette;
  const years = d.n && d.showN ? `${d.n}YRS` : "";
  const X = 92, Y = 196, W = 356, H = 400, line = 0.64;
  const silk = `silk-${p.main.slice(1)}`;
  return (
    <Frame style={{ background: "#ffffff" }}>
      <Brand d={d} color={p.deep} logo={22} text={9} side style={{ top: 10 }} />
      <Abs style={{ left: 0, right: 0, top: 32, textAlign: "center" }}>
        <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 10 }}>
          <span style={{ fontFamily: play, fontWeight: 400, fontSize: 25, letterSpacing: 1, color: p.main }}>{d.heading[0].toUpperCase()}</span>
          {years && <span style={{ padding: "1px 7px 2px", background: p.main, color: "#fff", fontFamily: play, fontWeight: 900, fontSize: 14, clipPath: "polygon(6% 0, 100% 6%, 94% 100%, 0 92%)", transform: "rotate(-5deg)", marginTop: -8 }}>{years}</span>}
        </div>
        <p style={{ margin: "-4px 0 0", fontFamily: play, fontWeight: 900, fontSize: isWedding(d) ? 62 : size(word(d), 470, 0.72, 62, 36), lineHeight: 0.95, color: p.deep, letterSpacing: -0.5 }}>{isWedding(d) ? "WEDDING" : word(d).toUpperCase()}</p>
        {isWedding(d) && <p style={{ margin: "-2px 0 0", fontFamily: play, fontWeight: 700, fontSize: 30, lineHeight: 1.05, color: p.main }}>{annWord(d).toUpperCase()}</p>}
        <p style={{ margin: "4px 0 0", fontFamily: play, fontWeight: 700, fontSize: 11.5, letterSpacing: 0.4, textTransform: "uppercase", color: "#111" }}>{d.names}</p>
      </Abs>
      <svg width={CARD_W} height={CARD_H} style={{ position: "absolute", inset: 0 }} aria-hidden>
        <defs>
          <linearGradient id={silk} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={p.tint} /><stop offset="0.5" stopColor={p.main} /><stop offset="1" stopColor={p.deep} /></linearGradient>
          <filter id="tq-soft"><feGaussianBlur stdDeviation="9" /></filter>
        </defs>
        <g filter="url(#tq-soft)" opacity={0.9}>
          <path d="M-40 420 C 60 440, 70 560, 140 600 C 220 650, 330 640, 420 600 C 480 570, 500 450, 600 420 L 600 700 L -40 700Z" fill={`url(#${silk})`} />
          <path d="M-40 520 C 80 520, 140 640, 280 640 C 400 640, 460 540, 600 520" stroke="rgba(255,255,255,.5)" strokeWidth={18} fill="none" />
        </g>
      </svg>
      <Abs style={{ left: X, top: Y, width: W, height: H, overflow: "hidden", background: `linear-gradient(160deg, ${p.main}, ${p.deep})` }}>
        {d.photo
          ? <Pic src={d.photo} d={d} box={{ inset: 0 }} />
          : <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", padding: 16 }}><NameArt d={d} font={vibes} k={0.42} width={300} max={82} color="#fff" lh={1.08} style={{ textShadow: "0 3px 8px rgba(0,0,0,.25)" }} /></div>}
        <div style={{ position: "absolute", left: W * 0.5, top: H * line, bottom: 0, width: 1.4, background: "rgba(255,255,255,.95)" }} />
        <div style={{ position: "absolute", left: 0, right: 0, top: H * line, height: 1.4, background: "rgba(255,255,255,.95)" }} />
      </Abs>
      {[X - 26, X + W - 26].map((x) => <Abs key={x} style={{ left: x, top: Y + H * line - 26, width: 52, height: 52, borderRadius: 99, background: "radial-gradient(circle, rgba(255,214,90,.95), rgba(255,170,30,.4) 45%, transparent 70%)" }} />)}
      <svg width={CARD_W} height={CARD_H} style={{ position: "absolute", inset: 0 }} aria-hidden>
        <g filter="url(#tq-soft)">
          <path d="M-40 560 C 60 540, 120 600, 200 640 L 200 700 L -40 700Z" fill={p.main} opacity={0.85} />
          <path d="M600 540 C 500 540, 430 600, 360 650 L 360 700 L 600 700Z" fill={p.deep} opacity={0.85} />
        </g>
      </svg>
      <Abs style={{ left: X - 44, top: Y - 44, width: 88, height: 88, borderRadius: 99, background: "#fff" }} />
      <Abs style={{ left: X + W - 52, top: Y - 34, width: 92, height: 92, borderRadius: 99, background: "#fff", display: "grid", placeItems: "center", textAlign: "center", fontWeight: 800, fontSize: 17, lineHeight: 1.05 }}>
        <span><span style={{ color: p.main }}>{ordinal(dayOf(d))}</span><br /><span style={{ color: p.deep }}>{monthOf(d)}</span></span>
      </Abs>
      <Txt style={{ top: 604, left: 60, right: 60, textAlign: "center", fontSize: 13, fontWeight: 500, lineHeight: 1.3, color: "#fff", textShadow: "0 1px 3px rgba(0,0,0,.35)" }}>{d.message}</Txt>
      <Powered color="#fff" bottom={6} />
    </Frame>
  );
}

// ------------------------------------------------------------------ 8. Big number (the deep red anniversary flyer)
function Numeral({ d }: { d: CardData }) {
  const p = d.palette;
  const num = d.n && d.showN ? ordinal(d.n).toUpperCase() : "";
  const mid = isWedding(d) ? "WEDDING" : d.occasion === "salvation" ? "SPIRITUAL" : "";
  const scr = isWedding(d) ? annWord(d) : word(d);
  const fig = d.cutout ?? d.photo;
  const red = p.main;
  const parts = d.names.split(" & ");
  return (
    <Frame style={{ background: `linear-gradient(180deg, color-mix(in srgb, ${p.tint} 35%, #eef4fb) 0%, #ffffff 55%)` }}>
      {([[-40, 210, 160, "#ffd9a8"], [420, 300, 120, "#ffe3c4"], [470, 560, 160, p.tint], [-50, 600, 120, p.tint], [60, 20, 140, "#d7ebff"]] as const).map(([x, y, r, c], i) => (
        <Abs key={i} style={{ left: x, top: y, width: r, height: r, borderRadius: 999, background: c, filter: "blur(26px)", opacity: 0.85 }} />
      ))}
      <Abs style={{ left: 80, top: 80, width: 120, height: 150, backgroundImage: "radial-gradient(rgba(0,0,0,.18) 1px, transparent 1.3px)", backgroundSize: "4px 4px", opacity: 0.7 }} />
      <Abs style={{ left: 310, top: 70, width: 130, height: 120, backgroundImage: "radial-gradient(rgba(0,0,0,.18) 1px, transparent 1.3px)", backgroundSize: "4px 4px", opacity: 0.7 }} />
      {fig && (d.cutout
        ? <Pic src={d.cutout} d={d} box={{ left: 0, top: 18, width: CARD_W, height: 420 }} pos="50% 0%" clip={false} style={fade("linear-gradient(180deg, #000 70%, transparent 100%)")} />
        : <Pic src={d.photo!} d={d} box={{ left: 0, top: 0, width: CARD_W, height: 440 }} style={fade("linear-gradient(180deg, #000 55%, transparent 97%)")} />)}
      {fig && <Abs style={{ left: 0, right: 0, top: 300, height: 160, background: "linear-gradient(180deg, transparent, rgba(255,255,255,.92) 75%, #fff)" }} />}
      <Brand d={d} color={fig ? "#fff" : p.deep} logo={24} text={9.5} side style={{ top: 12, filter: fig ? "drop-shadow(0 1px 3px rgba(0,0,0,.5))" : undefined }} />
      {!fig && <NameArt d={d} font={allura} k={0.38} width={430} max={80} color={p.deep} style={{ position: "absolute", top: 58, left: 50, right: 50 }} lh={1.02} />}
      <Abs style={{ left: 30, right: 30, top: fig ? 352 : 232, display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center" }}>
        <p style={{ margin: 0, fontFamily: bodoni, fontWeight: 400, fontSize: 25, letterSpacing: 1.5, color: red }}>{d.heading[0].toUpperCase()}</p>
        {num && <p style={{ margin: "-4px 0 0", fontFamily: bodoni, fontWeight: 700, fontSize: 78, lineHeight: 0.92, color: red, letterSpacing: -1 }}>{num}</p>}
        {mid && <p style={{ margin: 0, fontFamily: bodoni, fontWeight: 700, fontSize: 50, lineHeight: 0.95, color: red }}>{mid}</p>}
        <p style={{ margin: num || mid ? "-18px 0 0 70px" : "0", fontFamily: allura, fontSize: size(scr, 400, 0.36, num || mid ? 64 : 96, 40), lineHeight: 1.1, color: `color-mix(in srgb, ${red} 75%, #000)` }}>{scr}</p>
        <div style={{ marginTop: 2, padding: "5px 36px", borderTop: "1px solid #444", borderBottom: "1px solid #444", display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
          {fig
            ? parts.map((n, i) => (
                <span key={n} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: size(n, 300, 0.62, 18, 12), fontWeight: 500, letterSpacing: 0.3, textTransform: "uppercase", color: "#222", whiteSpace: "nowrap" }}>
                  {i > 0 && <span style={{ width: 20, height: 20, borderRadius: 99, background: red, color: "#fff", display: "grid", placeItems: "center", fontSize: 12 }}>&amp;</span>}{n}
                </span>
              ))
            : <span style={{ fontSize: 13, fontWeight: 500, letterSpacing: 2, textTransform: "uppercase", color: "#222" }}>{nLine(d) || d.church.name}</span>}
        </div>
        <p style={{ margin: "8px 0 0", maxWidth: 360, fontSize: 9.5, lineHeight: 1.5, letterSpacing: 0.5, textTransform: "uppercase", color: "#333" }}>{d.message}</p>
      </Abs>
      <Abs style={{ left: 22, top: fig ? 470 : 380, padding: "7px 10px", border: "1px solid #555", fontSize: 12.5, lineHeight: 1.3, color: "#333", letterSpacing: 0.5 }}>{monthOf(d).toUpperCase()}<br />{ordinal(dayOf(d)).toUpperCase()}</Abs>
      <Powered color="#555" bottom={6} />
    </Frame>
  );
}

// ------------------------------------------------------------------ 9. Wax seal (the green anniversary flyer)
function Palm({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  const fronds: [number, string][] = [[-60, "#2f5b2e"], [-30, "#3b6d37"], [0, "#2a5229"], [30, "#3f7439"], [55, "#335f31"]];
  return (
    <svg width={150 * s} height={190 * s} viewBox="0 0 150 190" style={{ position: "absolute", left: x, top: y, opacity: 0.9 }} aria-hidden>
      {fronds.map(([a, c], i) => (
        <g key={i} transform={`translate(75 190) rotate(${a})`}>
          <path d="M0 0 C 6 -60, 4 -120, 0 -170" stroke={c} strokeWidth={2} fill="none" />
          {Array.from({ length: 12 }, (_, k) => <path key={k} d={`M0 ${-20 - k * 12} q 26 4 ${30 - k} 18`} stroke={c} strokeWidth={4} fill="none" strokeLinecap="round" />)}
          {Array.from({ length: 12 }, (_, k) => <path key={`b${k}`} d={`M0 ${-20 - k * 12} q -26 4 ${-30 + k} 18`} stroke={c} strokeWidth={4} fill="none" strokeLinecap="round" />)}
        </g>
      ))}
    </svg>
  );
}
function Seal({ d }: { d: CardData }) {
  const p = d.palette;
  const bumps = 24, R = 52, c = 58;
  const path = Array.from({ length: bumps * 2 }, (_, i) => { const a = (Math.PI / bumps) * i; const r = i % 2 ? R : R + 5; return `${i ? "L" : "M"}${(c + r * Math.cos(a)).toFixed(1)} ${(c + r * Math.sin(a)).toFixed(1)}`; }).join(" ") + "Z";
  const id = `seal-${p.main.slice(1)}`;
  const big = isWedding(d) ? annWord(d) : word(d);
  const top = isWedding(d) ? "HAPPY WEDDING" : d.heading[0].toUpperCase();
  const ink = p.deep;
  const surname = d.names.split(" ").slice(-1)[0];
  return (
    <Frame style={{ background: "linear-gradient(180deg, #e8dcc6 0%, #ddcdb0 55%, #cdb994 100%)" }}>
      <Abs style={{ left: -120, top: 40, width: 280, height: 280, borderRadius: 999, background: "radial-gradient(circle, rgba(255,255,255,.4), rgba(255,255,255,.05) 70%)", border: "1px solid rgba(255,255,255,.4)" }} />
      <Abs style={{ left: 96, top: 236, width: 348, height: 480, borderRadius: "174px 174px 0 0", background: "linear-gradient(180deg, #f6eee0, #e6d6ba)", boxShadow: "inset 0 0 50px rgba(120,90,50,.18), 0 0 0 10px rgba(255,255,255,.18)" }} />
      <Abs style={{ inset: 0, background: "linear-gradient(118deg, transparent 52%, rgba(255,250,235,.45) 58%, transparent 66%)" }} />
      <Palm x={-34} y={378} s={0.95} />
      <svg width={80} height={170} style={{ position: "absolute", left: 470, top: 505 }} aria-hidden>
        <defs><linearGradient id="tq-brass" x1="0" x2="1"><stop offset="0" stopColor="#8a6a2a" /><stop offset="0.5" stopColor="#e7c46e" /><stop offset="1" stopColor="#8a6a2a" /></linearGradient></defs>
        <ellipse cx={40} cy={20} rx={38} ry={30} fill="#fff6dc" opacity={0.85} />
        <path d="M30 60 C 18 90, 18 120, 30 150 L 50 150 C 62 120, 62 90, 50 60Z" fill="url(#tq-brass)" />
      </svg>
      {d.cutout
        ? <Pic src={d.cutout} d={d} box={{ left: 70, top: 232, width: 440, height: 443 }} pos="50% 0%" clip={false} />
        : d.photo
          ? <Pic src={d.photo} d={d} box={{ left: 96, top: 236, width: 348, height: 439, borderRadius: "174px 174px 0 0" }} />
          : <Abs style={{ left: 110, right: 110, top: 280, height: 230, display: "grid", placeItems: "center" }}><NameArt d={d} font={vibes} k={0.42} width={300} max={70} color={ink} lh={1.1} /></Abs>}
      {d.photo && <Abs style={{ left: 0, right: 0, bottom: 0, height: 180, background: "linear-gradient(180deg, transparent, rgba(0,0,0,.45))" }} />}
      <Brand d={d} color={ink} logo={32} text={11} style={{ top: 12 }} />
      <Abs style={{ left: 20, right: 20, top: d.church.logo ? 74 : 54, textAlign: "center" }}>
        <p style={{ margin: 0, fontSize: 19, fontWeight: 500, letterSpacing: 3.5, color: ink }}>{top}</p>
        <p style={{ margin: 0, fontFamily: deco, fontWeight: 900, fontSize: size(big, 470, 0.74, 48, 28), lineHeight: 1.05, color: ink }}>{big.toUpperCase()}</p>
        {d.photo && <p style={{ margin: "4px 0 0", fontSize: size(d.names, 440, 0.5, 18, 13), color: "#4a4a46" }}>{d.names.slice(0, d.names.length - surname.length)}<b style={{ fontWeight: 800 }}>{surname}</b></p>}
      </Abs>
      <svg width={116} height={116} style={{ position: "absolute", left: 30, top: 486, filter: "drop-shadow(0 6px 8px rgba(0,0,0,.35))" }} aria-hidden>
        <defs><radialGradient id={id} cx="0.38" cy="0.32" r="0.8"><stop offset="0" stopColor="#ff9a8a" /><stop offset="0.3" stopColor="#d0262e" /><stop offset="1" stopColor="#6d0d12" /></radialGradient></defs>
        <path d={path} fill={`url(#${id})`} />
        <circle cx={c} cy={c} r={42} fill="none" stroke="rgba(255,255,255,.35)" strokeWidth={1.2} />
      </svg>
      <Abs style={{ left: 30, top: 486, width: 116, height: 116, display: "grid", placeItems: "center", textAlign: "center", color: "#fff3e0", lineHeight: 1.02 }}>
        <div>
          <div style={{ fontFamily: vibes, fontSize: 15 }}>{d.heading[0]}</div>
          <div style={{ fontFamily: play, fontSize: 14, fontWeight: 700 }}>{isWedding(d) ? "Wedding" : word(d)}</div>
          {isWedding(d) && <div style={{ fontFamily: play, fontSize: 13, fontWeight: 700 }}>Anniversary</div>}
          <div style={{ fontSize: 7.5, marginTop: 3, letterSpacing: 0.4 }}>• {dayOf(d)} {monthOf(d)} {d.date.slice(0, 4)} •</div>
        </div>
      </Abs>
      <Txt style={{ left: 252, right: 26, top: 590, fontSize: 12, lineHeight: 1.32, color: d.photo ? "#fff" : ink, textShadow: d.photo ? "0 1px 4px rgba(0,0,0,.6)" : undefined }}>{d.message}</Txt>
      <Powered color={d.photo ? "#fff" : ink} bottom={6} />
    </Frame>
  );
}

const DESIGNS: Record<CardDesign, (p: { d: CardData }) => ReactNode> = {
  namecard: Namecard, spotlight: Spotlight, bigtype: Bigtype, stamp: Stamp, goldframe: Goldframe, script: Script, panes: Panes, numeral: Numeral, seal: Seal,
};

export function CelebrationCardView({ d, id }: { d: CardData; id?: string }) {
  const View = DESIGNS[d.design] ?? Spotlight;
  const wants = !!d.photo && !d.plain && !d.cutout && CUTOUT_DESIGNS.has(d.design);
  const cut = useCutout(d.photo, !wants);
  const dd = cut ? { ...d, cutout: cut } : d;
  return <div id={id} data-photo={wants ? d.photo : undefined} style={{ width: CARD_W, height: CARD_H }}><View d={dd} /></div>;
}
/** The card scaled down to fit a column, e.g. in a list. */
export function CardPreview({ d, width = 270, id }: { d: CardData; width?: number; id?: string }) {
  const k = width / CARD_W;
  return (
    <div style={{ width, height: CARD_H * k, overflow: "hidden", borderRadius: Math.max(8, width / 22), boxShadow: "0 6px 24px rgba(20,16,40,.12)" }}>
      <div style={{ transform: `scale(${k})`, transformOrigin: "0 0" }}><CelebrationCardView d={d} id={id} /></div>
    </div>
  );
}

/** The card as a 1080 × 1350 PNG. Waits for the photo cut-out, so the download matches the preview. */
export async function cardBlob(el: HTMLElement): Promise<Blob> {
  const src = el.getAttribute("data-photo");
  if (src) { await cutOut(src); await new Promise((r) => setTimeout(r, 150)); }
  const { toBlob } = await import("html-to-image");
  const b = await toBlob(el, { pixelRatio: 2, cacheBust: true, width: CARD_W, height: CARD_H, style: { transform: "none" } });
  if (!b) throw new Error("The card couldn't be made");
  return b;
}
export async function downloadCard(el: HTMLElement, name: string) {
  const b = await cardBlob(el);
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(b), download: `${name}.png` });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
/** Share to WhatsApp (or anywhere) with the phone's share sheet; falls back to downloading. */
export async function shareCard(el: HTMLElement, name: string, text: string): Promise<"shared" | "downloaded"> {
  const b = await cardBlob(el);
  const file = new File([b], `${name}.png`, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], text }); return "shared"; }
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(b), download: file.name });
  a.click(); return "downloaded";
}
