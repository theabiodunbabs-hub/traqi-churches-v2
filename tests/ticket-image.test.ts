import { describe, expect, it } from "vitest";
import { writeFileSync } from "node:fs";
import { ticketPng } from "@/lib/ticket-image";
import { ticketEmail } from "@/lib/email/designs";
import type { TicketRow } from "@/lib/ticket-lookup";
import type { ChurchEvent } from "@/lib/types";

const row = (over: Partial<TicketRow> = {}): TicketRow => ({
  id: "r1", churchId: "c1", churchName: "Heirs Church", churchSlug: "heirs", profile: { color: "#7c3aed" },
  event: { id: "e1", slug: "charisma26", title: "Charisma Conference 2026", start: "2026-12-20T09:00:00+01:00", end: "2026-12-20T13:00:00+01:00", venue: "Heirs Church Auditorium, Ikeja", mode: "physical", days: ["2026-12-20"] } as unknown as ChurchEvent & { slug: string },
  name: "Adéọlá Ṣẹ̀gun-Bámidélé", firstName: "Adéọlá", ticket: "CH26-00125", status: "confirmed", ...over,
});

describe("round 17: one ticket picture everywhere", () => {
  it("draws the ticket on the server as a PNG of the event page's size", async () => {
    const png = await ticketPng(row());
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect(png.readUInt32BE(16)).toBe(1600);
    expect(png.readUInt32BE(20)).toBe(700);
    if (process.env.TICKET_OUT) writeFileSync(process.env.TICKET_OUT, png);
  });
  it("is small enough as a JPEG for WhatsApp to preview it (under 300 KB)", async () => {
    const jpg = await ticketPng(row(), "jpeg");
    expect(jpg[0]).toBe(0xff); expect(jpg[1]).toBe(0xd8);
    expect(jpg.length).toBeLessThan(300_000);
    if (process.env.TICKET_OUT) writeFileSync(process.env.TICKET_OUT.replace(".png", ".jpg"), jpg);
  });
  it("puts the ticket picture and its own link in the email, with the code in text", () => {
    const m = ticketEmail({ name: "Heirs Church", slug: "heirs", color: "#7c3aed" }, "https://traqi.church",
      { title: "Charisma Conference 2026", start: "2026-12-20T09:00:00+01:00", slug: "charisma26" } as never, "Adéọlá", "CH26-00125",
      { link: "https://traqi.church/heirs/charisma26/ticket/CH26-00125?k=abc", image: "https://traqi.church/api/tickets/image?t=CH26-00125&k=abc" });
    expect(m.html).toContain("/api/tickets/image?t=CH26-00125");
    expect(m.html).toContain("Open your ticket");
    expect(m.text).toContain("CH26-00125");
  });
});
