import type { Metadata } from "next";
import { TicketView } from "@/components/ticket-view";
import { publicEvent } from "@/lib/server-public";
import { ticketImageUrl, ticketKey } from "@/lib/ticket-key";
import { appUrl } from "@/lib/email/server";

type P = { params: Promise<{ church: string; event: string; code: string }>; searchParams: Promise<{ k?: string }> };

/** The link preview is the ticket itself, so WhatsApp shows the person their ticket in the chat. */
export async function generateMetadata({ params, searchParams }: P): Promise<Metadata> {
  const [{ church, event, code }, { k }] = await Promise.all([params, searchParams]);
  const d = await publicEvent(church, event).catch(() => null);
  const title = d?.event ? `Your ticket for ${d.event.title}` : "Your ticket";
  const description = d?.church ? `${decodeURIComponent(code).toUpperCase()} · ${d.church.name}. Show it at the door.` : "Show it at the door.";
  let image: string | undefined;
  // Only with the ticket's own key: a guessed ticket number shows nothing
  try { const t = decodeURIComponent(code); if (k && k === ticketKey(church, t)) image = ticketImageUrl(appUrl(), church, event, t); } catch { image = undefined; }
  return {
    title, description, robots: { index: false, follow: false },
    openGraph: { title, description, type: "website", ...(image ? { images: [{ url: image, width: 1600, height: 700, alt: title }] } : {}) },
    twitter: { card: "summary_large_image", title, description, ...(image ? { images: [image] } : {}) },
  };
}

/** One ticket's own page: traqi.church/heirs/charisma26/ticket/CH26-00125?k=… (from the email or WhatsApp). */
export default async function TicketPage({ params }: P) {
  const { church, event, code } = await params;
  return <TicketView church={church} event={event} code={decodeURIComponent(code).toUpperCase()} />;
}
