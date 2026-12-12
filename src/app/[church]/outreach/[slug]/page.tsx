"use client";

import { useParams } from "next/navigation";
import { OutreachLink } from "@/components/outreach-link";

/** An outreach with no event: traqi.church/heirs/outreach/ojota-market (round 17). */
export default function NamedOutreach() {
  const { church, slug } = useParams<{ church: string; slug: string }>();
  return <OutreachLink church={church} slug={slug} />;
}
