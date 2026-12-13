import type { DB } from "@/lib/email/server";
import type { ChurchEvent } from "@/lib/types";

export type TicketRow = { id: string; churchId: string; churchName: string; churchSlug: string; profile: Record<string, unknown>; event: ChurchEvent & { slug: string };
  name: string; firstName: string; email?: string; ticket: string; status: string; category?: string; at?: string; contactId?: string };

/** One registration by its ticket code, with its church and event (server only). */
export async function findTicket(db: DB, church: string, event: string, ticket: string): Promise<TicketRow | null> {
  const { data: c } = await db.from("churches").select("id, name, slug, profile").eq("slug", church.toLowerCase()).maybeSingle();
  if (!c) return null;
  const { data: e } = await db.from("events").select("id, slug, data").eq("church_id", c.id).eq("slug", event.toLowerCase()).maybeSingle();
  if (!e) return null;
  const { data: r } = await db.from("registrations").select("id, data").eq("church_id", c.id).eq("event_id", e.id).eq("data->>ticket", ticket.toUpperCase()).maybeSingle();
  if (!r) return null;
  const d = (r.data ?? {}) as Record<string, string | undefined>;
  return {
    id: r.id as string, churchId: c.id as string, churchName: c.name as string, churchSlug: c.slug as string, profile: (c.profile ?? {}) as Record<string, unknown>,
    event: { ...(e.data as ChurchEvent), id: e.id as string, slug: e.slug as string },
    name: d.name ?? "", firstName: d.firstName || (d.name ?? "").split(" ")[0], email: d.email, ticket: d.ticket ?? ticket, status: d.status ?? "confirmed",
    category: d.category, at: d.at, contactId: d.contactId,
  };
}
