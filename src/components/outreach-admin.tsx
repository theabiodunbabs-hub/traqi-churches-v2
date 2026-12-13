"use client";

/** Round 17: the outreach's link for the team (code, QR, flyer QR) and its report. */
import QRCode from "qrcode";
import { Bus, Copy, Download, Pause, Play } from "lucide-react";
import { useStore } from "@/lib/store";
import { copyText } from "@/lib/share";
import { came, flyerLink, has, missed, needsList, outreachPath, outreachStats, regOf, teamQr, transportByArea, waLink } from "@/lib/outreach";
import { fullName, shortDate } from "@/lib/format";
import type { SheetSpec } from "@/lib/download";
import type { Outreach, OutreachContact } from "@/lib/types";
import { QR } from "./public";
import { WhatsAppIcon } from "./care";
import { DownloadButton } from "./download";
import { Button, Panel, Sheet, cx, toast } from "./ui";

const origin = () => (typeof window !== "undefined" ? location.origin : "https://traqi.church");
const bare = (u: string) => u.replace(/^https?:\/\//, "");

async function downloadQr(value: string, name: string) {
  const url = await QRCode.toDataURL(value, { width: 1200, margin: 2, errorCorrectionLevel: "M" });
  const a = Object.assign(document.createElement("a"), { href: url, download: `${name}.png` });
  a.click();
}

export function OutreachShare({ o, onClose, onPause }: { o: Outreach; onClose: () => void; onPause: (o: Outreach) => void }) {
  const { state } = useStore();
  const e = state.events.find((x) => x.id === o.eventId);
  /** The team's link carries the code, so nobody types it. The code is only asked when someone types the bare link. */
  const link = teamQr(origin(), outreachPath(state.church.slug, o, e), o);
  const qr = link;
  const flyer = e ? flyerLink(origin(), state.church.slug, e, o) : "";
  const msg = `${o.name}: tap this link, put your name and phone, and add everyone you meet (you don't need to be on Traqi): ${link}`;
  return (
    <Sheet open onClose={onClose} title={o.name}>
      <div className="space-y-5 text-center">
        <section>
          <p className="text-[14px] text-ink-soft">Send the link to the team or let them scan the QR. They go straight in and add each person they meet.</p>
          <div className="mx-auto mt-4 w-fit rounded-3xl bg-white p-3 ring-1 ring-line"><QR value={qr} size={210} /></div>
          <div className="mt-2 flex items-center gap-1 rounded-xl bg-page p-1.5 pl-3 ring-1 ring-line"><span className="flex-1 truncate text-left text-[13.5px] font-medium">{bare(link)}</span>
            <Button className="py-1.5" onClick={() => { void copyText(link, "Copy the link").then((ok) => ok && toast("Link copied")); }}><Copy size={14} /> Copy</Button></div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <a href={`https://wa.me/?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#25D366]/12 font-medium text-[#128c4a] ring-1 ring-[#25D366]/30"><WhatsAppIcon size={16} /> Send to the team</a>
            <Button onClick={() => onPause(o)}>{o.paused ? <><Play size={15} /> Open the link</> : <><Pause size={15} /> Pause the link</>}</Button>
          </div>
          <p className="mt-3 text-[13px] text-ink-soft">Code <b className="num tracking-[0.2em] text-ink">{o.code ?? "----"}</b>: only needed if someone types the link without it. Don&apos;t post this link publicly; use the flyer QR for that.</p>
          <p className="mt-1 text-[12.5px] text-muted">{o.paused ? "Paused: nobody can add people until you open it again." : `Works from ${shortDate(o.date)} minus a day to a day after.`}</p>
        </section>
        {e && (
          <section className="rounded-3xl bg-page p-4 ring-1 ring-line">
            <h3 className="font-display text-[17px] font-semibold">QR for printed flyers</h3>
            <p className="mt-1 text-[13.5px] text-ink-soft">People who decide later scan it and register themselves. They count for this outreach, not as Direct.</p>
            <div className="mx-auto mt-3 w-fit rounded-2xl bg-white p-2.5"><QR value={flyer} size={150} /></div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button onClick={() => void downloadQr(flyer, `${e.slug}-flyer-qr`)}><Download size={15} /> Download QR</Button>
              <Button onClick={() => { void copyText(flyer, "Copy the flyer link").then((ok) => ok && toast("Flyer link copied")); }}><Copy size={15} /> Copy link</Button>
            </div>
          </section>
        )}
      </div>
    </Sheet>
  );
}

export function OutreachReport({ o, onClose }: { o: Outreach; onClose: () => void }) {
  const { state } = useStore();
  const e = state.events.find((x) => x.id === o.eventId);
  const st = outreachStats(state, o);
  const needs = needsList(state, o);
  const rides = transportByArea(needs);
  const gone = missed(state, o);
  const cs = state.outreachContacts.filter((c) => c.outreachId === o.id);
  const believers = cs.filter((c) => has(c, "salvation"));
  const started = !!e && Date.parse(e.start) <= Date.now();
  const tile = (n: number, label: string, tone = "") => <div className="rounded-2xl bg-page px-3 py-3"><b className={cx("num block text-[24px] leading-none", tone)}>{n}</b><span className="mt-1 block text-[12.5px] text-muted">{label}</span></div>;
  const recName = (c: OutreachContact) => { const p = state.people.find((x) => x.id === c.byId); return p ? fullName(p) : c.by?.name ?? ""; };
  const sheets = (): SheetSpec[] => [
    { name: "People met", rows: [...cs].sort((a, b) => b.at.localeCompare(a.at)), columns: [
      { key: "name", label: "Name", value: (c: OutreachContact) => c.name, width: 24 }, { key: "phone", label: "Phone", value: (c: OutreachContact) => c.phone, width: 16 },
      { key: "wa", label: "WhatsApp", value: (c: OutreachContact) => c.whatsapp ?? c.phone, width: 16 }, { key: "email", label: "Email", value: (c: OutreachContact) => c.email ?? "", width: 24 },
      { key: "area", label: "Area", value: (c: OutreachContact) => c.area ?? "", width: 14 },
      { key: "open", label: "Open to", value: (c: OutreachContact) => (c.openTo ?? []).map((k) => ({ coming: "Coming", maybe: "Maybe", church: "Church", prayer: "Prayer", salvation: "Gave life to Christ" })[k]).join(", "), width: 26 },
      { key: "ticket", label: "Ticket", value: (c: OutreachContact) => c.ticket ?? "", width: 14 }, { key: "came", label: "Came", value: (c: OutreachContact) => (came(regOf(state, c)) ? "Yes" : "") },
      { key: "by", label: "Recorded by", value: recName, width: 22 }, { key: "at", label: "Met at", value: (c: OutreachContact) => c.at.slice(0, 16).replace("T", " "), width: 16 },
    ] } as SheetSpec,
    { name: "Needs", rows: needs, columns: [
      { key: "name", label: "Name", value: (r: (typeof needs)[number]) => r.name, width: 24 }, { key: "phone", label: "WhatsApp", value: (r: (typeof needs)[number]) => r.phone, width: 16 },
      { key: "transport", label: "Transport from", value: (r: (typeof needs)[number]) => r.transport ?? "", width: 20 }, { key: "children", label: "Children", value: (r: (typeof needs)[number]) => r.children || "" },
      { key: "childcare", label: "Childcare", value: (r: (typeof needs)[number]) => (r.childcare ? "Yes" : "") }, { key: "reminders", label: "Reminders", value: (r: (typeof needs)[number]) => (r.reminders ? "Yes" : "") },
      { key: "other", label: "Something else", value: (r: (typeof needs)[number]) => r.other ?? "", width: 30 },
    ] } as SheetSpec,
  ];
  return (
    <Sheet open onClose={onClose} title={o.name} wide>
      <div className="space-y-5">
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {tile(st.reached, "Reached")}
          {e && tile(st.registered, "Registered", "text-brand")}
          {e && tile(st.maybe, "Maybe")}
          {e && tile(started ? st.came : 0, started ? "Came" : "Came (after it starts)", "text-good")}
          {tile(st.church, "Visiting the church")}
          {tile(st.salvation, "Gave their life to Christ")}
          {tile(st.prayer, "Prayer")}
          {tile(st.notInterested, "Not interested")}
        </div>
        {st.flyer > 0 && <p className="text-[13.5px] text-ink-soft"><b className="num">{st.flyer}</b> of the registrations came from the flyer QR.</p>}

        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="By area">
            <Rows rows={st.areas} came={started} />
          </Panel>
          <Panel title="By worker">
            <Rows rows={st.recorders} came={started} />
          </Panel>
        </div>

        {e && (
          <Panel title={<span className="flex items-center gap-2"><Bus size={17} className="text-brand" /> What would help them come</span>}>
            {needs.length === 0 ? <p className="text-[14px] text-muted">Nobody has asked for help yet.</p> : (
              <>
                {rides.length > 0 && <div className="mb-3 flex flex-wrap gap-2">{rides.map(([a, n]) => <span key={a} className="rounded-full bg-brand-soft px-3 py-1 text-[13px] font-medium text-brand">{n} need transport from {a}</span>)}</div>}
                <p className="text-[13.5px] text-ink-soft">{needs.filter((n) => n.childcare).length} need childcare · {needs.reduce((x, n) => x + n.children, 0)} children coming · {needs.filter((n) => n.reminders).length} want reminders · {needs.filter((n) => n.other).length} asked for something else</p>
              </>
            )}
          </Panel>
        )}

        {believers.length > 0 && (
          <Panel title={`New believers (${believers.length})`}>
            <p className="mb-2 text-[13.5px] text-ink-soft">They gave their life to Christ at this outreach. Each has one person from the follow-up team.</p>
            <ul className="divide-y divide-line">{believers.map((c) => {
              const fu = state.people.find((p) => p.id === c.assigneeId);
              return (
                <li key={c.id} className="flex items-center gap-3 py-2">
                  <span className="min-w-0 flex-1"><span className="block truncate text-[14.5px]">{c.name}</span>
                    <span className="block truncate text-[12.5px] text-muted">{fu ? `Follow-up: ${fullName(fu)}` : "Nobody assigned yet"}{c.area ? ` · ${c.area}` : ""}</span></span>
                  <a href={waLink(c.whatsapp ?? c.phone, `Hello ${c.firstName ?? c.name.split(" ")[0]}, it was a joy meeting you! Welcome to the family of God. ${state.church.name} would love to walk with you.`)} target="_blank" rel="noreferrer"
                    className="flex size-10 items-center justify-center rounded-xl bg-[#25D366]/12 text-[#128c4a] ring-1 ring-[#25D366]/30" aria-label={`WhatsApp ${c.name}`}><WhatsAppIcon size={16} /></a>
                </li>
              );
            })}</ul>
          </Panel>
        )}

        {gone.length > 0 && (
          <Panel title={`Registered but didn't come (${gone.length})`}>
            <p className="mb-2 text-[13.5px] text-ink-soft">Send each a short message: we missed you, and here are our service times.</p>
            <ul className="divide-y divide-line">{gone.slice(0, 50).map((r) => (
              <li key={r.id} className="flex items-center gap-3 py-2"><span className="min-w-0 flex-1 truncate text-[14.5px]">{r.name}</span>
                <a href={waLink(r.phone, `Hello ${r.name.split(" ")[0]}, we missed you at ${e!.title}! We'd still love to see you. Join us this Sunday at ${state.church.name}.`)} target="_blank" rel="noreferrer"
                  className="flex size-10 items-center justify-center rounded-xl bg-[#25D366]/12 text-[#128c4a] ring-1 ring-[#25D366]/30" aria-label={`WhatsApp ${r.name}`}><WhatsAppIcon size={16} /></a></li>
            ))}</ul>
          </Panel>
        )}
        <div className="flex justify-end"><DownloadButton what={`${o.name} report`} label="Download (Excel or CSV)" sheets={sheets} /></div>
        {cs.some((c) => has(c, "coming")) && !e && <p className="text-[12.5px] text-muted">This outreach has no event, so nobody was registered.</p>}
      </div>
    </Sheet>
  );
}

function Rows({ rows, came: show }: { rows: { name: string; met: number; coming: number; came: number }[]; came: boolean }) {
  if (!rows.length) return <p className="text-[14px] text-muted">Nobody yet.</p>;
  const top = Math.max(1, ...rows.map((r) => r.met));
  return (
    <ul className="space-y-2.5">{rows.slice(0, 12).map((r) => (
      <li key={r.name}><div className="mb-1 flex justify-between gap-2 text-[13.5px]"><span className="truncate">{r.name}</span><span className="num shrink-0">{r.met} met · {r.coming} coming{show ? ` · ${r.came} came` : ""}</span></div>
        <div className="h-2 rounded-full bg-page"><div className="h-full rounded-full bg-brand" style={{ width: `${(r.met / top) * 100}%` }} /></div></li>
    ))}</ul>
  );
}
