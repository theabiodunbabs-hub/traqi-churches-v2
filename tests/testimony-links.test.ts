import { describe, expect, it } from "vitest";
import { seed, type SeedState } from "@/lib/seed";
import { accessFor } from "@/lib/access";
import { linkProgrammes, makesLinkFor, makesTestimonyLinks, testimonyLink, testimonyLinkMessage } from "@/lib/testimonies";

const plain = (s: SeedState) => s.people.find((p) => !p.isChild && !accessFor(s, p.id).isPastoral && !accessFor(s, p.id).isAdmin && !s.events.some((e) => e.committee?.headId === p.id || e.committee?.assistantId === p.id))!;

describe("testimony links", () => {
  it("builds the general and programme links", () => {
    expect(testimonyLink("Heirs", undefined, "https://x.church")).toBe("https://x.church/testify/heirs");
    expect(testimonyLink("heirs", "Rise-2026", "https://x.church")).toBe("https://x.church/testify/heirs?p=rise-2026");
    expect(testimonyLinkMessage("Heirs", "u", { title: "Rise" })).toContain("*Rise*");
    expect(testimonyLinkMessage("Heirs", "u")).toContain("Share your testimony");
  });
  it("lets the pastorate and the admin make any link", () => {
    const s: SeedState = structuredClone(seed);
    const pastor = s.people.find((p) => accessFor(s, p.id).isPastoral)!;
    const a = accessFor(s, pastor.id);
    expect(makesTestimonyLinks(s, a)).toBe(true);
    expect(linkProgrammes(s, a).length).toBe(s.events.filter((e) => e.status === "published").length);
  });
  it("lets a committee head or assistant make only their programme's link", () => {
    const s: SeedState = structuredClone(seed);
    const e = s.events.find((x) => x.status === "published")!;
    const other = s.events.find((x) => x.status === "published" && x.id !== e.id);
    const who = plain(s);
    expect(makesTestimonyLinks(s, accessFor(s, who.id))).toBe(false);
    e.committee = { ...(e.committee ?? { members: [] }), members: e.committee?.members ?? [], assistantId: who.id } as NonNullable<typeof e.committee>;
    const a = accessFor(s, who.id);
    expect(makesTestimonyLinks(s, a)).toBe(true);
    expect(linkProgrammes(s, a).map((x) => x.id)).toEqual([e.id]);
    expect(makesLinkFor(a, e)).toBe(true);
    if (other) expect(makesLinkFor(a, other)).toBe(false);
  });
});
