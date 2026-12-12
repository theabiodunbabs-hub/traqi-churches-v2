"use client";

import { useParams } from "next/navigation";
import { OutreachLink } from "@/components/outreach-link";

/** The outreach link for an event: traqi.church/heirs/charisma26/outreach (round 17). */
export default function EventOutreach() {
  const { church, event } = useParams<{ church: string; event: string }>();
  return <OutreachLink church={church} event={event} />;
}
