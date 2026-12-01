import type { Metadata } from "next";
import { eventDateLine, publicEvent, publicInviter } from "@/lib/server-public";

/** The preview people see on WhatsApp for someone's invite link: "Tunde Adebayo is inviting you to Rise 2026". */
export async function generateMetadata({ params }: { params: Promise<{ church: string; event: string; inviter: string }> }): Promise<Metadata> {
  const { church, event, inviter } = await params;
  const [d, by] = await Promise.all([publicEvent(church, event), publicInviter(church, event, inviter)]);
  if (!d?.event || !by) return {};
  const e = d.event;
  const title = `${by.name} is inviting you to ${e.title}`;
  const description = [e.theme || e.tagline, eventDateLine(e.days), e.mode === "virtual" ? "Online" : e.venue, "Register free"].filter(Boolean).join(" · ");
  return { title, description, openGraph: { title, description, siteName: d.church.name, type: "website" }, twitter: { card: "summary_large_image", title, description } };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
