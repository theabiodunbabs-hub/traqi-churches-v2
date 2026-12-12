/**
 * Round 16: the email designs for messages from Messages: Bulletin, Pastor's letter, Simple note, Event invite,
 * Celebration, and Blank (plain text, no header or footer). Every designed one carries the church in the same header
 * (its logo if it uploaded one, its name and address, and a geometric panel in its primary and secondary colours) and
 * the same footer (contacts with icons, social icons, a link to its page, and Sent with Traqi). Between them is the
 * sender's own text, styled: the greeting in bold, headings, lists, "Label: value" lines, quotes and scripture,
 * *bold*, links, and the sign-off. Tables, inline styles and PNG pictures only, so Gmail, Outlook, Yahoo and Apple
 * Mail show what the preview shows. Nothing the sender types can add HTML.
 */
import { personalise, watDate, watTime, type Email } from "./templates";
import type { EmailDesign } from "../types";
import { lum, mix, palette, type Palette } from "./color";
import { artUrl } from "./art";

export { palette };
export type MessageChurch = {
  name: string; slug: string; color?: string | null; logo?: string | null; accent?: string | null;
  email?: string | null; phone?: string | null; address?: string | null; city?: string | null; state?: string | null;
  socials?: { instagram?: string; facebook?: string; youtube?: string; x?: string } | null;
};
export type MessageEvent = { title: string; start: string; end?: string; venue?: string; mode?: string; slug: string };
export type MessageEmailInput = { title: string; body: string; design: EmailDesign; event?: MessageEvent | null; signedBy?: string };
type P = Palette;

// ---------------- Text ----------------
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const plain = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<title>[\s\S]*?<\/title>/, "").replace(/<div style="display:none[^"]*">[\s\S]*?<\/div>/, "")
  .replace(/<br\s*\/?>/g, "\n").replace(/<\/(p|div|li|tr|h\d|td)>/g, "\n").replace(/<[^>]+>/g, "")
  .replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&rarr;/g, "→")
  .split("\n").map((l) => l.trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim();
const SERIF = "Georgia,'Times New Roman',Times,serif";
const SANS = "'Segoe UI',Roboto,'Helvetica Neue',Helvetica,Arial,sans-serif";

/** Links and email addresses, clickable. */
const links = (h: string, style: string) => h
  .replace(/\b(https?:\/\/[^\s<]+[^\s<.,!?;:)])/g, `<a href="$1" style="${style}">$1</a>`)
  .replace(/(^|[\s(])(www\.[^\s<]+[^\s<.,!?;:)])/g, `$1<a href="https://$2" style="${style}">$2</a>`)
  .replace(/\b([\w.+-]+@[\w-]+\.[\w.-]+\w)\b/g, `<a href="mailto:$1" style="${style}">$1</a>`);
/** *bold*, **bold**, _italic_, links and email addresses, after escaping. */
function inline(s: string, p: P) {
  const h = esc(s).replace(/\*\*([^*\n]+)\*\*/g, `<strong style="color:${p.ink};font-weight:700">$1</strong>`)
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?:;]|$)/g, `$1<strong style="color:${p.ink};font-weight:700">$2</strong>`)
    .replace(/(^|[\s(])_([^_\n]+)_(?=[\s).,!?:;]|$)/g, "$1<em>$2</em>");
  return links(h, `color:${p.strong};font-weight:600;text-decoration:underline`);
}

const GREETING = /^(hi|hello|hey|dear|good (morning|afternoon|evening|day)|greetings|beloved|shalom|happy [a-z]+)\b[^.\n]{0,50}[,!]?$/i;
const SIGNOFF = /^(thanks|thank you|many thanks|regards|kind regards|warm regards|best regards|with love|love|much love|blessings|god bless( you)?|stay blessed|yours( sincerely| faithfully| in christ)?|sincerely|cheers|in his service|grace and peace|see you( there| soon)?)[,!.]?$/i;
const BULLET = /^\s*([-*•●▪]|\d{1,2}[.)])\s+(.+)$/;
const LABEL = /^([A-Z][\w'&/ ]{1,22}):\s+(.+)$/;
const SCRIPTURE = /^[—–-]{1,2}\s*((?:[1-3]\s)?[A-Z][a-z]+\.?\s\d{1,3}:\d{1,3}(?:[-–]\d{1,3})?.*)$/;
/** "# Title", "## Title", or a short line ending in ":" ("This week:"). */
const headingOf = (l: string) => { const m = l.match(/^#{1,3}\s+(.+)$/); if (m) return m[1].trim(); return l.length <= 60 && /:$/.test(l) && !LABEL.test(l) && !BULLET.test(l) ? l.replace(/:$/, "") : null; };

type Parsed = { greeting?: string; blocks: string[]; signoff?: string[] };
/** Turns what the sender typed into styled blocks, all on the same type scale. */
export function formatBody(body: string, p: P, o: { serif?: boolean } = {}): Parsed {
  // One size and one line height for all running text, set in pixels so every email app lines things up the same
  const size = o.serif ? 17 : 16, lh = o.serif ? 28 : 26;
  const font = `font-family:${o.serif ? SERIF : SANS};font-size:${size}px;line-height:${lh}px`;
  const paras = body.replace(/\r/g, "").trim().split(/\n\s*\n/).map((x) => x.split("\n").map((l) => l.trimEnd()).filter((l) => l.trim())).filter((x) => x.length);
  const out: Parsed = { blocks: [] };
  // A greeting the sender wrote themselves ("Dear church family,")
  if (paras[0] && GREETING.test(paras[0][0].trim())) { out.greeting = paras[0][0].trim(); paras[0] = paras[0].slice(1); if (!paras[0].length) paras.shift(); }
  // A sign-off at the end ("God bless,\nPastor Tunde")
  const last = paras[paras.length - 1];
  if (last && SIGNOFF.test(last[0].trim()) && last.length <= 3) { out.signoff = last.map((l) => l.trim()); paras.pop(); }
  else if (last && last.length >= 2 && SIGNOFF.test(last[last.length - 2].trim())) { out.signoff = last.slice(-2).map((l) => l.trim()); last.splice(-2); if (!last.length) paras.pop(); }
  for (const lines of paras) {
    const text = lines.join("\n");
    // A quote or scripture: starts with ">" or is all in quotes
    const quoted = lines.every((l) => l.trim().startsWith(">")) || /^["“][\s\S]+["”]$/.test(text.trim()) || (lines.length >= 2 && /^["“]/.test(lines[0].trim()) && SCRIPTURE.test(lines[lines.length - 1].trim()));
    if (quoted) {
      const ref = SCRIPTURE.test(lines[lines.length - 1].trim()) ? lines[lines.length - 1].trim().replace(/^[—–-]{1,2}\s*/, "") : null;
      const q = (ref ? lines.slice(0, -1) : lines).map((l) => l.trim().replace(/^>\s?/, "")).join("\n").replace(/^["“]|["”]$/g, "");
      out.blocks.push(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 22px"><tr>
<td width="4" style="width:4px;background:${p.brand}" bgcolor="${p.brand}"></td>
<td style="background:${p.tint};padding:16px 20px" bgcolor="${p.tint}">
<div style="font-family:${SERIF};font-size:18px;line-height:29px;font-style:italic;color:${p.ink}">“${inline(q, p).replace(/\n/g, "<br>")}”</div>
${ref ? `<div style="font-family:${SANS};margin-top:8px;font-size:12px;line-height:16px;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;color:${p.strong}">${esc(ref)}</div>` : ""}</td></tr></table>`);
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
        // The marker sits in a fixed column, centred on the first line of its item
        html.push(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px">${items.map((x, k) => `<tr>
<td width="${numbered ? 34 : 24}" valign="top" style="width:${numbered ? 34 : 24}px;padding:0 0 8px">${numbered
          ? `<div style="width:22px;height:22px;line-height:22px;margin-top:${(lh - 22) / 2}px;border-radius:11px;background:${p.brand};color:#ffffff;font-family:${SANS};font-size:12px;font-weight:700;text-align:center">${k + 1}</div>`
          : `<div style="width:7px;height:7px;line-height:7px;font-size:0;margin:${(lh - 7) / 2}px 0 0 2px;border-radius:4px;background:${p.brand}">&nbsp;</div>`}</td>
<td valign="top" style="padding:0 0 8px;${font};color:${p.soft}">${inline(x.t, p)}</td></tr>`).join("")}</table>`);
        continue;
      }
      const head = headingOf(l);
      if (head) {
        html.push(`<div style="margin:${html.length || out.blocks.length ? 28 : 4}px 0 10px;font-family:${o.serif ? SERIF : SANS};font-size:${o.serif ? 22 : 20}px;line-height:${o.serif ? 30 : 28}px;font-weight:${o.serif ? 700 : 800};color:${p.ink}">${inline(head, p)}</div>`);
        i++; continue;
      }
      // A run of plain lines and "Label: value" lines is one paragraph
      const run: string[] = [];
      while (i < lines.length && !BULLET.test(lines[i].trim()) && !headingOf(lines[i].trim())) {
        const t = lines[i].trim(); const m = t.match(LABEL);
        run.push(m ? `<strong style="color:${p.strong};font-weight:700">${esc(m[1])}:</strong> ${inline(m[2], p)}` : inline(t, p));
        i++;
      }
      if (run.length) html.push(`<p style="margin:0 0 18px;${font};color:${p.soft}">${run.join("<br>")}</p>`);
    }
    out.blocks.push(html.join(""));
  }
  return out;
}

export { personalise };

/**
 * Round 17: a ticket, emailed the moment someone registers (on the event page, at an outreach or from its flyer).
 * The church's header and footer, then the ticket: code, QR for the door, date, time, place and Add to calendar.
 */
export function ticketEmail(church: MessageChurch, base: string, ev: MessageEvent, firstName: string, ticket: string, o: { status?: string; help?: { transport?: string; childcare?: boolean; reminders?: boolean } | null } = {}): Email {
  const p = palette(church.color, church.accent);
  const link = `${base}/${church.slug}/${ev.slug}`;
  const cal = calendarLink(ev, church, link);
  const title = o.status === "waitlist" ? `You're on the waiting list for ${ev.title}` : o.status === "pending" ? `Your registration for ${ev.title}` : `Your ticket for ${ev.title}`;
  const lead = o.status === "waitlist" ? "You're on the waiting list. We'll let you know as soon as a place opens." : o.status === "pending" ? "Your registration is waiting for the church to confirm it. Keep this ticket." : "You're registered! Show this ticket at the door, or just give your phone number.";
  const help = [o.help?.transport && `We'll contact you about transport from ${esc(o.help.transport)}.`, o.help?.childcare && "We'll contact you about childcare.", o.help?.reminders && "We'll send you reminders before the day."].filter(Boolean);
  const label = (t: string) => `<div style="font-family:${SANS};font-size:11px;line-height:14px;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;color:${p.muted}">${t}</div>`;
  const value = (t: string) => `<div style="font-family:${SANS};font-size:15px;line-height:20px;font-weight:700;color:${p.ink};margin-top:4px">${t}</div>`;
  const inner = `<tr><td class="px" style="padding:30px 36px 8px">
<p style="margin:0 0 10px;font-family:${SANS};font-size:18px;line-height:26px;font-weight:800;color:${p.ink}">Hello ${esc(firstName)},</p>
<p style="margin:0 0 20px;font-family:${SANS};font-size:15px;line-height:23px;color:${p.soft}">${lead}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:2px dashed ${p.tint2};border-radius:18px;background:${p.tint}" bgcolor="${p.tint}"><tr><td align="center" style="padding:22px 18px">
<div style="font-family:${SANS};font-size:12px;line-height:16px;font-weight:700;letter-spacing:1.6px;text-transform:uppercase;color:${p.muted}">${esc(ev.title)}</div>
<div style="font-family:${SANS};font-size:30px;line-height:38px;font-weight:800;letter-spacing:3px;color:${p.strong};margin-top:6px">${esc(ticket)}</div>
<div style="margin-top:14px">${img(`${base}/api/qr?v=${encodeURIComponent(ticket)}`, 168, 168, `Ticket ${ticket}`, "margin:0 auto;border-radius:12px;background:#ffffff")}</div>
<div style="font-family:${SANS};font-size:13px;line-height:18px;color:${p.muted};margin-top:10px">Show this at the door</div>
</td></tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:18px;border:1px solid ${p.line};border-radius:16px"><tr>
<td class="stack" valign="top" style="padding:14px 16px;border-right:1px solid ${p.line}">${label("Date")}${value(watDate(ev.start))}</td>
<td class="stack" valign="top" style="padding:14px 16px;${ev.mode !== "virtual" && ev.venue ? `border-right:1px solid ${p.line}` : ""}">${label("Time")}${value(watTime(ev.start))}</td>
${ev.mode !== "virtual" && ev.venue ? `<td class="stack" valign="top" style="padding:14px 16px">${label("Where")}${value(esc(ev.venue))}</td>` : ""}
</tr></table>
${help.length ? `<p style="margin:18px 0 0;font-family:${SANS};font-size:14px;line-height:21px;color:${p.ink}">${help.join(" ")}</p>` : ""}
<div style="margin:22px 0 26px">${cal ? button(cal, "Add to calendar", p) : ""}&nbsp;&nbsp;${button(link, "Event details", p, true)}</div>
</td></tr>`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light">
<title>${esc(title)}</title>
<style>@media (max-width:620px){.px{padding-left:22px!important;padding-right:22px!important}.hide-sm{display:none!important;width:0!important}.stack{display:block!important;width:auto!important;border-right:0!important;border-bottom:1px solid #e9e7f0}.wrap{padding:0!important}.card{border-radius:0!important}}</style></head>
<body style="margin:0;padding:0;background:${p.page}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(`Ticket ${ticket} for ${ev.title}`)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${p.page}" bgcolor="${p.page}"><tr><td align="center" class="wrap" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="card" style="max-width:640px;background:#ffffff;border-radius:18px;overflow:hidden;font-family:${SANS};color:${p.ink}" bgcolor="#ffffff">
${header(church, p, base)}${inner}${footer(church, p, base)}
</table></td></tr></table></body></html>`;
  return { subject: title, html, text: plain(html) };
}

// ---------------- Pieces ----------------
const logoOk = (l?: string | null) => !!l && /^https:\/\//.test(l);
const initials = (name: string) => name.replace(/^the\s+/i, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
/** The church's logo, only if it uploaded one. With no logo there is no picture at all. */
const logo = (c: MessageChurch, size: number, ring: string) => logoOk(c.logo)
  ? `<img src="${esc(c.logo!)}" alt="${esc(c.name)}" width="${size}" height="${size}" style="display:block;width:${size}px;height:${size}px;border-radius:${Math.round(size / 3.5)}px;border:1px solid ${ring};background:#ffffff">`
  : "";
const button = (href: string, label: string, p: P, outline = false) =>
  `<a href="${esc(href)}" style="display:inline-block;font-family:${SANS};${outline ? `background:#ffffff;color:${p.strong};border:2px solid ${p.brand};padding:11px 22px` : `background:${p.brand};color:#ffffff;border:2px solid ${p.brand};padding:11px 24px`};border-radius:12px;font-size:15px;line-height:20px;font-weight:700;text-decoration:none">${esc(label)}</a>`;
const img = (src: string, w: number, h: number, alt = "", style = "") => `<img src="${esc(src)}" width="${w}" height="${h}" alt="${esc(alt)}" style="display:block;width:${w}px;height:${h}px;border:0;outline:none;${style}">`;

/** The header, the same on every designed email: logo (if any), name and address beside a geometric panel in the church's colours. */
function header(c: MessageChurch, p: P, base: string) {
  const where = [c.address, c.city, c.state].filter(Boolean).join(", ");
  const mark = logo(c, 52, p.line);
  return `<tr><td style="padding:0;background:#ffffff" bgcolor="#ffffff">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td class="px" valign="middle" style="padding:22px 12px 22px 36px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
${mark ? `<td valign="middle" width="52" style="width:52px;padding-right:14px">${mark}</td>` : ""}
<td valign="middle" style="font-family:${SANS}"><div style="font-size:19px;line-height:24px;font-weight:800;color:${p.ink};letter-spacing:-.2px">${esc(c.name)}</div>${where ? `<div style="font-size:13px;line-height:19px;color:${p.muted};margin-top:3px">${esc(where)}</div>` : ""}</td>
</tr></table></td>
<td class="hide-sm" width="230" valign="top" align="right" style="width:230px;padding:0;font-size:0;line-height:0">${img(artUrl(base, "head", c.color, c.accent), 230, 116)}</td>
</tr></table></td></tr>
<tr><td style="padding:0;font-size:0;line-height:0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td height="5" style="height:5px;background:${p.brand};font-size:0;line-height:0" bgcolor="${p.brand}">&nbsp;</td>
<td width="26%" height="5" style="width:26%;height:5px;background:${p.accent};font-size:0;line-height:0" bgcolor="${p.accent}">&nbsp;</td>
</tr></table></td></tr>`;
}

const SOCIAL: Record<string, { art: "ig" | "fb" | "yt" | "x"; name: string; url: string }> = {
  instagram: { art: "ig", name: "Instagram", url: "https://instagram.com/" }, facebook: { art: "fb", name: "Facebook", url: "https://facebook.com/" },
  youtube: { art: "yt", name: "YouTube", url: "https://youtube.com/@" }, x: { art: "x", name: "X", url: "https://x.com/" },
};
/** The footer, the same on every designed email: how to reach the church, its socials, its page, and Sent with Traqi. */
function footer(c: MessageChurch, p: P, base: string) {
  const where = [c.address, c.city, c.state].filter(Boolean).join(", ");
  const line = (icon: "pin" | "phone" | "mail", html: string) => `<tr><td valign="top" width="16" style="width:16px;padding:3px 10px 7px 0">${img(artUrl(base, icon, c.color, c.accent), 16, 16)}</td>
<td valign="top" style="padding:0 0 7px;font-family:${SANS};font-size:13.5px;line-height:21px;color:#ffffff">${html}</td></tr>`;
  const contacts = [where && line("pin", esc(where)),
    c.phone && line("phone", `<a href="tel:${esc(c.phone.replace(/[^\d+]/g, ""))}" style="color:#ffffff;text-decoration:none">${esc(c.phone)}</a>`),
    c.email && line("mail", `<a href="mailto:${esc(c.email)}" style="color:#ffffff;text-decoration:none">${esc(c.email)}</a>`)].filter(Boolean).join("");
  const socials = Object.entries(c.socials ?? {}).filter(([k, v]) => SOCIAL[k] && v && String(v).trim()).map(([k, v]) => {
    const s = SOCIAL[k], val = String(v).trim();
    return `<td style="padding:0 10px 0 0"><a href="${esc(/^https?:\/\//.test(val) ? val : s.url + val.replace(/^@/, ""))}" style="text-decoration:none">${img(artUrl(base, s.art, c.color, c.accent), 34, 34, s.name)}</a></td>`;
  }).join("");
  const onAccent = lum(p.accent) > 0.45 ? p.ink : "#ffffff";
  const mark = logo(c, 44, "#ffffff");
  return `<tr><td style="padding:0;background:${p.deep}" bgcolor="${p.deep}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td class="px" valign="top" style="padding:30px 12px 22px 36px;font-family:${SANS}">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
${mark ? `<td valign="middle" width="44" style="width:44px;padding-right:12px">${mark}</td>` : ""}
<td valign="middle" style="font-family:${SANS};font-size:17px;line-height:22px;font-weight:800;color:#ffffff">${esc(c.name)}</td></tr></table>
${contacts ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:16px">${contacts}</table>` : ""}
${socials ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:12px"><tr>${socials}</tr></table>` : ""}
${base ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:18px"><tr><td style="border-radius:999px;background:${p.accent}" bgcolor="${p.accent}"><a href="${esc(`${base}/${c.slug}`)}" style="display:inline-block;padding:9px 18px;font-family:${SANS};font-size:13px;line-height:18px;font-weight:700;color:${onAccent};text-decoration:none">Explore our church page &rarr;</a></td></tr></table>` : ""}
</td>
<td class="hide-sm" width="170" valign="top" align="right" style="width:170px;padding:0;font-size:0;line-height:0">${img(artUrl(base, "foot", c.color, c.accent), 170, 230)}</td>
</tr>
<tr><td colspan="2" class="px" style="padding:0 36px 20px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="border-top:1px solid ${mix(p.deep, "#ffffff", 0.16)};padding-top:14px">
<a href="https://traqi.church" style="text-decoration:none"><table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td valign="middle" style="font-family:${SANS};font-size:12px;line-height:16px;color:${p.tint2};padding-right:7px">Sent with</td>
<td valign="middle" width="16" style="width:16px;padding-right:6px">${img(`${base}/icon-192.png`, 16, 16, "Traqi", "border-radius:4px")}</td>
<td valign="middle" style="font-family:${SANS};font-size:12.5px;line-height:16px;font-weight:800;color:#ffffff">Traqi</td>
</tr></table></a></td></tr></table></td></tr>
</table></td></tr>`;
}

/** A Google Calendar link for an event (two hours long when no end is set). */
function calendarLink(e: MessageEvent, church: MessageChurch, link: string) {
  const f = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const start = new Date(e.start), end = e.end ? new Date(e.end) : new Date(start.getTime() + 2 * 36e5);
  if (Number.isNaN(start.getTime())) return null;
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(e.title)}&dates=${f(start)}/${f(end)}&details=${encodeURIComponent(`${church.name}. Details and registration: ${link}`)}&location=${encodeURIComponent(e.venue ?? "")}`;
}

/** Blank: the message as plain text, no header, footer, colours or styling. */
function blankEmail(title: string, raw: string): Email {
  const paras = raw.replace(/\r/g, "").trim().split(/\n\s*\n/).filter((x) => x.trim());
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#ffffff"><div style="padding:16px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:23px;color:#222222">
${paras.map((x) => `<p style="margin:0 0 15px">${links(esc(x.trim()), "color:#1a5fb4").replace(/\n/g, "<br>")}</p>`).join("\n")}
</div></body></html>`;
  return { subject: title, html, text: raw.trim() };
}

// ---------------- The email ----------------
/** One person's copy of a message, in the chosen design. The preview and the sent email both come from here. */
export function messageEmail(church: MessageChurch, base: string, a: MessageEmailInput, firstName: string): Email {
  const p = palette(church.color, church.accent);
  const d = a.design;
  // The subject is the email's subject line only; it is not repeated inside the email
  const title = personalise(a.title, firstName, church.name).trim() || church.name;
  const raw = personalise(a.body, firstName, church.name);
  if (d === "plain") return blankEmail(title, raw);
  const f = formatBody(raw, p, { serif: d === "letter" });
  const ev = d === "event" ? a.event : null;
  const evLink = ev ? `${base}/${church.slug}/${ev.slug}` : "";
  const cal = ev ? calendarLink(ev, church, evLink) : null;
  const label = (t: string) => `<div style="font-family:${SANS};font-size:11px;line-height:14px;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;color:${p.muted}">${t}</div>`;
  const value = (t: string) => `<div style="font-family:${SANS};font-size:15px;line-height:20px;font-weight:700;color:${p.ink};margin-top:4px">${t}</div>`;

  // Only the event invite (its date card and buttons) and the celebration (its card) have anything above the message
  const hero =
    d === "event" && ev ? `<tr><td class="px" style="background:${p.tint};padding:26px 36px 28px" bgcolor="${p.tint}">
<span style="display:inline-block;background:#ffffff;color:${p.strong};font-family:${SANS};font-size:11px;line-height:14px;font-weight:800;letter-spacing:1.6px;text-transform:uppercase;padding:6px 12px;border-radius:999px;border:1px solid ${p.tint2}">📅 Save the date</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px;background:#ffffff;border-radius:16px;border:1px solid ${p.tint2}" bgcolor="#ffffff"><tr>
<td class="stack" valign="top" style="padding:14px 16px;border-right:1px solid ${p.line}">${label("Date")}${value(watDate(ev.start))}</td>
<td class="stack" valign="top" style="padding:14px 16px;${ev.mode !== "virtual" && ev.venue ? `border-right:1px solid ${p.line}` : ""}">${label("Time")}${value(watTime(ev.start))}</td>
${ev.mode !== "virtual" && ev.venue ? `<td class="stack" valign="top" style="padding:14px 16px">${label("Where")}${value(esc(ev.venue))}</td>` : ""}
</tr></table>
<div style="margin-top:16px">${button(evLink, "Register free", p)}${cal ? `&nbsp;&nbsp;${button(cal, "Add to calendar", p, true)}` : ""}</div>
${ev.mode && ev.mode !== "physical" ? `<div style="font-family:${SANS};font-size:13px;line-height:18px;color:${p.soft};margin-top:12px">You can also join online.</div>` : ""}</td></tr>`
    : d === "celebration" ? `<tr><td class="px" style="background:${p.brand};background-image:linear-gradient(135deg,${p.brand} 0%,${p.accent} 100%);padding:34px 36px 32px;color:#ffffff;text-align:center" bgcolor="${p.brand}">
<div style="font-size:34px;line-height:40px;letter-spacing:6px">🎉✨🎊</div>
<div class="h1" style="font-family:${SANS};font-size:30px;line-height:36px;font-weight:800;margin-top:12px;color:#ffffff">Let's celebrate!</div>
<div style="font-family:${SANS};font-size:14px;line-height:20px;margin-top:6px;color:#ffffff">From all of us at ${esc(church.name)}</div></td></tr>`
    : "";

  // The greeting, as the sender wrote it (each design starts the message with one), always bold
  const greeting = f.greeting ? `<p style="margin:0 0 16px;font-family:${d === "letter" ? SERIF : SANS};font-size:${d === "letter" ? 20 : 18}px;line-height:28px;font-weight:${d === "letter" ? 700 : 800};color:${p.ink}">${esc(f.greeting)}</p>` : "";

  // The close, as the sender wrote it ("With love," then their name, then any more lines), set apart
  const [closeLine, closeName, ...more] = f.signoff ?? [];
  const close = closeLine ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:6px"><tr>
${closeName && d === "letter" ? `<td valign="middle" width="40" style="width:40px;padding-right:12px"><div style="width:40px;height:40px;line-height:40px;border-radius:20px;background:${p.tint};color:${p.strong};font-family:${SANS};font-weight:800;text-align:center;font-size:14px">${esc(initials(closeName))}</div></td>` : ""}
<td valign="middle"><div style="font-family:${d === "letter" ? SERIF : SANS};font-size:15px;line-height:22px;color:${p.muted};${d === "letter" ? "font-style:italic;" : ""}">${inline(closeLine, p)}</div>
${closeName ? `<div style="font-family:${d === "letter" ? SERIF : SANS};font-size:${d === "letter" ? 19 : 16}px;line-height:24px;font-weight:700;color:${p.ink}">${inline(closeName, p)}</div>` : ""}
${more.map((l) => `<div style="font-family:${SANS};font-size:13px;line-height:19px;color:${p.muted}">${inline(l, p)}</div>`).join("")}</td></tr></table>` : "";

  // The event invite's register button again under the message
  const after = d === "event" && ev ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 22px"><tr><td style="padding:18px 20px;border-radius:16px;background:${p.tint};text-align:center" bgcolor="${p.tint}">
<div style="font-family:${SANS};font-size:15px;line-height:20px;font-weight:700;color:${p.ink}">Will you be there?</div><div style="margin-top:12px">${button(evLink, "Yes, register me", p)}</div></td></tr></table>` : "";

  const content = d === "note"
    ? `<tr><td class="px" style="padding:32px 36px 32px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td width="4" style="width:4px;background:${p.brand}" bgcolor="${p.brand}"></td><td style="padding:2px 0 2px 22px">${greeting}${f.blocks.join("")}${close}</td></tr></table></td></tr>`
    : `<tr><td class="px" style="padding:32px 36px 34px">${greeting}${f.blocks.join("")}${after}${close}</td></tr>`;

  const preview = raw.replace(/\s+/g, " ").trim().slice(0, 110);
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light">
<title>${esc(title)}</title>
<style>@media (max-width:620px){.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:25px!important;line-height:31px!important}.hide-sm{display:none!important;width:0!important}.stack{display:block!important;width:auto!important;border-right:0!important;border-bottom:1px solid #e9e7f0}.wrap{padding:0!important}.card{border-radius:0!important}}</style></head>
<body style="margin:0;padding:0;background:${p.page}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${p.page}" bgcolor="${p.page}"><tr><td align="center" class="wrap" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="card" style="max-width:640px;background:#ffffff;border-radius:18px;overflow:hidden;font-family:${SANS};color:${p.ink}" bgcolor="#ffffff">
${header(church, p, base)}${hero}${content}${footer(church, p, base)}
</table></td></tr></table></body></html>`;
  return { subject: title, html, text: plain(html) };
}
