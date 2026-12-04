"use client";

import { Link2, Plus, Trash2 } from "lucide-react";
import { PLATFORMS, cleanUrl, detectPlatform, linkTitle, type ChatLink, type ChatPlatform } from "@/lib/chat-links";
import { WhatsAppIcon } from "./care";
import { cx, inputCls } from "./ui";

export function TelegramIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden fill="currentColor">
      <path d="M9.78 18.65l.28-4.23 7.68-6.92c.34-.31-.07-.46-.52-.19L7.74 13.3 3.64 12c-.88-.25-.89-.86.2-1.3l15.97-6.16c.73-.33 1.43.18 1.15 1.3l-2.72 12.81c-.19.91-.74 1.13-1.5.71L12.6 16.3l-1.99 1.93c-.23.23-.42.42-.83.42z" />
    </svg>
  );
}

export function PlatformIcon({ platform, size = 16 }: { platform: ChatPlatform; size?: number }) {
  if (platform === "whatsapp") return <WhatsAppIcon size={size} />;
  if (platform === "telegram") return <TelegramIcon size={size} />;
  return <Link2 size={size} aria-hidden />;
}

const LOOK: Record<ChatPlatform, string> = {
  whatsapp: "bg-[#25d366] text-white",
  telegram: "bg-[#229ed9] text-white",
  other: "bg-surface text-ink ring-1 ring-line",
};

/** The chosen platform in the editor */
const PICKED: Record<ChatPlatform, string> = { whatsapp: "bg-[#25d366] text-white", telegram: "bg-[#229ed9] text-white", other: "bg-deep text-white" };

/** One button per link, in the platform's colour, with its logo. */
export function ChatLinkButtons({ links, small, className }: { links: ChatLink[]; small?: boolean; className?: string }) {
  if (!links.length) return null;
  return (
    <div className={cx("flex flex-wrap gap-2", className)}>
      {links.map((l) => (
        <a key={l.id + l.url} href={l.url} target="_blank" rel="noreferrer"
          className={cx("inline-flex max-w-full items-center gap-2 font-semibold", small ? "rounded-full px-3 py-1 text-[13px]" : "min-h-10 rounded-xl px-3.5 py-2 text-[14px]", LOOK[l.platform])}>
          <PlatformIcon platform={l.platform} size={small ? 14 : 16} /><span className="truncate">{linkTitle(l)}</span>
        </a>
      ))}
    </div>
  );
}

/** Links ready to save (full web addresses), or what to fix. */
export function readyLinks(list: ChatLink[]): { links: ChatLink[]; error?: string } {
  const out: ChatLink[] = [];
  for (const l of list) {
    if (!l.url.trim() && !l.label?.trim()) continue;
    const url = cleanUrl(l.url);
    if (!url) return { links: [], error: `Check the link${l.label ? ` for ${l.label}` : ""}: paste the full group link.` };
    const platform = detectPlatform(url);
    if (l.platform !== "other" && platform !== l.platform) return { links: [], error: `That isn't a ${l.platform === "whatsapp" ? "WhatsApp" : "Telegram"} link. Choose Other, or paste the group's own link.` };
    if (platform === "other" && !l.label?.trim()) return { links: [], error: "Name the platform for the Other link, e.g. Instagram." };
    out.push({ id: l.id, platform, url, label: l.label?.trim() || undefined });
  }
  return { links: out };
}

/** Add, change or remove links: choose WhatsApp, Telegram or Other (and name it), then paste the link. */
export function ChatLinksEditor({ value, onChange, labelHint }: { value: ChatLink[]; onChange: (v: ChatLink[]) => void; labelHint?: string }) {
  const set = (i: number, patch: Partial<ChatLink>) => onChange(value.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const add = () => onChange([...value, { id: `ln${Date.now().toString(36)}`, platform: "whatsapp", url: "" }]);
  return (
    <div className="space-y-3">
      {value.map((l, i) => (
        <div key={l.id} className="space-y-2 rounded-2xl bg-page p-3 ring-1 ring-line">
          <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Platform">
            {PLATFORMS.map((p) => (
              <button type="button" role="radio" aria-checked={l.platform === p.key} key={p.key} onClick={() => set(i, { platform: p.key })}
                className={cx("inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium ring-1", l.platform === p.key ? cx(PICKED[p.key], "ring-transparent") : "bg-surface ring-line")}>
                <PlatformIcon platform={p.key} size={14} /> {p.name}
              </button>
            ))}
            <button type="button" onClick={() => onChange(value.filter((_, j) => j !== i))} className="ml-auto inline-flex size-9 items-center justify-center rounded-full text-muted hover:text-alert" aria-label="Remove this link"><Trash2 size={15} /></button>
          </div>
          <input className={inputCls} value={l.label ?? ""} onChange={(e) => set(i, { label: e.target.value })}
            placeholder={l.platform === "other" ? "Name the platform, e.g. Instagram, Facebook" : labelHint ?? "Name (optional), e.g. Announcements"} aria-label="Name" />
          <input className={inputCls} inputMode="url" value={l.url} aria-label="Group link"
            // The link decides the platform once it's a whole link: an Instagram link is never shown as WhatsApp
            onChange={(e) => { const url = e.target.value; set(i, { url, ...(cleanUrl(url) ? { platform: detectPlatform(url) } : {}) }); }}
            placeholder={l.platform === "whatsapp" ? "https://chat.whatsapp.com/…" : l.platform === "telegram" ? "https://t.me/…" : "https://…"} />
        </div>
      ))}
      <button type="button" onClick={add} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-surface px-3.5 text-[14px] font-semibold text-brand ring-1 ring-line"><Plus size={15} /> Add a group link</button>
    </div>
  );
}
