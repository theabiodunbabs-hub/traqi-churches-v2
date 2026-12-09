/**
 * Round 16: the five email designs for messages from Messages: Bulletin, Pastor's letter, Simple note, Event invite and
 * Celebration. Every one carries the church (logo, name, colour, contacts, socials) in a compact header and a rich
 * footer, and turns plain typed text into a styled email: the greeting in bold, "Heading:" lines, lists, "Label: value"
 * lines, quotes and scripture, *bold*, links, and a sign-off. Built with tables and inline styles, so it looks right in
 * Gmail, Outlook, Yahoo and Apple Mail. Nothing the sender types can add HTML.
 */
import { personalise, watDate, watTime, type Email } from "./templates";
import type { EmailDesign } from "../types";

export type MessageChurch = {
  name: string; slug: string; color?: string | null; logo?: string | null; accent?: string | null;
  email?: string | null; phone?: string | null; address?: string | null; city?: string | null; state?: string | null;
  socials?: { instagram?: string; facebook?: string; youtube?: string; x?: string } | null;
};
export type MessageEvent = { title: string; start: string; end?: string; venue?: string; mode?: string; slug: string };
export type MessageEmailInput = { title: string; body: string; design: EmailDesign; event?: MessageEvent | null; signedBy?: string };

// ---------------- Colour ----------------
const hex = (c?: string | null) => {
  const m = (c ?? "").trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return "#4f46e5";
  const h = m[1].length === 3 ? m[1].split("").map((x) => x + x).join("") : m[1];
  return `#${h.toLowerCase()}`;
};
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/** a mixed with b: t = 0 is all a, 1 is all b. */
const mix = (a: string, b: string, t: number) => `#${rgb(a).map((x, i) => Math.round(x + (rgb(b)[i] - x) * t).toString(16).padStart(2, "0")).join("")}`;
const lum = (h: string) => { const [r, g, b] = rgb(h).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
/** The church's colours, made safe to put white text on and soft enough for backgrounds. */
export function palette(color?: string | null, accent?: string | null) {
  const base = hex(color);
  const brand = lum(base) > 0.4 ? mix(base, "#000000", 0.4) : base;
  return {
    brand, base,
    ink: "#18161f", soft: "#4a4658", muted: "#8a8698", line: "#ebe9f2", page: "#f3f2f8",
    tint: mix(base, "#ffffff", 0.92), tint2: mix(base, "#ffffff", 0.82),
    deep: mix(brand, "#0b0a12", 0.62), deeper: mix(brand, "#0b0a12", 0.75),
    strong: lum(base) > 0.4 ? mix(base, "#000000", 0.55) : mix(base, "#000000", 0.15),
    accent: accent ? hex(accent) : mix(base, "#f59e0b", 0.6),
  };
}
type P = ReturnType<typeof palette>;

// ---------------- Text ----------------
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const plain = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<div style="display:none[^"]*">[\s\S]*?<\/div>/, "")
  .replace(/<br\s*\/?>/g, "\n").replace(/<\/(p|div|li|tr|h\d|td)>/g, "\n").replace(/<[^>]+>/g, "")
  .replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ")
  .split("\n").map((l) => l.trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim();
const SERIF = "Georgia,'Times New Roman',serif";
const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

/** *bold*, **bold**, _italic_, links and email addresses, after escaping. */
function inline(s: string, p: P) {
  let h = esc(s);
  h = h.replace(/\*\*([^*\n]+)\*\*/g, `<strong style="color:${p.ink}">$1</strong>`).replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?:;]|$)/g, `$1<strong style="color:${p.ink}">$2</strong>`)
    .replace(/(^|[\s(])_([^_\n]+)_(?=[\s).,!?:;]|$)/g, "$1<em>$2</em>");
  h = h.replace(/\b(https?:\/\/[^\s<]+[^\s<.,!?;:)])/g, `<a href="$1" style="color:${p.strong};font-weight:600;text-decoration:underline">$1</a>`)
    .replace(/(^|[\s(])(www\.[^\s<]+[^\s<.,!?;:)])/g, `$1<a href="https://$2" style="color:${p.strong};font-weight:600;text-decoration:underline">$2</a>`)
    .replace(/\b([\w.+-]+@[\w-]+\.[\w.-]+\w)\b/g, `<a href="mailto:$1" style="color:${p.strong};font-weight:600;text-decoration:underline">$1</a>`);
  return h;
}

const GREETING = /^(hi|hello|hey|dear|good (morning|afternoon|evening|day)|greetings|beloved|shalom|happy [a-z]+)\b[^.\n]{0,50}[,!]?$/i;
const SIGNOFF = /^(thanks|thank you|many thanks|regards|kind regards|warm regards|best regards|with love|love|much love|blessings|god bless( you)?|stay blessed|yours( sincerely| faithfully| in christ)?|sincerely|cheers|in his service|grace and peace|see you( there| soon)?)[,!.]?$/i;
const BULLET = /^\s*([-*•●▪]|\d{1,2}[.)])\s+(.+)$/;
const LABEL = /^([A-Z][\w'&/ ]{1,22}):\s+(.+)$/;
const SCRIPTURE = /^[—–-]{1,2}\s*((?:[1-3]\s)?[A-Z][a-z]+\.?\s\d{1,3}:\d{1,3}(?:[-–]\d{1,3})?.*)$/;

type Parsed = { greeting?: string; blocks: string[]; signoff?: string[] };
/** Turns what the sender typed into styled blocks. */
export function formatBody(body: string, p: P, o: { serif?: boolean; center?: boolean } = {}): Parsed {
  const font = o.serif ? `font-family:${SERIF};font-size:17px;line-height:1.75` : "font-size:16px;line-height:1.7";
  const paras = body.replace(/\r/g, "").trim().split(/\n\s*\n/).map((x) => x.split("\n").map((l) => l.trimEnd()).filter((l) => l.trim())).filter((x) => x.length);
  const out: Parsed = { blocks: [] };
  // A greeting the sender wrote themselves ("Dear church family,")
  if (paras[0] && GREETING.test(paras[0][0].trim())) { out.greeting = paras[0][0].trim(); paras[0] = paras[0].slice(1); if (!paras[0].length) paras.shift(); }
  // A sign-off at the end ("God bless,\nPastor Tunde")
  const last = paras[paras.length - 1];
  if (last && SIGNOFF.test(last[0].trim()) && last.length <= 3) { out.signoff = last.map((l) => l.trim()); paras.pop(); }
  else if (last && last.length >= 2 && SIGNOFF.test(last[last.length - 2].trim()) && last.length - 2 >= 0) { out.signoff = last.slice(-2).map((l) => l.trim()); last.splice(-2); if (!last.length) paras.pop(); }
  const align = o.center ? "text-align:center;" : "";
  for (const lines of paras) {
    const text = lines.join("\n");
    // A quote or scripture: starts with ">" or is all in quotes
    const quoted = lines.every((l) => l.trim().startsWith(">")) || /^["“][\s\S]+["”]$/.test(text.trim()) || (lines.length >= 2 && /^["“]/.test(lines[0].trim()) && SCRIPTURE.test(lines[lines.length - 1].trim()));
    if (quoted) {
      const ref = SCRIPTURE.test(lines[lines.length - 1].trim()) ? lines[lines.length - 1].trim().replace(/^[—–-]{1,2}\s*/, "") : null;
      const q = (ref ? lines.slice(0, -1) : lines).map((l) => l.trim().replace(/^>\s?/, "")).join("\n").replace(/^["“]|["”]$/g, "");
      out.blocks.push(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 22px"><tr>
<td style="width:4px;background:${p.brand};border-radius:4px"></td>
<td style="background:${p.tint};padding:16px 20px;border-radius:0 14px 14px 0">
<div style="font-family:${SERIF};font-size:18px;line-height:1.6;font-style:italic;color:${p.ink}">“${inline(q, p).replace(/\n/g, "<br>")}”</div>
${ref ? `<div style="margin-top:8px;font-size:12px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:${p.strong}">${esc(ref)}</div>` : ""}</td></tr></table>`);
      continue;
    }
    // Line by line: headings, lists, "Label: value", text
    let i = 0;
    const html: string[] = [];
    while (i < lines.length) {
      const l = lines[i].trim();
      if (BULLET.test(l)) {
        const items: { n: string; t: string }[] = [];
        while (i < lines.length && BULLET.test(lines[i].trim())) { const m = lines[i].trim().match(BULLET)!; items.push({ n: m[1], t: m[2] }); i++; }
        const numbered = /\d/.test(items[0].n);
        html.push(`<table role="presentation" cellpadding="0" cellspacing="0" style="margin:4px 0 18px">${items.map((x, k) => `<tr>
<td valign="top" style="padding:3px 12px 7px 0">${numbered
          ? `<div style="width:24px;height:24px;line-height:24px;border-radius:12px;background:${p.brand};color:#ffffff;font-size:12px;font-weight:700;text-align:center">${k + 1}</div>`
          : `<div style="width:8px;height:8px;border-radius:4px;background:${p.brand};margin-top:${o.serif ? 10 : 9}px"></div>`}</td>
<td valign="top" style="padding:0 0 7px;${font};color:${p.soft}">${inline(x.t, p)}</td></tr>`).join("")}</table>`);
        continue;
      }
      if (l.length <= 60 && /:$/.test(l) && !LABEL.test(l)) {
        html.push(`<div style="${align}margin:22px 0 8px;font-size:13px;font-weight:800;letter-spacing:1.4px;text-transform:uppercase;color:${p.strong}">${esc(l.replace(/:$/, ""))}</div>`);
        i++; continue;
      }
      // A run of plain lines and "Label: value" lines is one paragraph
      const run: string[] = [];
      while (i < lines.length && !BULLET.test(lines[i].trim()) && !(lines[i].trim().length <= 60 && /:$/.test(lines[i].trim()) && !LABEL.test(lines[i].trim()))) {
        const t = lines[i].trim(); const m = t.match(LABEL);
        run.push(m ? `<strong style="color:${p.strong}">${esc(m[1])}:</strong> ${inline(m[2], p)}` : inline(t, p));
        i++;
      }
      if (run.length) html.push(`<p style="${align}margin:0 0 18px;${font};color:${p.soft}">${run.join("<br>")}</p>`);
    }
    out.blocks.push(html.join(""));
  }
  return out;
}

export { personalise };

// ---------------- Pieces ----------------
const logoOk = (l?: string | null) => !!l && /^https:\/\//.test(l);
const initials = (name: string) => name.replace(/^the\s+/i, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
function mark(c: MessageChurch, p: P, size: number, onDark = false) {
  if (logoOk(c.logo)) return `<img src="${esc(c.logo!)}" alt="${esc(c.name)}" width="${size}" height="${size}" style="display:block;width:${size}px;height:${size}px;border-radius:${Math.round(size / 3.2)}px;object-fit:cover;${onDark ? "background:#ffffff;" : ""}border:0">`;
  return `<div style="width:${size}px;height:${size}px;line-height:${size}px;border-radius:${Math.round(size / 3.2)}px;background:${onDark ? "#ffffff" : p.brand};color:${onDark ? p.brand : "#ffffff"};font-size:${Math.round(size * 0.38)}px;font-weight:800;text-align:center;letter-spacing:.5px">${esc(initials(c.name))}</div>`;
}
const button = (href: string, label: string, p: P, outline = false) =>
  `<a href="${esc(href)}" style="display:inline-block;${outline ? `background:#ffffff;color:${p.strong};border:2px solid ${p.brand};padding:11px 22px` : `background:${p.brand};color:#ffffff;border:2px solid ${p.brand};padding:11px 24px`};border-radius:12px;font-size:15px;font-weight:700;text-decoration:none;mso-padding-alt:0">${esc(label)}</a>`;
/** The compact header, the same on every design: a solid block in the church's colour with its logo, name and address. */
function header(c: MessageChurch, p: P) {
  const where = [c.address, c.city, c.state].filter(Boolean).join(", ");
  return `<tr><td class="px" style="background:${p.brand};padding:20px 32px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td valign="middle" style="width:46px;padding-right:14px">${mark(c, p, 46, true)}</td>
<td valign="middle"><div style="font-size:17px;font-weight:800;color:#ffffff;line-height:1.25;letter-spacing:.1px">${esc(c.name)}</div>${where ? `<div style="font-size:12.5px;color:${p.tint2};margin-top:3px;line-height:1.45">${esc(where)}</div>` : ""}</td>
</tr></table></td></tr>`;
}

const socialUrl = (k: string, v: string) => (/^https?:\/\//.test(v) ? v : ({ instagram: "https://instagram.com/", facebook: "https://facebook.com/", youtube: "https://youtube.com/@", x: "https://x.com/" } as Record<string, string>)[k] + v.replace(/^@/, ""));
/** The rich footer in the church's deep colour: who it's from, how to reach them, their socials; then why you got it. */
function footer(c: MessageChurch, p: P, base: string) {
  const contact = [c.phone && `<a href="tel:${esc(c.phone.replace(/[^\d+]/g, ""))}" style="color:#ffffff;text-decoration:none">${esc(c.phone)}</a>`,
    c.email && `<a href="mailto:${esc(c.email)}" style="color:#ffffff;text-decoration:none">${esc(c.email)}</a>`].filter(Boolean).join(`<span style="color:${p.tint2};opacity:.5">&nbsp;&nbsp;·&nbsp;&nbsp;</span>`);
  const where = [c.address, c.city, c.state].filter(Boolean).join(", ");
  const socials = Object.entries(c.socials ?? {}).filter(([, v]) => v && String(v).trim())
    .map(([k, v]) => `<a href="${esc(socialUrl(k, String(v).trim()))}" style="display:inline-block;margin:0 4px 6px;padding:6px 12px;border-radius:999px;background:${p.deeper};color:#ffffff;font-size:12px;font-weight:600;text-decoration:none">${({ instagram: "Instagram", facebook: "Facebook", youtube: "YouTube", x: "X" } as Record<string, string>)[k] ?? k}</a>`).join("");
  const site = base ? `${base}/${esc(c.slug)}` : "";
  return `<tr><td class="px" style="background:${p.deep};padding:28px 32px 24px;text-align:center;color:#ffffff">
<table role="presentation" cellpadding="0" cellspacing="0" align="center"><tr><td>${mark(c, p, 40, true)}</td></tr></table>
<div style="font-size:16px;font-weight:800;margin-top:10px">${esc(c.name)}</div>
${where ? `<div style="font-size:13px;color:${p.tint2};margin-top:6px;line-height:1.5">${esc(where)}</div>` : ""}
${contact ? `<div style="font-size:13px;margin-top:8px">${contact}</div>` : ""}
${socials ? `<div style="margin-top:14px">${socials}</div>` : ""}
${site ? `<div style="margin-top:10px"><a href="${site}" style="color:${p.tint2};font-size:12.5px;text-decoration:underline">Visit our page</a></div>` : ""}
</td></tr>
<tr><td class="px" style="background:${p.deeper};padding:14px 32px;text-align:center;font-size:11.5px;line-height:1.6;color:${p.tint2}">
You're getting this as part of ${esc(c.name)}. Reply to this email to reach us.<br>
<a href="${base}/messages?tab=settings" style="color:${p.tint2};text-decoration:underline">Choose which emails you get</a>&nbsp;&nbsp;·&nbsp;&nbsp;Sent with <b style="color:#ffffff">Traqi</b></td></tr>`;
}

/** A Google Calendar link for an event (two hours long when no end is set). */
function calendarLink(e: MessageEvent, church: MessageChurch, link: string) {
  const f = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const start = new Date(e.start), end = e.end ? new Date(e.end) : new Date(start.getTime() + 2 * 36e5);
  if (Number.isNaN(start.getTime())) return null;
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(e.title)}&dates=${f(start)}/${f(end)}&details=${encodeURIComponent(`${church.name}. Details and registration: ${link}`)}&location=${encodeURIComponent(e.venue ?? "")}`;
}

// ---------------- The email ----------------
/** One person's copy of a message, in the chosen design. */
export function messageEmail(church: MessageChurch, base: string, a: MessageEmailInput, firstName: string): Email {
  const p = palette(church.color, church.accent);
  const d = a.design;
  // The subject is the email's subject line only; it is not repeated inside the email
  const title = personalise(a.title, firstName, church.name).trim() || church.name;
  const raw = personalise(a.body, firstName, church.name);
  const f = formatBody(raw, p, { serif: d === "letter" });
  const ev = d === "event" ? a.event : null;
  const evLink = ev ? `${base}/${church.slug}/${ev.slug}` : "";
  const cal = ev ? calendarLink(ev, church, evLink) : null;
  const label = (t: string) => `<div style="font-size:11px;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;color:${p.muted}">${t}</div>`;

  // Only the event invite (its date card and buttons) and the celebration (a slim band) have anything above the message
  const hero =
    d === "event" && ev ? `<tr><td class="px hero" style="background:${p.tint};padding:24px 32px 26px">
<span style="display:inline-block;background:#ffffff;color:${p.strong};font-size:11px;font-weight:800;letter-spacing:1.6px;text-transform:uppercase;padding:6px 12px;border-radius:999px;border:1px solid ${p.tint2}">📅 Save the date</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px;background:#ffffff;border-radius:16px;border:1px solid ${p.tint2}"><tr>
<td class="stack" valign="top" style="padding:14px 16px;border-right:1px solid ${p.line}">${label("Date")}<div style="font-size:15px;font-weight:700;color:${p.ink};margin-top:3px">${watDate(ev.start)}</div></td>
<td class="stack" valign="top" style="padding:14px 16px;${ev.mode !== "virtual" && ev.venue ? `border-right:1px solid ${p.line}` : ""}">${label("Time")}<div style="font-size:15px;font-weight:700;color:${p.ink};margin-top:3px">${watTime(ev.start)}</div></td>
${ev.mode !== "virtual" && ev.venue ? `<td class="stack" valign="top" style="padding:14px 16px">${label("Where")}<div style="font-size:15px;font-weight:700;color:${p.ink};margin-top:3px">${esc(ev.venue)}</div></td>` : ""}
</tr></table>
<div style="margin-top:16px">${button(evLink, "Register free", p)}${cal ? `&nbsp;&nbsp;${button(cal, "Add to calendar", p, true)}` : ""}</div>
${ev.mode && ev.mode !== "physical" ? `<div style="font-size:13px;color:${p.soft};margin-top:12px">You can also join online.</div>` : ""}</td></tr>`
    : d === "celebration" ? `<tr><td class="px hero" style="background:${p.brand};background-image:linear-gradient(135deg,${p.brand} 0%,${p.accent} 100%);padding:34px 32px 32px;color:#ffffff;text-align:center">
<div style="font-size:34px;line-height:1;letter-spacing:6px">🎉✨🎊</div>
<div class="h1" style="font-size:30px;line-height:1.2;font-weight:800;margin-top:14px">Let's celebrate!</div>
<div style="font-size:14px;margin-top:8px;color:#ffffff;opacity:.9">From all of us at ${esc(church.name)}</div></td></tr>`
    : "";

  // The greeting, as the sender wrote it (each design starts the message with one), always bold
  const greeting = !f.greeting ? ""
    : d === "celebration" ? `<div style="text-align:center;margin:0 0 20px"><span style="display:inline-block;background:${p.tint};color:${p.strong};font-size:17px;font-weight:800;padding:10px 18px;border-radius:999px">${esc(f.greeting)}</span></div>`
    : `<p style="margin:0 0 18px;font-size:${d === "letter" ? 18 : 17}px;font-weight:800;color:${p.ink};${d === "letter" ? `font-family:${SERIF};font-weight:700;` : ""}">${esc(f.greeting)}</p>`;

  // The close, as the sender wrote it ("With love," then their name, then any more lines), set apart
  const [closeLine, closeName, ...more] = f.signoff ?? [];
  const close = closeLine ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:8px"><tr>
${closeName && d === "letter" ? `<td valign="middle" style="padding-right:12px"><div style="width:40px;height:40px;line-height:40px;border-radius:20px;background:${p.tint};color:${p.strong};font-weight:800;text-align:center;font-size:14px">${esc(initials(closeName))}</div></td>` : ""}
<td valign="middle"><div style="font-size:15px;color:${p.muted};${d === "letter" ? `font-family:${SERIF};font-style:italic;` : ""}">${inline(closeLine, p)}</div>
${closeName ? `<div style="font-size:${d === "letter" ? 19 : 16}px;font-weight:700;color:${p.ink};margin-top:2px;${d === "letter" ? `font-family:${SERIF};` : ""}">${inline(closeName, p)}</div>` : ""}
${more.map((l) => `<div style="font-size:12.5px;color:${p.muted};margin-top:1px">${inline(l, p)}</div>`).join("")}</td></tr></table>` : "";

  // The event invite's register button again under the message
  const after = d === "event" && ev ? `<div style="margin:6px 0 22px;padding:18px 20px;border-radius:16px;background:${p.tint};text-align:center">
<div style="font-size:15px;font-weight:700;color:${p.ink}">Will you be there?</div><div style="margin-top:12px">${button(evLink, "Yes, register me", p)}</div></div>` : "";

  const content = d === "note"
    ? `<tr><td class="px" style="padding:28px 32px 30px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td style="width:4px;background:${p.brand};border-radius:4px"></td><td style="padding:2px 0 2px 20px">${greeting}${f.blocks.join("")}${close}</td></tr></table></td></tr>`
    : `<tr><td class="px" style="padding:${d === "letter" ? "32px" : "28px"} 32px 32px">${greeting}${f.blocks.join("")}${after}${close}</td></tr>`;

  const preview = raw.replace(/\s+/g, " ").trim().slice(0, 110);
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light">
<title>${esc(title)}</title>
<style>@media (max-width:620px){.px{padding-left:20px!important;padding-right:20px!important}.h1{font-size:24px!important}.hide-sm{display:none!important}.stack{display:block!important;width:auto!important;border-right:0!important;border-bottom:1px solid #ebe9f2}.wrap{padding:0!important}.card{border-radius:0!important}}</style></head>
<body style="margin:0;padding:0;background:${p.page};font-family:${SANS};color:${p.ink};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${p.page}"><tr><td align="center" class="wrap" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="card" style="max-width:600px;background:#ffffff;border-radius:22px;overflow:hidden;box-shadow:0 2px 6px rgba(24,22,31,.06)">
${header(church, p)}${hero}${content}${footer(church, p, base)}
</table></td></tr></table></body></html>`;
  return { subject: title, html, text: plain(html) };
}
