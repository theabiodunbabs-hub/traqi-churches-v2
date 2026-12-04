/**
 * Group chat links (round 14): the church's official groups, each Connect group or niche, and each department.
 * A link is WhatsApp, Telegram or another platform (named by whoever adds it), shown with that platform's logo.
 */
export type ChatPlatform = "whatsapp" | "telegram" | "other";
export type ChatLink = { id: string; platform: ChatPlatform; url: string; /** e.g. "Heirs Church Official" or, for other, "Instagram" */ label?: string };

export const PLATFORMS: { key: ChatPlatform; name: string }[] = [
  { key: "whatsapp", name: "WhatsApp" },
  { key: "telegram", name: "Telegram" },
  { key: "other", name: "Other" },
];

/** Recognises the platform from the link itself. */
export function detectPlatform(url: string): ChatPlatform {
  const u = url.trim().toLowerCase();
  if (/(^|\/\/|\.)(chat\.whatsapp\.com|wa\.me|whatsapp\.com)(\/|$)/.test(u)) return "whatsapp";
  if (/(^|\/\/|\.)(t\.me|telegram\.me|telegram\.org)(\/|$)/.test(u)) return "telegram";
  return "other";
}

/** "chat.whatsapp.com/abc" becomes "https://chat.whatsapp.com/abc"; anything that isn't a web link gives undefined. */
export function cleanUrl(url: string): string | undefined {
  const t = url.trim();
  if (!t) return undefined;
  const full = /^https?:\/\//i.test(t) ? t : `https://${t}`;
  try { const u = new URL(full); return u.hostname.includes(".") ? u.toString() : undefined; } catch { return undefined; }
}

/** What the button says: the label, else "WhatsApp group" / "Telegram group" / the site's name. */
export function linkTitle(l: ChatLink): string {
  if (l.label?.trim()) return l.label.trim();
  if (l.platform === "whatsapp") return "WhatsApp group";
  if (l.platform === "telegram") return "Telegram group";
  try { return new URL(l.url).hostname.replace(/^www\./, ""); } catch { return "Group link"; }
}

/** The links to show, including an older single WhatsApp link saved before links could be several. */
export function allLinks(links?: ChatLink[], legacyWhatsapp?: string): ChatLink[] {
  const list = (links ?? []).filter((l) => l.url);
  const old = legacyWhatsapp?.trim();
  if (old && /^https?:/i.test(old) && !list.some((l) => l.url === old)) list.unshift({ id: "wa-legacy", platform: detectPlatform(old), url: old });
  return list;
}

/** The first WhatsApp link, kept in the older single field so Home's buttons keep working. */
export const firstWhatsapp = (links: ChatLink[]) => links.find((l) => l.platform === "whatsapp")?.url;
