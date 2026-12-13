import { describe, expect, it } from "vitest";
import { seed, P, type SeedState } from "@/lib/seed";
import { capture, checkEntry, flyerLink, linkOpen, missed, myPeople, needsList, outreachPath, outreachStats, remindTomorrow, shortTitle, teamQr, transportByArea, type Entry } from "@/lib/outreach";
import { leaderboard } from "@/lib/invite-challenge";
import { contactPool } from "@/components/outreach";
import type { Outreach } from "@/lib/types";

const clone = (): SeedState => JSON.parse(JSON.stringify(seed));
const today = () => new Date(Date.now() + 36e5).toISOString().slice(0, 10);
let n = 0;
const entry = (more: Partial<Entry> = {}): Entry => ({ id: `t${++n}`, openTo: ["coming"], firstName: "Tunde", lastName: `Bello${n}`, phone: `0812${String(n).padStart(7, "0")}`, consent: true, ...more });
const rise = (s: SeedState) => s.outreaches.find((o) => o.id === "or-rise")!;
const vol = { volunteerId: "v1", name: "Grace Adeyemi", phone: "+2348099990001" };
/** Save into the state the way the app does. */
function save(s: SeedState, o: Outreach, x: Entry, by = vol as typeof vol & { personId?: string }) {
  const w = capture(s, o, by, x, { contact: x.id, reg: `rg-${x.id}` }, contactPool);
  if (w.outreach) s.outreaches = s.outreaches.map((y) => (y.id === o.id ? w.outreach! : y));
  if (w.registration) s.registrations.push(w.registration);
  if (w.contact) s.outreachContacts = s.outreachContacts.some((y) => y.id === w.contact!.id) ? s.outreachContacts.map((y) => (y.id === w.contact!.id ? w.contact! : y)) : [...s.outreachContacts, w.contact];
  if (w.prayer) s.prayers = s.prayers.some((y) => y.id === w.prayer!.id) ? s.prayers.map((y) => (y.id === w.prayer!.id ? w.prayer! : y)) : [...s.prayers, w.prayer];
  return w;
}

describe("the outreach link", () => {
  it("reads as church, event, outreach; the team QR carries the code; the flyer QR tags the event page", () => {
    const s = clone(); const o = rise(s); const e = s.events.find((x) => x.id === o.eventId)!;
    expect(outreachPath("heirs", o, e)).toBe("/heirs/rise-2026/outreach");
    expect(teamQr("https://traqi.church", "/heirs/rise-2026/outreach", o)).toBe("https://traqi.church/heirs/rise-2026/outreach?c=2026");
    expect(flyerLink("https://traqi.church", "heirs", e, o)).toBe("https://traqi.church/heirs/rise-2026?from=or-rise");
    expect(outreachPath("heirs", { ...o, eventId: undefined, slug: "ojota-market" })).toBe("/heirs/outreach/ojota-market");
  });
  it("opens the day before to the day after, unless paused", () => {
    const o = { ...rise(clone()), date: "2026-12-19" };
    expect(linkOpen(o, "2026-12-17")).toBe(false);
    expect(linkOpen(o, "2026-12-18")).toBe(true);
    expect(linkOpen(o, "2026-12-20")).toBe(true);
    expect(linkOpen(o, "2026-12-21")).toBe(false);
    expect(linkOpen({ ...o, paused: true }, "2026-12-19")).toBe(false);
  });
  it("short event names fit a chip", () => {
    expect(shortTitle("Charisma Conference 2026")).toBe("Charisma");
    expect(shortTitle("Rise: Youth Conference 2026")).toBe("Rise");
  });
});

describe("the capture card", () => {
  it("only asks what's needed, and says what's missing", () => {
    expect(checkEntry({ id: "x", openTo: ["none"] })).toBeNull();
    expect(checkEntry(entry({ openTo: [] }))).toMatch(/at least one/);
    expect(checkEntry(entry({ consent: false }))).toMatch(/tick the box/);
    expect(checkEntry(entry({ phone: "0803" }))).toMatch(/phone/);
    expect(checkEntry(entry({ whatsapp: "123" }))).toMatch(/WhatsApp/);
    expect(checkEntry(entry({ email: "nope" }))).toMatch(/email/);
    expect(checkEntry(entry({ openTo: ["coming", "maybe"] }))).toMatch(/not both/);
    expect(checkEntry(entry())).toBeNull();
  });
  it("Coming registers them with a ticket tagged to the outreach; WhatsApp defaults to the phone", () => {
    const s = clone(); const o = rise(s);
    const w = save(s, o, entry({ email: "Tunde@Mail.com", help: { transport: "Ikeja" }, children: 2 }));
    expect(w.result).toMatchObject({ kind: "saved", email: "tunde@mail.com" });
    expect(w.registration).toMatchObject({ source: "outreach", outreachId: "or-rise", recordedByName: "Grace Adeyemi", status: "confirmed" });
    expect(w.registration!.ticket).toMatch(/^RI26-/);
    expect(w.registration!.altPhone).toBeUndefined();
    expect(w.contact).toMatchObject({ followUp: "registrar", children: 2, help: { transport: "Ikeja" }, by: { name: "Grace Adeyemi" } });
    expect(w.contact!.assigneeId).toBeUndefined();
  });
  it("a different WhatsApp number becomes the registration's main number, the phone its call number", () => {
    const s = clone();
    const w = save(s, rise(s), entry({ phone: "08031112222", whatsapp: "08123334444" }));
    expect(w.registration).toMatchObject({ phone: "+2348123334444", altPhone: "+2348031112222" });
  });
  it("sending twice saves once; meeting the same phone again joins the first record; registered people keep their ticket", () => {
    const s = clone(); const o = rise(s);
    const x = entry();
    save(s, o, x);
    expect(save(s, o, x).result).toMatchObject({ again: true });
    const again = save(s, o, entry({ id: "other", phone: x.phone, openTo: ["church"] }));
    expect(again.result).toMatchObject({ again: true });
    expect(s.outreachContacts.find((c) => c.id === x.id)!.openTo!.sort()).toEqual(["church", "coming"]);
    const reg = s.registrations.find((r) => r.eventId === "ev-youth" && !r.outreachId)!;
    const w = save(s, o, entry({ phone: reg.phone }));
    expect(w.result).toMatchObject({ already: true, ticket: reg.ticket });
    expect(w.registration).toBeUndefined();
  });
  it("church or salvation go to the follow-up team; prayer to the prayer team; Not interested only counts", () => {
    const s = clone(); const o = rise(s);
    const w = save(s, o, entry({ openTo: ["church", "salvation"] }));
    expect(w.contact!.assigneeId).toBeTruthy();
    expect(w.contact!.followUp).toBeUndefined();
    const before = o.reached ?? 0;
    const c = save(s, o, { id: "ni", openTo: ["none"] });
    expect(c.result.kind).toBe("counted");
    expect(c.outreach!.reached).toBe(before + 1);
    expect(c.contact).toBeUndefined();
  });
  it("at most 40 people in 10 minutes from one phone, not counting people added with someone", () => {
    const s = clone(); const o = rise(s);
    for (let i = 0; i < 40; i++) save(s, o, entry({ openTo: ["church"] }));
    expect(() => save(s, o, entry({ openTo: ["church"] }))).toThrow(/40 people/);
    expect(save(s, o, entry({ openTo: ["church"], withId: "t1" })).result.kind).toBe("saved");
  });
  it("a closed link refuses", () => {
    const s = clone();
    expect(() => save(s, { ...rise(s), paused: true }, entry())).toThrow(/closed/);
  });
});

describe("what the outreach did", () => {
  it("counts by choice, area and worker, with the flyer", () => {
    const s = clone(); const st = outreachStats(s, rise(s));
    expect(st.reached).toBe(7 + 14);
    expect(st.coming).toBe(4);
    expect(st.registered).toBe(5);
    expect(st.flyer).toBe(1);
    expect(st.salvation).toBe(1);
    expect(st.areas.map((a) => a.name)).toEqual(expect.arrayContaining(["Ikeja", "Ogba", "Agege"]));
    expect(st.recorders.some((r) => r.name === "Tolu Bamidele")).toBe(true);
  });
  it("lists what would help people come, transport by pick-up area", () => {
    const s = clone(); const rows = needsList(s, rise(s));
    expect(rows.length).toBe(3);
    expect(transportByArea(rows)).toEqual(expect.arrayContaining([["Ikeja under bridge", 1], ["Ogba bus stop", 1]]));
  });
  it("after the event: who registered and didn't come", () => {
    const s = clone(); const o = rise(s);
    expect(missed(s, o)).toEqual([]);
    s.events = s.events.map((e) => (e.id === o.eventId ? { ...e, end: new Date(Date.now() - 864e5).toISOString() } : e));
    const r = s.registrations.find((x) => x.id === "rg-rise1")!; r.checkins = [today()];
    const gone = missed(s, o);
    expect(gone.some((x) => x.id === "rg-rise1")).toBe(false);
    expect(gone.length).toBe(4);
  });
  it("the registrar's people, and the reminder the day before", () => {
    const s = clone();
    expect(myPeople(s, P.worker.id).length).toBeGreaterThan(0);
    expect(remindTomorrow(s, P.worker.id)).toEqual([]);
    const tomorrow = new Date(Date.now() + 36e5 + 864e5).toISOString().slice(0, 10);
    s.events = s.events.map((e) => (e.id === "ev-youth" ? { ...e, start: `${tomorrow}T10:00:00+01:00` } : e));
    expect(remindTomorrow(s, P.worker.id).length).toBe(myPeople(s, P.worker.id).length);
  });
});

describe("the invite challenge board", () => {
  it("the outreach and Direct invite are lines, not ranked; people are ranked among themselves", () => {
    const s = clone(); const c = s.eventChallenges.find((x) => x.id === "ec3")!;
    const b = leaderboard(s, c);
    const line = b.rows.find((r) => r.outreach)!;
    expect(line).toMatchObject({ name: "Rise outreach, Ikeja", registered: 5 });
    expect(line.rank).toBeUndefined();
    expect(b.rows.find((r) => r.direct)?.rank).toBeUndefined();
    expect(b.rows.filter((r) => r.rank).every((r) => !r.outreach && !r.direct)).toBe(true);
    expect(b.rows.findIndex((r) => !r.rank)).toBe(b.rows.filter((r) => r.rank).length);
  });
  it("with the setting on, members who recorded them get the credit; volunteers' entries stay on the line", () => {
    const s = clone(); const c = { ...s.eventChallenges.find((x) => x.id === "ec3")!, outreachCounts: true };
    const b = leaderboard(s, c);
    expect(b.rows.find((r) => r.outreach)).toMatchObject({ registered: 1 });
    expect(b.rows.find((r) => r.rank && r.registered >= 3 && r.name.startsWith(P.worker.firstName))).toBeTruthy();
  });
});

describe("round 17: areas typed by workers", () => {
  it("groups the same area however it was typed", () => {
    const s = clone(); const o = rise(s);
    const base = s.outreachContacts.find((c) => c.outreachId === o.id)!;
    s.outreachContacts.push({ ...base, id: "oc-t1", area: "ogba " }, { ...base, id: "oc-t2", area: "OGBA" }, { ...base, id: "oc-t3", area: undefined });
    const st = outreachStats(s, o);
    expect(st.areas.filter((a) => a.name.toLowerCase() === "ogba")).toHaveLength(1);
    expect(st.areas.some((a) => a.name === "Area not given")).toBe(true);
  });
});

describe("celebration photo links", () => {
  it("are long enough for the database (it refuses codes under 20 characters)", async () => {
    const { photoToken: token } = await import("@/lib/cards");
    for (let i = 0; i < 20; i++) expect(token().length).toBeGreaterThanOrEqual(20);
  });
});

describe("round 18: the form follows the conversation", () => {
  it("Coming + Prayer + Gave their life to Christ: registered, one follow-up caller, the prayer on the Prayer page", () => {
    const s = clone(); const o = rise(s);
    const w = save(s, o, entry({ id: "r18a", openTo: ["coming", "prayer", "salvation"], prayerPoint: "For a new job", phone: "08131110001" }));
    expect(w.result).toMatchObject({ kind: "saved" });
    expect(w.registration?.ticket).toBeTruthy();
    expect(w.contact?.assigneeId).toBeTruthy();
    expect(w.contact?.followUp).toBeUndefined();
    expect(s.prayers.find((p) => p.contactId === "r18a")).toMatchObject({ body: "For a new job", from: { outreach: o.name, by: "Grace Adeyemi" } });
  });
  it("met again saying Coming: registered now, on the same record", () => {
    const s = clone(); const o = rise(s);
    save(s, o, entry({ id: "r18b", openTo: ["church"], phone: "08131110002" }));
    const w = save(s, o, entry({ id: "r18c", openTo: ["coming"], phone: "0813 111 0002", email: "a@b.com" }));
    expect(w.result).toMatchObject({ kind: "saved", again: true });
    expect(w.registration?.contactId).toBe("r18b");
    const c = s.outreachContacts.find((x) => x.id === "r18b")!;
    expect(c.openTo?.sort()).toEqual(["church", "coming"]);
    expect(c.ticket).toBe(w.registration?.ticket);
    expect(s.outreachContacts.some((x) => x.id === "r18c")).toBe(false);
  });
});
