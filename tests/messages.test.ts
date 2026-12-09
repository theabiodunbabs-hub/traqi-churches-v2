import { describe, expect, it } from "vitest";
import { cleanName, handleOk } from "@/lib/email/server";
import { EMAIL_DESIGNS, personalise, whatsappText, designStarter, isStarter } from "@/lib/email/templates";
import { messageEmail } from "@/lib/email/designs";

const church = { name: "The Heirs Church", slug: "heirs", color: "#7c3aed", logo: "https://x.supabase.co/logo.png" };

describe("round 16: the church's email address", () => {
  it("takes short lowercase addresses like heirs, and keeps back words like admin", () => {
    for (const h of ["heirs", "thescglobal", "rccg.lagos", "the-s-church", "a1"]) expect(handleOk(h), h).toBe(true);
    for (const h of ["admin", "support", "hello", "noreply", "Heirs", "-heirs", "heirs-", "h", "has space", "a@b", "x".repeat(41)]) expect(handleOk(h), h).toBe(false);
  });
  it("cleans a display name so it can't break the From line", () => {
    expect(cleanName('Pastor "Tunde" <Bello>\r\nBcc: x')).toBe("Pastor Tunde Bello Bcc: x");
    expect(cleanName("x".repeat(80))).toHaveLength(60);
  });
});

describe("round 16: message emails", () => {
  it("every design greets the person by name, in the church's colour, with the message", () => {
    for (const d of EMAIL_DESIGNS) {
      const m = messageEmail(church, "https://traqi.church", { title: "Hi {first_name}", body: "Dear {first_name}, welcome to {church_name}.", design: d.key, signedBy: "Pastor Tunde" }, "Ada");
      expect(m.subject).toBe("Hi Ada");
      if (d.key !== "plain") expect(m.html).toContain("#7c3aed");
      expect(m.html).toContain("Ada, welcome to The Heirs Church.");
      expect(m.text).toContain("welcome to The Heirs Church");
    }
  });
  it("never lets the message write HTML into the email", () => {
    const m = messageEmail(church, "https://traqi.church", { title: "<script>x</script>", body: "<img src=x onerror=alert(1)> & more", design: "bulletin" }, "<b>Ada</b>");
    expect(m.html).not.toContain("<script>");
    expect(m.html).not.toContain("<img src=x");
    expect(m.html).not.toContain("<b>Ada</b>");
    expect(m.html).toContain("&lt;img src=x onerror=alert(1)&gt; &amp; more");
  });
  it("shows the logo in the header and the footer only when the church uploaded one (https, as Gmail blocks the rest)", () => {
    expect(messageEmail(church, "", { title: "t", body: "b", design: "bulletin" }, "Ada").html.match(/logo\.png/g)).toHaveLength(2);
    expect(messageEmail({ ...church, logo: "data:image/png;base64,xx" }, "", { title: "t", body: "b", design: "bulletin" }, "Ada").html).not.toContain("data:image");
    // No logo: no picture and no initials in its place
    const none = messageEmail({ ...church, logo: null }, "", { title: "t", body: "b", design: "bulletin" }, "Ada").html;
    expect(none).not.toContain(`alt="The Heirs Church"`);
    expect(none).not.toContain(">HC<");
  });
  it("the footer ends with Sent with Traqi and its logo, with social icons as pictures in the church's colours", () => {
    const m = messageEmail({ ...church, accent: "#f59e0b", socials: { instagram: "heirs", youtube: "heirs" } }, "https://traqi.church", { title: "t", body: "b", design: "note" }, "Ada").html;
    expect(m).toContain("Sent with");
    expect(m).toContain("https://traqi.church/icon-192.png");
    expect(m).toContain("https://traqi.church/api/email/art/ig?c=7c3aed&amp;a=f59e0b");
    expect(m).toContain("https://traqi.church/api/email/art/yt?c=7c3aed&amp;a=f59e0b");
    expect(m).toContain("https://instagram.com/heirs");
    expect(m).not.toContain("Choose which emails you get");
    expect(m).not.toContain("Reply to this email to reach us");
  });
  it("Blank is the message alone: no header, footer, colours or Traqi line", () => {
    const m = messageEmail({ ...church, address: "12 Allen Avenue" }, "https://traqi.church", { title: "t", body: "Hello {first_name},\n\nSee www.heirs.church", design: "plain" }, "Ada");
    expect(m.html).toContain("Hello Ada,");
    expect(m.html).toContain(`href="https://www.heirs.church"`);
    for (const x of ["#7c3aed", "12 Allen Avenue", "Sent with", "api/email/art"]) expect(m.html).not.toContain(x);
  });
  it("fills in the name however the placeholder is written", () => {
    for (const ph of ["{first_name}", "{First Name}", "{firstname}", "{{first_name}}", "{ FIRST_NAME }", "{name}"]) expect(personalise(`Hello ${ph},`, "Ada", "Heirs")).toBe("Hello Ada,");
    expect(personalise("At {Church Name}", "Ada", "Heirs")).toBe("At Heirs");
  });
  it("an event invite has the date, the place and a Register button to the event page", () => {
    const m = messageEmail(church, "https://traqi.church", { title: "Rise", body: "Come!", design: "event", event: { title: "Rise", start: "2026-12-20T09:00:00Z", venue: "Main hall", mode: "physical", slug: "rise" } }, "Ada");
    expect(m.html).toContain("Main hall");
    expect(m.html).toContain("https://traqi.church/heirs/rise");
    expect(m.html).toContain("Register free");
  });
  it("every design starts with a greeting and a sign-off the sender can change, and the email shows them as written", () => {
    const o = { sender: "Pastor Tunde Bello", church: "The Heirs Church" };
    for (const d of EMAIL_DESIGNS) {
      const body = designStarter(d.key, o);
      expect(body).toMatch(/^(Hello|Hi|Dear) \{first_name\},/);
      expect(isStarter(body, o)).toBe(true);
      const html = messageEmail(church, "", { title: "t", body, design: d.key }, "Ada").html;
      expect(html).toMatch(/(Hello|Hi|Dear) Ada,/);
      expect(html).toContain(d.key === "celebration" ? "The Heirs Church" : "Pastor Tunde Bello");
      // Edited: the sender's own words win, nothing is added for them
      const own = messageEmail(church, "", { title: "t", body: "Good morning team,\n\nPlease come early.\n\nBlessings,\nSister Ada", design: d.key }, "Ada").html;
      expect(own).toContain("Good morning team,");
      expect(own).toContain("Sister Ada");
      expect(own).not.toContain("Pastor Tunde Bello");
      expect(own).not.toMatch(/(Hello|Dear) Ada,/);
    }
    expect(isStarter("My own words", o)).toBe(false);
  });
  it("does not repeat the subject inside the email, and the header carries the church's name and address", () => {
    const c = { ...church, address: "12 Allen Avenue", city: "Ikeja" };
    for (const d of EMAIL_DESIGNS) {
      const m = messageEmail(c, "", { title: "A very unusual subject line", body: "Hello,\n\nText.", design: d.key }, "Ada");
      expect(m.subject).toBe("A very unusual subject line");
      expect(m.html.replace(/<title>[\s\S]*?<\/title>/, "")).not.toContain("A very unusual subject line");
      if (d.key !== "plain") expect(m.html).toContain("12 Allen Avenue, Ikeja");
    }
  });
  it("WhatsApp gets the title in bold, then the message, with names filled in", () => {
    expect(whatsappText("Sunday", "Hello {first_name}, see you at {church_name}", "Ada", "Heirs")).toBe("*Sunday*\n\nHello Ada, see you at Heirs");
    expect(whatsappText("", "Hi", "Ada", "Heirs")).toBe("Hi");
    expect(personalise("Hi {first_name}", "", "Heirs")).toBe("Hi friend");
  });
});

describe("round 16: Resend's delivery reports", () => {
  it("are accepted only with a valid, recent signature", async () => {
    const { createHmac } = await import("node:crypto");
    const { webhookAllowed } = await import("@/lib/email/server");
    const key = Buffer.from("a-test-secret-of-some-length").toString("base64");
    process.env.RESEND_WEBHOOK_SECRET = `whsec_${key}`;
    const body = JSON.stringify({ type: "email.delivered", data: { email_id: "r1" } });
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = createHmac("sha256", Buffer.from(key, "base64")).update(`msg1.${ts}.${body}`).digest("base64");
    const h = (s: string, t = ts) => new Headers({ "svix-id": "msg1", "svix-timestamp": t, "svix-signature": s });
    expect(await webhookAllowed(h(`v1,${sig}`), body)).toBe(true);
    expect(await webhookAllowed(h(`v1,bad v1,${sig}`), body)).toBe(true);
    expect(await webhookAllowed(h(`v1,${sig}`), body + " ")).toBe(false);
    expect(await webhookAllowed(h("v1,AAAA"), body)).toBe(false);
    expect(await webhookAllowed(h(`v1,${sig}`, String(Number(ts) - 3600)), body)).toBe(false);
    delete process.env.RESEND_WEBHOOK_SECRET;
    expect(await webhookAllowed(h(`v1,${sig}`), body)).toBe(false);
  });
});
