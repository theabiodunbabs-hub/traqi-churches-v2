"use client";

import { useState } from "react";
import { Check, Copy, Printer, Sparkle } from "lucide-react";
import { useStore } from "@/lib/store";
import { Button, Field, Sheet, cx, inputCls } from "./ui";
import { QR } from "./public";
import { WhatsAppIcon } from "./care";
import { copyText } from "@/lib/share";
import { shortDate } from "@/lib/format";
import { handlesTestimonies, linkProgrammes, testimonyLink, testimonyLinkMessage } from "@/lib/testimonies";
import type { ChurchEvent } from "@/lib/types";

/** The link, its WhatsApp message and a QR code, ready to share. */
export function TestimonyLinkCard({ event }: { event?: ChurchEvent }) {
  const { state } = useStore();
  const [copied, setCopied] = useState(false);
  const url = testimonyLink(state.church.slug, event?.slug);
  const msg = testimonyLinkMessage(state.church.name, url, event);
  const print = () => {
    const w = window.open("", "_blank", "width=600,height=800");
    const svg = document.getElementById("testimony-qr")?.innerHTML ?? "";
    if (!w) return;
    const esc = (x: string) => x.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
    w.document.write(`<!doctype html><title>Share your testimony</title><body style="font-family:system-ui,sans-serif;text-align:center;padding:48px">
      <h1 style="font-size:34px;margin:0">Share your testimony</h1>
      <p style="font-size:18px;color:#555">${esc(event ? event.title : state.church.name)}</p>
      <div style="width:320px;margin:24px auto">${svg}</div>
      <p style="font-size:15px">Scan with your phone camera, or visit<br><b>${esc(url.replace(/^https?:\/\//, ""))}</b></p>
      <script>setTimeout(()=>print(),300)</script></body>`);
    w.document.close();
  };
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 rounded-2xl bg-page p-2 pl-4 ring-1 ring-line">
        <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{url.replace(/^https?:\/\//, "")}</span>
        <Button onClick={() => { void copyText(url).then((ok) => { if (ok) { setCopied(true); setTimeout(() => setCopied(false), 1500); } }); }}>{copied ? <Check size={15} /> : <Copy size={15} />} {copied ? "Copied" : "Copy"}</Button>
      </div>
      <div className="whitespace-pre-line rounded-2xl bg-[#e7fbe9] p-4 text-[14px] text-[#14361f]">{msg}</div>
      <div className="flex flex-wrap gap-2">
        <a href={`https://wa.me/?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl bg-[#25d366] px-3.5 py-2 text-sm font-medium text-white"><WhatsAppIcon /> Share on WhatsApp</a>
        <Button onClick={print}><Printer size={15} /> Print the QR code</Button>
      </div>
      <div id="testimony-qr" className="mx-auto w-fit rounded-3xl bg-surface p-3 shadow-sm ring-1 ring-line"><QR value={url} size={170} /></div>
      <p className="text-[13px] text-ink-soft">
        {event ? `Testimonies that come through this link are counted as fruit of ${event.title}. ` : ""}
        Visitors are added as first-timers. Members can use it too; their phone number matches them to their record, but in the app they can also record a voice note.
      </p>
    </div>
  );
}

/** Make a testimony link: the church's general link (pastorate and admin) or one for a programme (also its committee head and assistant). */
export function TestimonyLinkSheet({ onClose }: { onClose: () => void }) {
  const { state, access } = useStore();
  const staff = !!access && handlesTestimonies(access);
  const progs = access ? linkProgrammes(state, access) : [];
  const [pick, setPick] = useState<string>(staff ? "" : progs[0]?.id ?? "");
  const event = progs.find((e) => e.id === pick);
  return (
    <Sheet open onClose={onClose} title="Testimony link">
      <div className="space-y-4">
        <Field label="What is the link for?">
          <div className="grid gap-2">
            {staff && (
              <button type="button" onClick={() => setPick("")} className={cx("flex items-center gap-2 rounded-2xl p-3 text-left text-[14px] ring-1", !pick ? "bg-brand-soft ring-brand" : "bg-page ring-line")}>
                <Sparkle size={16} className="text-brand" /> <span><b className="block">Any testimony</b><span className="text-[12.5px] text-ink-soft">For Sundays, the church page and WhatsApp groups</span></span>
              </button>
            )}
            {progs.length > 0 && (
              <select className={cx(inputCls, pick && "ring-2 ring-brand")} value={pick} onChange={(e) => setPick(e.target.value)} aria-label="A programme">
                {staff && <option value="">A programme…</option>}
                {progs.map((e) => <option key={e.id} value={e.id}>{e.title} · {shortDate(e.start.slice(0, 10))}</option>)}
              </select>
            )}
          </div>
        </Field>
        {(staff || event) ? <TestimonyLinkCard key={pick} event={event} /> : <p className="text-sm text-muted">There&apos;s no programme you lead yet.</p>}
      </div>
    </Sheet>
  );
}
