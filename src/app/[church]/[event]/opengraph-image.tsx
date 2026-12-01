import { eventCard } from "@/lib/event-og";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Event";

/** The preview card WhatsApp and others show: the flyer if there is one, else the church's colours. */
export default async function Image({ params }: { params: Promise<{ church: string; event: string }> }) {
  const { church, event } = await params;
  return eventCard(church, event);
}
