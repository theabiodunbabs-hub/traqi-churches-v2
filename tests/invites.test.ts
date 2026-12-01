import { describe, expect, it } from "vitest";
import { seed, P, type SeedState } from "@/lib/seed";
import { inviteCodeFor, inviteSlug, withInviteCodes } from "@/lib/invite-code";
import { myInviteLink, officialLink, shareLinkFor, type SharePlace } from "@/lib/invite-link";
import { answerDemo, attribute, demoFeed, directKind, faceKey, faceOn, facePublic, inviteNorm, inviteSummary, nameScore, selfIds, setInviterDemo, shareAttribution } from "@/lib/invites";
import { intlPhone, phoneKey } from "@/lib/phone";
import { memberReturn } from "@/lib/event-join";
import { invitePath } from "@/lib/invite-link";
import { placeholderFor, QUESTION_LIBRARY } from "@/lib/events";
import { briefing } from "@/lib/event-mgmt";
import { notificationsFor } from "@/lib/domain";
import { registrationsSheet } from "@/lib/exports";
import { accessFor } from "@/lib/access";
import { landscapeColors, landscapePicture } from "@/lib/share-image";
import type { ChurchEvent, Person, Registration } from "@/lib/types";

const clone = (): SeedState => JSON.parse(JSON.stringify(seed));
const who = (id: string, firstName: string, lastName: string, more: Partial<Person> = {}) => ({ id, firstName, lastName, phone: "", inviteCode: undefined, ...more }) as Person;

describe("invite names", () => {
  it("follow the table: first name, then surname letters, then a number", () => {
    const people = withInviteCodes([["Tunde", "Adebayo"], ["Tunde", "Akinola"], ["Tunde", "Adeyemi"], ["Tunde", "Adewale"], ["Tunde", "Adebayo"]].map(([firstName, lastName]) => ({ firstName, lastName } as { firstName: string; lastName: string; inviteCode?: string })));
    expect(people.map((p) => p.inviteCode)).toEqual(["tunde", "tundea", "tundead", "tundeade", "tundeadeb"]);
    const taken = new Set(["tunde", "tundea", "tundead", "tundeade", "tundeadeb", "tundeadeba", "tundeadebay", "tundeadebayo"]);
    expect(inviteCodeFor("Tunde", "Adebayo", taken)).toBe("tundeadebayo2");
    expect(inviteCodeFor("Tunde", "Adebayo", new Set([...taken, "tundeadebayo2"]))).toBe("tundeadebayo3");
  });
  it("strip accents, spaces and punctuation", () => {
    expect(inviteSlug("Adébáyọ̀")).toBe("adebayo");
    expect(inviteCodeFor("Mary Jane", "O'Neil", new Set())).toBe("maryjane");
    expect(inviteCodeFor("Mary Jane", "O'Neil-Ojo", new Set(["maryjane", "maryjaneo"]))).toBe("maryjaneon");
    expect(inviteCodeFor("李", "王", new Set())).toBe("friend");
  });
  it("never use a reserved word", () => {
    expect(inviteCodeFor("Here", "Ojo", new Set())).toBe("hereo");
    expect(inviteCodeFor("Opengraph", "Image", new Set(["opengraph", "opengraphi", "opengraphim", "opengraphima", "opengraphimag"]))).toBe("opengraphimage2");
  });
  it("stay the same once given", () => {
    const [a] = withInviteCodes([{ firstName: "Ada", lastName: "Obi", inviteCode: "adaobi" }]);
    expect(a.inviteCode).toBe("adaobi");
  });
  it("are unique in the demo church, and everyone who signs in has one", () => {
    const codes = seed.people.map((p) => p.inviteCode).filter(Boolean);
    expect(new Set(codes).size).toBe(codes.length);
    Object.values(P).forEach((p) => expect(seed.people.find((x) => x.id === p.id)!.inviteCode).toBeTruthy());
  });
});

describe("which link is copied", () => {
  const base = { church: "heirs", event: "rise-2026", origin: "https://traqi.church" };
  it("anyone signed in, on Home, the event page or their ticket: their own", () => {
    for (const place of ["home", "event", "ticket", "register-other", "other"] as SharePlace[]) {
      expect(shareLinkFor({ ...base, place, myCode: "tunde" })).toBe("https://traqi.church/heirs/rise-2026/tunde");
      // Even when they came with someone else's link
      expect(shareLinkFor({ ...base, place, myCode: "tunde", cameWith: "ada" })).toBe("https://traqi.church/heirs/rise-2026/tunde");
    }
  });
  it("the management Share tab: the official link, with no name, whoever copies it", () => {
    expect(shareLinkFor({ ...base, place: "manage-share", myCode: "tunde", cameWith: "ada" })).toBe("https://traqi.church/heirs/rise-2026");
  });
  it("an editor anywhere else: their own", () => {
    expect(shareLinkFor({ ...base, place: "preview", myCode: "tunde" })).toBe("https://traqi.church/heirs/rise-2026/tunde");
  });
  it("not signed in: the link they came with", () => {
    expect(shareLinkFor({ ...base, place: "event", cameWith: "ada" })).toBe("https://traqi.church/heirs/rise-2026/ada");
    expect(shareLinkFor({ ...base, place: "ticket" })).toBe("https://traqi.church/heirs/rise-2026");
  });
  it("the official link is lower case, on the live address, never this page's", () => {
    expect(officialLink("Heirs", "Rise-2026")).toBe("https://traqi.church/heirs/rise-2026");
    expect(myInviteLink("heirs", "rise-2026", "TUNDE", "http://localhost:3000")).toBe("http://localhost:3000/heirs/rise-2026/tunde");
  });
  it("the invite name survives the trip to Google", () => {
    expect(memberReturn(invitePath("heirs", "rise-2026", "tunde"))).toBe("/heirs/rise-2026/tunde?member=1");
  });
});

describe("who invited them", () => {
  const people = [who("1", "Tunde", "Adebayo", { inviteCode: "tunde" }), who("2", "Ada", "Obi"), who("3", "Seyi", "Lawal", { inviteCode: "seyi" }), who("4", "Seyi", "Lawal"), who("5", "Gone", "Person", { inviteCode: "gone", removed: { reason: "Test", at: "" } })];
  it("credits the link's owner, but not yourself or someone removed", () => {
    expect(attribute(people, { code: "TUNDE" }, [])).toMatchObject({ invitedById: "1", invitedVia: "link", invitedByName: "Tunde Adebayo" });
    expect(attribute(people, { code: "tunde" }, ["1"])).toEqual({ inviteAsked: true });
    expect(attribute(people, { code: "gone" }, [])).toEqual({ inviteAsked: true });
  });
  it("credits an exact name at once: case, accents, order and spaces ignored, login or not", () => {
    for (const typed of ["Ada Obi", "obi ADA", "  Ádà   Ọbi ", "Obi, Ada"]) expect(attribute(people, { typed }, []), typed).toMatchObject({ invitedById: "2", invitedVia: "exact" });
    expect(attribute(people, { typed: "Ada Obi" }, ["2"])).toEqual({ inviteAsked: true });
  });
  it("asks the single closest name", () => {
    const f = attribute(people, { typed: "Adah Obi" }, []);
    expect(f.invitedById).toBeUndefined();
    expect(f.inviteAsk).toMatchObject({ personId: "2", name: "Ada Obi", typed: "Adah Obi", status: "waiting" });
    expect(attribute(people, { typed: "Adah Obi" }, ["2"])).toEqual({ inviteAsked: true });
  });
  it("is direct for a tie, nobody, or nothing typed", () => {
    expect(attribute(people, { typed: "Seyi Lawal" }, [])).toEqual({ inviteAsked: true, invitedByName: "Seyi Lawal" });
    expect(attribute(people, { typed: "Seyi Lawall" }, [])).toEqual({ inviteAsked: true, invitedByName: "Seyi Lawall" });
    expect(attribute(people, { typed: "Zebulon Quartz" }, [])).toEqual({ inviteAsked: true, invitedByName: "Zebulon Quartz" });
    expect(attribute(people, { typed: "   " }, [])).toEqual({ inviteAsked: true });
  });
  it("scores names the way the database does", () => {
    expect(nameScore("Ada Obi", "Adah Obi")).toBe(0.7);
    expect(nameScore("Tunde Adebayo", "Adebayo Tunde")).toBe(1);
    expect(inviteNorm("O'Neil-Ojo  Túndé")).toBe("ojo oneil tunde");
  });
  it("knows who is registering by account, phone or email, and shares an inviter with people registered together", () => {
    const s = clone();
    const p = s.people.find((x) => x.phone && x.id !== P.lead.id)!;
    expect(selfIds(s.people, { phone: p.phone.replace("+234 ", "0") }, undefined, "Nigeria")).toContain(p.id);
    const f = attribute(people, { code: "tunde" }, []);
    expect(shareAttribution(f, "9")).toEqual(f);
    expect(shareAttribution(f, "1")).toEqual({ inviteAsked: true });
  });
});

describe("answers and corrections", () => {
  const ask = { personId: "2", name: "Ada Obi", typed: "Adah Obi", status: "waiting" as const, at: "2026-11-01T10:00:00Z" };
  const reg = (id: string, more: Partial<Registration> = {}): Registration => ({ id, eventId: "e", name: `R ${id}`, phone: "", guests: 0, days: [], answers: {}, ticket: id, status: "confirmed", checkins: [], at: "2026-11-01T10:00:00Z", inviteAsked: true, ...more });
  const list = [reg("a", { inviteAsk: ask, invitedByName: "Adah Obi" }), reg("b", { byRegId: "a", inviteAsk: ask, invitedByName: "Adah Obi" }), reg("c", { inviteAsk: ask })];
  const me = { id: "2", firstName: "Ada", lastName: "Obi" };
  it("Yes credits everyone registered together; until then it's direct", () => {
    expect(directKind(list[0])).toBe("waiting");
    const out = answerDemo(list, "a", me, true);
    expect(out.map((r) => r.id)).toEqual(["a", "b"]);
    out.forEach((r) => expect(r).toMatchObject({ invitedById: "2", invitedVia: "confirmed", inviteAsk: { status: "yes" } }));
    expect(directKind(out[0])).toBeNull();
  });
  it("No stays direct, and it's asked only once, only of them", () => {
    const [r] = answerDemo(list, "c", me, false);
    expect(directKind(r)).toBe("no");
    expect(() => answerDemo([r], "c", me, true)).toThrow(/already answered/);
    expect(() => answerDemo(list, "a", { id: "9", firstName: "X", lastName: "Y" }, true)).toThrow(/isn't for you/);
  });
  it("editors can set or clear the inviter", () => {
    const r = setInviterDemo(list[0], me);
    expect(r).toMatchObject({ invitedById: "2", invitedVia: "manager", invitedByName: "Ada Obi" });
    expect(directKind(setInviterDemo(r))).toBe("unmatched");
    expect(() => setInviterDemo({ ...list[0], personId: "2" }, me)).toThrow(/own inviter/);
  });
  it("sorts direct registrations into their kinds", () => {
    expect(directKind(reg("x", { inviteAsked: undefined }))).toBe("before");
    expect(directKind(reg("x"))).toBe("blank");
    expect(directKind(reg("x", { walkIn: true }))).toBe("walkin");
    expect(directKind(reg("x", { invitedByName: "Sister Bisi" }))).toBe("unmatched");
    expect(directKind(reg("x", { walkIn: true, invitedByName: "Sister Bisi" }))).toBe("unmatched");
  });
});

describe("the demo church", () => {
  it("asks the member, tells them, and adds up for the committee and the download", () => {
    const s = clone();
    const feed = demoFeed(s, P.member.id);
    expect(feed.asks.length).toBeGreaterThan(0);
    const notes = notificationsFor(s, accessFor(s, P.member.id), s.people.find((p) => p.id === P.member.id)!);
    expect(notes.some((n) => /^You invited .* Yes or No\?$/.test(n.title))).toBe(true);
    const e = s.events.find((x) => x.id === "ev-youth")!;
    const sum = inviteSummary(s, e);
    expect(sum.invited + sum.directTotal).toBe(sum.total);
    expect(briefing(s, e).invites.top[0].n).toBeGreaterThan(1);
    expect(registrationsSheet(s, e).columns.map((c) => c.label)).toEqual(expect.arrayContaining(["Invited by", "How we know", "Name they typed"]));
  });
});

describe("phone numbers and placeholders", () => {
  it("get the country code of the church, and still match on the last 10 digits", () => {
    expect(intlPhone("0803 123 4567", "Nigeria")).toBe("+2348031234567");
    expect(intlPhone("+234 0803 123 4567", "Nigeria")).toBe("+2348031234567");
    expect(intlPhone("0244 123 456", "Ghana")).toBe("+233244123456");
    expect(intlPhone("+44 7911 123456", "Nigeria")).toBe("+447911123456");
    expect(phoneKey("08031234567")).toBe(phoneKey("+234 803 123 4567"));
  });
  it("every typed question has one", () => {
    QUESTION_LIBRARY.forEach((q) => expect(placeholderFor(q), q.label).toBeTruthy());
    expect(placeholderFor({ label: "Parent's number", type: "phone" })).toBe("+234 803 123 4567");
  });
});

describe("a member's picture", () => {
  it("is private until shared, for that event only; then public unless switched off", () => {
    const p = { photo: "x" };
    expect([faceOn(p), facePublic(p)]).toEqual([true, false]);
    expect([faceOn(p, true), facePublic(p, true)]).toEqual([true, true]);
    expect([faceOn(p, false), facePublic(p, false)]).toEqual([false, false]);
    expect([faceOn({}, true), facePublic({}, true)]).toEqual([false, false]);
    expect(faceKey("a", "e1")).not.toBe(faceKey("a", "e2"));
  });
  it("can be up to 10 MB", async () => {
    const { photoTooBig, uploadImage } = await import("@/lib/upload");
    expect(photoTooBig(10 * 1024 * 1024)).toBe(false);
    expect(photoTooBig(10 * 1024 * 1024 + 1)).toBe(true);
    const big = { name: "me.jpg", type: "image/jpeg", size: 12 * 1024 * 1024 } as File;
    await expect(uploadImage(big, "photo")).rejects.toThrow(/12\.0 MB. The most is 10 MB/);
  });
});

describe("the landscape invite", () => {
  const e = (more: Partial<ChurchEvent>) => ({ ...clone().events.find((x) => x.id === "ev-youth")!, flyer: undefined, gallery: [], page: undefined, ...more }) as ChurchEvent;
  it("uses the flyer, else the first picture or slide, else the words", () => {
    expect(landscapePicture(e({ flyer: "f.png" }))).toBe("f.png");
    expect(landscapePicture(e({ page: { media: { kind: "carousel", slides: ["s1", "s2"] } }, gallery: ["g"] }))).toBe("s1");
    expect(landscapePicture(e({ gallery: ["g"] }))).toBe("g");
    expect(landscapePicture(e({}))).toBeUndefined();
  });
  it("has three distinct themes", () => {
    const x = e({ template: "flyer" });
    const sets = (["cinematic", "editorial", "bold"] as const).map((l) => JSON.stringify(landscapeColors(x, l)));
    expect(new Set(sets).size).toBe(3);
  });
});
