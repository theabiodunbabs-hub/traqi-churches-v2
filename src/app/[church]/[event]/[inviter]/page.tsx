"use client";

import { useParams } from "next/navigation";
import { PublicEvent } from "@/components/public-event";

/** Someone's invite link: traqi.church/heirs/rise-2026/tunde (round 10). An unknown name shows the normal event page. */
export default function InviteLink() {
  const { church, event, inviter } = useParams<{ church: string; event: string; inviter: string }>();
  return <PublicEvent church={church} event={event} inviter={inviter} />;
}
