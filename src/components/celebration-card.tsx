/* Round 15: celebration cards. 540 × 675 (4:5, Instagram portrait), exported at 2× (1080 × 1350).
   Eight designs, each with and without a photo, in the church's own colours, with its logo. */
"use client";

import type { CSSProperties, ReactNode } from "react";
import type { CardDesign, CardOccasion } from "@/lib/types";
import type { Palette } from "@/lib/cards";

export const CARD_W = 540, CARD_H = 675;
const serif = "'Fraunces Variable', Georgia, serif";
const script = "'Instrument Serif', Georgia, serif";
const sans = "'Figtree Variable', system-ui, sans-serif";
const display = "'Bricolage Grotesque Variable', system-ui, sans-serif";
const condensed = "'Archivo Variable', system-ui, sans-serif";

export type CardData = {
  design: CardDesign; occasion: CardOccasion; palette: Palette;
  heading: [string, string]; names: string; message: string; signOff: string;
  church: { name: string; logo?: string };
  photo?: string; initials: string;
  /** Age, or years married or saved. */
  n?: number | null; showN: boolean;
  scripture?: { text: string; ref: string } | null;
  /** e.g. "Golden" for 50 years married */
  badge?: string;
};

/** A deterministic scatter, so a card always looks the same when exported. */
function scatter(n: number, seed: number) {
  let s = seed;
  const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  return Array.from({ length: n }, () => ({ x: r(), y: r(), rot: r() * 360, size: 6 + r() * 12, kind: Math.floor(r() * 3), c: Math.floor(r() * 4) }));
}
const fit = (text: string, base: number, at: number, min = base * 0.55) => Math.max(min, text.length <= at ? base : base * (at / text.length));
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd", "th", "th", "th", "th", "th", "th"][n % 10]}`;

function Logo({ church, color, size = 30, light }: { church: CardData["church"]; color: string; size?: number; light?: boolean }) {
  return church.logo
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={church.logo} alt="" crossOrigin="anonymous" style={{ width: size, height: size, borderRadius: 999, objectFit: "cover", background: "#fff" }} />
    : <span style={{ width: size, height: size, borderRadius: 999, background: light ? "#fff" : color, color: light ? color : "#fff", display: "grid", placeItems: "center", fontWeight: 800, fontSize: size * 0.45, fontFamily: display }}>{church.name.trim().charAt(0).toUpperCase()}</span>;
}
function Brand({ d, color, accent, light, style }: { d: CardData; color: string; accent: string; light?: boolean; style?: CSSProperties }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 9, ...style }}>
      <Logo church={d.church} color={accent} light={light} />
      <span style={{ fontFamily: sans, fontSize: 12.5, fontWeight: 700, letterSpacing: 1.6, textTransform: "uppercase", color }}>{d.church.name}</span>
    </div>
  );
}
function Photo({ d, style, fallback }: { d: CardData; style: CSSProperties; fallback: ReactNode }) {
  return d.photo
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={d.photo} alt="" crossOrigin="anonymous" style={{ objectFit: "cover", objectPosition: "50% 30%", display: "block", ...style }} />
    : <div style={{ display: "grid", placeItems: "center", overflow: "hidden", ...style }}>{fallback}</div>;
}
const Frame = ({ children, style }: { children: ReactNode; style: CSSProperties }) => <div style={{ width: CARD_W, height: CARD_H, position: "relative", overflow: "hidden", boxSizing: "border-box", ...style }}>{children}</div>;
const Msg = ({ d, color, size = 15, max = 400, style }: { d: CardData; color: string; size?: number; max?: number; style?: CSSProperties }) => (
  <p style={{ fontFamily: sans, fontSize: d.message.length > 170 ? size - 1.5 : size, lineHeight: 1.5, color, margin: 0, maxWidth: max, textAlign: "center", ...style }}>{d.message}</p>
);
const Sign = ({ d, color, style }: { d: CardData; color: string; style?: CSSProperties }) => <p style={{ fontFamily: script, fontStyle: "italic", fontSize: 17, color, margin: 0, textAlign: "center", ...style }}>{d.signOff}</p>;

// ------------------------------------------------------------------ 1. Elegant
function Elegant({ d }: { d: CardData }) {
  const p = d.palette;
  return (
    <Frame style={{ background: `radial-gradient(420px 360px at 50% 30%, ${p.main}55, transparent 70%), ${p.deep}` }}>
      <div style={{ position: "absolute", inset: 16, border: `1px solid ${p.gold}88`, borderRadius: 6 }} />
      <div style={{ position: "absolute", inset: 22, border: `1px solid ${p.gold}44`, borderRadius: 4 }} />
      <Brand d={d} color={p.gold} accent={p.main} style={{ position: "absolute", top: 40, left: 0, right: 0, justifyContent: "center" }} />
      <div style={{ position: "absolute", top: 88, left: "50%", transform: "translateX(-50%)", width: 236, height: 272, borderRadius: "118px 118px 14px 14px", padding: 5, background: `linear-gradient(160deg, ${p.gold}, ${p.gold}55)` }}>
        <Photo d={d} style={{ width: "100%", height: "100%", borderRadius: "113px 113px 10px 10px", background: p.deeper }}
          fallback={<span style={{ fontFamily: serif, fontSize: 92, color: p.gold, fontWeight: 400, letterSpacing: 2 }}>{d.initials}</span>} />
      </div>
      <div style={{ position: "absolute", top: 378, left: 30, right: 30, display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
        <p style={{ margin: 0, fontFamily: script, fontStyle: "italic", fontSize: 34, color: p.gold, lineHeight: 1 }}>{d.heading[0]}</p>
        <p style={{ margin: 0, fontFamily: serif, fontSize: fit(d.heading[1], 50, 11), color: "#fff", letterSpacing: 4, textTransform: "uppercase", lineHeight: 1 }}>{d.heading[1]}</p>
        <p style={{ margin: "8px 0 2px", fontFamily: serif, fontSize: fit(d.names, 28, 22), color: "#fff", fontWeight: 500 }}>{d.names}{d.showN && d.n ? <span style={{ color: p.gold }}> · {d.occasion === "anniversary" ? `${d.n} years` : ordinal(d.n)}</span> : null}</p>
        <Msg d={d} color="rgba(255,255,255,.78)" size={14} max={420} />
        <Sign d={d} color={p.gold} style={{ marginTop: 6 }} />
      </div>
    </Frame>
  );
}

// ------------------------------------------------------------------ 2. Joyful
function Joyful({ d }: { d: CardData }) {
  const p = d.palette;
  const cols = [p.main, p.gold, "#ff7a8a", "#3ec7a6"];
  return (
    <Frame style={{ background: `linear-gradient(180deg, ${p.soft}, #ffffff 70%)` }}>
      {scatter(60, d.names.length * 7 + 3).filter((c) => c.x < 0.24 || c.x > 0.76 || c.y < 0.1).slice(0, 34).map((c, i) => (
        <span key={i} style={{ position: "absolute", left: `${c.x * 100}%`, top: `${c.y * 52}%`, width: c.kind === 2 ? c.size * 0.5 : c.size, height: c.kind === 1 ? c.size : c.size * 0.5,
          borderRadius: c.kind === 0 ? 999 : 2, background: cols[c.c], opacity: 0.85, transform: `rotate(${c.rot}deg)` }} />))}
      <Brand d={d} color={p.deep} accent={p.main} style={{ position: "absolute", top: 30, left: 32 }} />
      <div style={{ position: "absolute", top: 82, left: "50%", transform: "translateX(-50%) rotate(-3deg)", width: 250, height: 250, borderRadius: 999, padding: 8, background: "#fff", boxShadow: `0 18px 40px ${p.deep}33` }}>
        <Photo d={d} style={{ width: "100%", height: "100%", borderRadius: 999, background: p.main }} fallback={<span style={{ fontFamily: display, fontWeight: 800, fontSize: 86, color: "#fff" }}>{d.initials}</span>} />
      </div>
      {d.showN && d.n ? <div style={{ position: "absolute", top: 268, left: "calc(50% + 78px)", width: 74, height: 74, borderRadius: 999, background: p.gold, color: p.ink, display: "grid", placeItems: "center", fontFamily: display, fontWeight: 800, fontSize: 30, transform: "rotate(8deg)", boxShadow: "0 8px 18px rgba(0,0,0,.15)" }}>{d.n}</div> : null}
      <div style={{ position: "absolute", top: 366, left: 28, right: 28, display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
        <p style={{ margin: 0, fontFamily: display, fontWeight: 800, fontSize: fit(`${d.heading[0]} ${d.heading[1]}`, 50, 16), color: p.main, letterSpacing: -1, lineHeight: 1 }}>{d.heading[0]} {d.heading[1]}!</p>
        <p style={{ margin: "6px 0 4px", fontFamily: display, fontWeight: 700, fontSize: fit(d.names, 32, 18), color: p.ink }}>{d.names}</p>
        <Msg d={d} color="#4a4560" size={15} />
        <Sign d={d} color={p.deep} style={{ marginTop: 8 }} />
      </div>
    </Frame>
  );
}

// ------------------------------------------------------------------ 3. Floral
function Leaf({ x, y, r, s, c }: { x: number; y: number; r: number; s: number; c: string }) {
  return <path d="M0 0 C 20 -30, 60 -30, 80 0 C 60 30, 20 30, 0 0 Z" transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`} fill={c} />;
}
function Bloom({ x, y, s, c, mid }: { x: number; y: number; s: number; c: string; mid: string }) {
  return <g transform={`translate(${x} ${y}) scale(${s})`}>{[0, 72, 144, 216, 288].map((a) => <ellipse key={a} cx="0" cy="-16" rx="11" ry="18" fill={c} transform={`rotate(${a})`} />)}<circle r="8" fill={mid} /></g>;
}
function Flowers({ p, flip }: { p: Palette; flip?: boolean }) {
  return (
    <svg width="260" height="230" viewBox="0 0 260 230" style={{ position: "absolute", ...(flip ? { right: -20, bottom: -14, transform: "rotate(180deg)" } : { left: -20, top: -14 }) }}>
      <Leaf x={20} y={120} r={-40} s={1.2} c={`${p.main}55`} /><Leaf x={60} y={40} r={10} s={1} c={`${p.main}40`} /><Leaf x={120} y={20} r={-10} s={0.9} c={`${p.deep}35`} />
      <Leaf x={10} y={180} r={-70} s={0.9} c={`${p.deep}30`} />
      <Bloom x={70} y={95} s={1.5} c={p.tint} mid={p.gold} /><Bloom x={140} y={50} s={1} c={`${p.main}aa`} mid="#fff" /><Bloom x={40} y={170} s={0.9} c={`${p.main}77`} mid={p.gold} />
    </svg>
  );
}
function Floral({ d }: { d: CardData }) {
  const p = d.palette;
  return (
    <Frame style={{ background: "#fbf7f1" }}>
      <Flowers p={p} /><Flowers p={p} flip />
      <Brand d={d} color={p.deep} accent={p.main} style={{ position: "absolute", top: 34, right: 32 }} />
      <div style={{ position: "absolute", top: 92, left: "50%", transform: "translateX(-50%)", width: 236, height: 290, borderRadius: "50%", padding: 6, background: `linear-gradient(${p.tint}, ${p.gold}88)` }}>
        <Photo d={d} style={{ width: "100%", height: "100%", borderRadius: "50%", background: p.soft }} fallback={<span style={{ fontFamily: script, fontSize: 96, color: p.main }}>{d.initials}</span>} />
      </div>
      <div style={{ position: "absolute", top: 400, left: 40, right: 40, display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
        <p style={{ margin: 0, fontFamily: script, fontStyle: "italic", fontSize: fit(`${d.heading[0]} ${d.heading[1]}`, 48, 16), color: p.deep, lineHeight: 1 }}>{d.heading[0]} {d.heading[1]}</p>
        <p style={{ margin: "4px 0 6px", fontFamily: serif, fontSize: fit(d.names, 26, 22), color: p.ink, fontWeight: 500, letterSpacing: 0.5 }}>{d.names}{d.showN && d.n ? ` · ${d.occasion === "anniversary" ? `${d.n} years` : ordinal(d.n)}` : ""}</p>
        <Msg d={d} color="#5a5368" size={14} />
        <Sign d={d} color={p.main} style={{ marginTop: 6 }} />
      </div>
    </Frame>
  );
}

// ------------------------------------------------------------------ 4. Modern bold
function Bold({ d }: { d: CardData }) {
  const p = d.palette;
  return (
    <Frame style={{ background: p.main }}>
      <Photo d={d} style={{ position: "absolute", top: 0, left: 0, width: CARD_W, height: 372, background: p.deep }}
        fallback={<span style={{ fontFamily: condensed, fontStretch: "62%", fontWeight: 900, fontSize: 220, color: p.main, letterSpacing: -6, lineHeight: 1 }}>{d.initials}</span>} />
      <div style={{ position: "absolute", top: 330, left: -40, width: CARD_W + 80, height: 90, background: p.main, transform: "rotate(-5deg)" }} />
      <div style={{ position: "absolute", top: 322, left: -40, width: CARD_W + 80, height: 8, background: p.gold, transform: "rotate(-5deg)" }} />
      <div style={{ position: "absolute", top: 24, left: 24, padding: "7px 12px", borderRadius: 999, background: "rgba(0,0,0,.35)" }}><Brand d={d} color="#fff" accent={p.main} light /></div>
      <div style={{ position: "absolute", top: 384, left: 34, right: 34 }}>
        <p style={{ margin: 0, fontFamily: condensed, fontStretch: "70%", fontWeight: 900, fontSize: fit(`${d.heading[0]} ${d.heading[1]}`, 64, 15), color: p.onMain, textTransform: "uppercase", letterSpacing: -1, lineHeight: 0.92 }}>{d.heading[0]}<br />{d.heading[1]}</p>
        <p style={{ margin: "12px 0 8px", fontFamily: display, fontWeight: 700, fontSize: fit(d.names, 28, 22), color: p.onMain }}>{d.names}{d.showN && d.n ? <span style={{ color: p.gold }}> {d.occasion === "anniversary" ? `· ${d.n} years` : `· ${d.n}`}</span> : null}</p>
        <Msg d={d} color={p.onMain === "#ffffff" ? "rgba(255,255,255,.85)" : "#1a1530cc"} size={14} max={472} style={{ textAlign: "left" }} />
        <Sign d={d} color={p.onMain === "#ffffff" ? p.gold : p.deep} style={{ textAlign: "left", marginTop: 8 }} />
      </div>
    </Frame>
  );
}

// ------------------------------------------------------------------ 5. Scripture
function Scripture({ d }: { d: CardData }) {
  const p = d.palette;
  const v = d.scripture;
  return (
    <Frame style={{ background: `linear-gradient(165deg, ${p.deep}, ${p.main} 140%)` }}>
      <span style={{ position: "absolute", top: 120, left: 26, fontFamily: serif, fontSize: 300, lineHeight: 1, color: "rgba(255,255,255,.07)" }}>“</span>
      <Brand d={d} color="rgba(255,255,255,.85)" accent={p.main} light style={{ position: "absolute", top: 34, left: 0, right: 0, justifyContent: "center" }} />
      <div style={{ position: "absolute", top: 82, left: "50%", transform: "translateX(-50%)", width: 132, height: 132, borderRadius: 999, padding: 4, background: p.gold }}>
        <Photo d={d} style={{ width: "100%", height: "100%", borderRadius: 999, background: p.deeper }} fallback={<span style={{ fontFamily: serif, fontSize: 48, color: p.gold }}>{d.initials}</span>} />
      </div>
      <div style={{ position: "absolute", top: 236, left: 44, right: 44, display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
        <p style={{ margin: 0, fontFamily: sans, fontWeight: 700, fontSize: 13, letterSpacing: 3, textTransform: "uppercase", color: p.gold }}>{d.heading[0]} {d.heading[1]}</p>
        <p style={{ margin: 0, fontFamily: serif, fontSize: fit(d.names, 34, 18), color: "#fff", fontWeight: 500 }}>{d.names}</p>
        {v && <p style={{ margin: "18px 0 4px", fontFamily: serif, fontStyle: "italic", fontSize: v.text.length > 90 ? 22 : 26, lineHeight: 1.35, color: "#fff", textAlign: "center" }}>“{v.text}”</p>}
        {v && <p style={{ margin: 0, fontFamily: sans, fontSize: 12.5, color: "rgba(255,255,255,.65)", letterSpacing: 1 }}>{v.ref}</p>}
        <div style={{ width: 46, height: 1, background: `${p.gold}aa`, margin: "14px 0 10px" }} />
        <Msg d={d} color="rgba(255,255,255,.8)" size={13.5} />
        <Sign d={d} color={p.gold} style={{ marginTop: 4 }} />
      </div>
    </Frame>
  );
}

// ------------------------------------------------------------------ 6. Kids
function Balloon({ x, y, c, s = 1 }: { x: number; y: number; c: string; s?: number }) {
  return <g transform={`translate(${x} ${y}) scale(${s})`}><path d="M0 70 C -6 90, 8 110, 0 140" stroke="#ffffffaa" strokeWidth="1.5" fill="none" /><ellipse cx="0" cy="30" rx="28" ry="36" fill={c} /><ellipse cx="-9" cy="16" rx="6" ry="10" fill="#ffffff55" /><path d="M-5 65 L5 65 L0 72 Z" fill={c} /></g>;
}
function Kids({ d }: { d: CardData }) {
  const p = d.palette;
  return (
    <Frame style={{ background: `radial-gradient(520px 420px at 50% 0%, ${p.tint}, ${p.soft} 60%, #fff)` }}>
      <svg width={CARD_W} height="330" viewBox={`0 0 ${CARD_W} 330`} style={{ position: "absolute", top: 0, left: 0 }}>
        <Balloon x={64} y={40} c={p.main} s={1.1} /><Balloon x={120} y={92} c="#ffb547" s={0.8} /><Balloon x={470} y={34} c="#ff6f91" s={1.05} /><Balloon x={420} y={100} c="#38c6a8" s={0.75} />
        {scatter(14, 11).map((st, i) => <path key={i} d="M0 -7 L2 -2 L7 0 L2 2 L0 7 L-2 2 L-7 0 L-2 -2 Z" transform={`translate(${60 + st.x * 420} ${20 + st.y * 290}) scale(${0.7 + st.size / 18})`} fill={i % 2 ? p.gold : "#fff"} />)}
      </svg>
      <div style={{ position: "absolute", top: 96, left: "50%", transform: "translateX(-50%) rotate(3deg)", width: 236, height: 250, borderRadius: 36, padding: 9, background: "#fff", boxShadow: `0 16px 36px ${p.deep}2e` }}>
        <Photo d={d} style={{ width: "100%", height: "100%", borderRadius: 28, background: p.main }} fallback={<span style={{ fontFamily: display, fontWeight: 800, fontSize: 86, color: "#fff" }}>{d.initials}</span>} />
      </div>
      {d.n ? <div style={{ position: "absolute", top: 70, left: "calc(50% - 150px)", width: 86, height: 86, borderRadius: 999, background: p.gold, border: "5px solid #fff", display: "grid", placeItems: "center", transform: "rotate(-10deg)", boxShadow: "0 8px 20px rgba(0,0,0,.15)" }}>
        <span style={{ fontFamily: display, fontWeight: 800, fontSize: 40, color: p.ink, lineHeight: 1 }}>{d.n}</span></div> : null}
      <div style={{ position: "absolute", top: 370, left: 26, right: 26, display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
        <p style={{ margin: 0, fontFamily: display, fontWeight: 800, fontSize: 48, color: p.main, letterSpacing: -1, lineHeight: 1, WebkitTextStroke: "0px" }}>Happy Birthday,</p>
        <p style={{ margin: "2px 0 6px", fontFamily: display, fontWeight: 800, fontSize: fit(d.names, 44, 12), color: p.ink, lineHeight: 1.05 }}>{d.names}!</p>
        <Msg d={d} color="#4a4560" size={14.5} />
        <Sign d={d} color={p.deep} style={{ marginTop: 8 }} />
      </div>
    </Frame>
  );
}

// ------------------------------------------------------------------ 7. Couple
function Couple({ d }: { d: CardData }) {
  const p = d.palette;
  return (
    <Frame style={{ background: `linear-gradient(180deg, ${p.soft}, #fff 55%)` }}>
      <Brand d={d} color={p.deep} accent={p.main} style={{ position: "absolute", top: 30, left: 0, right: 0, justifyContent: "center" }} />
      <div style={{ position: "absolute", top: 70, left: 40, right: 40, height: 268, borderRadius: 22, padding: 6, background: `linear-gradient(135deg, ${p.gold}, ${p.tint})` }}>
        <Photo d={d} style={{ width: "100%", height: "100%", borderRadius: 17, background: p.main }}
          fallback={<span style={{ fontFamily: script, fontStyle: "italic", fontSize: 110, color: "#fff" }}>{d.initials}</span>} />
      </div>
      <svg width="92" height="56" viewBox="0 0 92 56" style={{ position: "absolute", top: 350, left: "50%", transform: "translateX(-50%)" }}>
        <circle cx="34" cy="28" r="20" fill="#fff" stroke={p.gold} strokeWidth="5" /><circle cx="58" cy="28" r="20" fill="none" stroke={p.gold} strokeWidth="5" />
        <path d="M34 8 A20 20 0 0 1 54 28" fill="none" stroke={p.gold} strokeWidth="5" />
      </svg>
      <div style={{ position: "absolute", top: 414, left: 34, right: 34, display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
        <p style={{ margin: 0, fontFamily: script, fontStyle: "italic", fontSize: 40, color: p.deep, lineHeight: 1 }}>{d.heading[0]} {d.heading[1]}</p>
        <p style={{ margin: "4px 0 2px", fontFamily: serif, fontSize: fit(d.names, 28, 20), color: p.ink, fontWeight: 500 }}>{d.names}</p>
        {d.n ? <p style={{ margin: "0 0 6px", fontFamily: sans, fontSize: 12.5, fontWeight: 700, letterSpacing: 2.5, textTransform: "uppercase", color: p.main }}>{d.n} years together{d.badge ? ` · ${d.badge}` : ""}</p> : null}
        <Msg d={d} color="#4f4960" size={14} />
        <Sign d={d} color={p.main} style={{ marginTop: 6 }} />
      </div>
    </Frame>
  );
}

// ------------------------------------------------------------------ 8. Milestone
function Milestone({ d }: { d: CardData }) {
  const p = d.palette;
  const big = d.n ? String(d.n) : "";
  return (
    <Frame style={{ background: `radial-gradient(500px 420px at 70% 20%, ${p.main}66, transparent 70%), ${p.deeper}` }}>
      <span style={{ position: "absolute", top: 58, right: 22, fontFamily: serif, fontWeight: 600, fontSize: big.length > 2 ? 170 : 230, lineHeight: 0.85, color: "transparent", WebkitTextStroke: `2px ${p.gold}`, opacity: 0.55 }}>{big}</span>
      <Brand d={d} color={p.gold} accent={p.main} style={{ position: "absolute", top: 34, left: 34 }} />
      <div style={{ position: "absolute", top: 104, left: 46, width: 200, height: 200, borderRadius: 999, zIndex: 1, padding: 5, background: `linear-gradient(140deg, ${p.gold}, ${p.gold}33)` }}>
        <Photo d={d} style={{ width: "100%", height: "100%", borderRadius: 999, background: p.deep }} fallback={<span style={{ fontFamily: serif, fontSize: 84, color: p.gold }}>{d.initials}</span>} />
      </div>
      <div style={{ position: "absolute", top: 370, left: 46, right: 46 }}>
        <p style={{ margin: 0, fontFamily: sans, fontWeight: 700, fontSize: 13, letterSpacing: 3, textTransform: "uppercase", color: p.gold }}>{d.badge ? `${d.badge} · ` : ""}{d.occasion === "anniversary" ? `${d.n} years married` : d.occasion === "salvation" ? `${d.n} years in Christ` : d.occasion === "baptism" ? `${d.n} years since baptism` : `Celebrating ${d.n}`}</p>
        <p style={{ margin: "8px 0 4px", fontFamily: serif, fontSize: fit(`${d.heading[0]} ${d.heading[1]}`, 46, 16), color: "#fff", lineHeight: 1.02 }}>{d.heading[0]} {d.heading[1]}</p>
        <p style={{ margin: "4px 0 10px", fontFamily: serif, fontStyle: "italic", fontSize: fit(d.names, 30, 20), color: p.gold }}>{d.names}</p>
        <Msg d={d} color="rgba(255,255,255,.8)" size={14} max={448} style={{ textAlign: "left" }} />
        <Sign d={d} color={p.gold} style={{ textAlign: "left", marginTop: 8 }} />
      </div>
    </Frame>
  );
}

const DESIGNS: Record<CardDesign, (p: { d: CardData }) => ReactNode> = { elegant: Elegant, joyful: Joyful, floral: Floral, bold: Bold, scripture: Scripture, kids: Kids, couple: Couple, milestone: Milestone };
/** One card at full size (540 × 675). Give it an id to export it. */
export function CelebrationCardView({ d, id }: { d: CardData; id?: string }) {
  const D = DESIGNS[d.design];
  return <div id={id} style={{ width: CARD_W, height: CARD_H }}><D d={d} /></div>;
}
/** The card shrunk to fit a width, for lists. */
export function CardPreview({ d, width = 270, id }: { d: CardData; width?: number; id?: string }) {
  const k = width / CARD_W;
  return (
    <div style={{ width, height: CARD_H * k, overflow: "hidden", borderRadius: 14, boxShadow: "0 6px 24px rgba(20,16,40,.12)" }}>
      <div style={{ transform: `scale(${k})`, transformOrigin: "0 0" }}><CelebrationCardView d={d} id={id} /></div>
    </div>
  );
}

/** The card as a 1080 × 1350 PNG. */
export async function cardBlob(el: HTMLElement): Promise<Blob> {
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
