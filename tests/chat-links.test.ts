import { describe, expect, it } from "vitest";
import { allLinks, cleanUrl, detectPlatform, firstWhatsapp, linkTitle } from "@/lib/chat-links";
import { readyLinks } from "@/components/chat-links";

describe("group links", () => {
  it("recognises WhatsApp and Telegram from the link, anything else is Other", () => {
    expect(detectPlatform("https://chat.whatsapp.com/AbC123")).toBe("whatsapp");
    expect(detectPlatform("wa.me/2348031234567")).toBe("whatsapp");
    expect(detectPlatform("https://t.me/heirschurch")).toBe("telegram");
    expect(detectPlatform("https://telegram.me/x")).toBe("telegram");
    expect(detectPlatform("https://instagram.com/heirs")).toBe("other");
    expect(detectPlatform("https://notwhatsapp.com.evil.io/x")).toBe("other");
  });
  it("tidies links and refuses what isn't one", () => {
    expect(cleanUrl("chat.whatsapp.com/abc")).toBe("https://chat.whatsapp.com/abc");
    expect(cleanUrl("hello")).toBeUndefined();
    expect(cleanUrl("")).toBeUndefined();
  });
  it("names each button and keeps an older single WhatsApp link", () => {
    expect(linkTitle({ id: "a", platform: "telegram", url: "https://t.me/x" })).toBe("Telegram group");
    expect(linkTitle({ id: "a", platform: "other", url: "https://www.instagram.com/x", label: "Instagram" })).toBe("Instagram");
    const l = allLinks([{ id: "t", platform: "telegram", url: "https://t.me/x" }], "https://chat.whatsapp.com/old");
    expect(l.map((x) => x.platform)).toEqual(["whatsapp", "telegram"]);
    expect(firstWhatsapp(l)).toBe("https://chat.whatsapp.com/old");
    expect(allLinks(undefined, "08031234567")).toEqual([]);
  });
  it("asks for a name for Other, and a real link for each", () => {
    expect(readyLinks([{ id: "a", platform: "other", url: "https://instagram.com/x" }]).error).toMatch(/Name the platform/);
    expect(readyLinks([{ id: "a", platform: "whatsapp", url: "not a link" }]).error).toMatch(/Check the link/);
    expect(readyLinks([{ id: "a", platform: "whatsapp", url: "" }]).links).toEqual([]);
    expect(readyLinks([{ id: "a", platform: "whatsapp", url: "https://instagram.com/x" }]).error).toMatch(/isn't a WhatsApp link/);
    expect(readyLinks([{ id: "a", platform: "other", url: "https://chat.whatsapp.com/x" }]).links[0].platform).toBe("whatsapp");
    expect(readyLinks([{ id: "a", platform: "telegram", url: "t.me/x", label: " News " }]).links).toEqual([{ id: "a", platform: "telegram", url: "https://t.me/x", label: "News" }]);
  });
});
