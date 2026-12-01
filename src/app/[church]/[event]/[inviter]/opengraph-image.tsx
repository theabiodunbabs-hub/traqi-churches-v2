import { eventCard } from "@/lib/event-og";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Invitation";

/** The preview card for someone's invite link, with their picture when they share it. */
export default async function Image({ params }: { params: Promise<{ church: string; event: string; inviter: string }> }) {
  const { church, event, inviter } = await params;
  return eventCard(church, event, inviter);
}
