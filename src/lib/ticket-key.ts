import { createHmac } from "node:crypto";

/**
 * Each ticket's own page (traqi.church/heirs/charisma26/ticket/CH26-00125?k=…) opens only with its key.
 * The key is signed with the server's secret, so nobody can work one out for someone else's ticket.
 */
export function ticketKey(church: string, ticket: string) {
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!secret) throw new Error("SUPABASE_SECRET_KEY is not set in Vercel");
  return createHmac("sha256", secret).update(`ticket:${church.toLowerCase()}/${ticket.toUpperCase()}`).digest("base64url").slice(0, 16);
}

export const ticketUrl = (base: string, church: string, event: string, ticket: string) =>
  `${base}/${church}/${event}/ticket/${encodeURIComponent(ticket.toUpperCase())}?k=${ticketKey(church, ticket)}`;

export const ticketImageUrl = (base: string, church: string, event: string, ticket: string) =>
  `${base}/api/tickets/image?church=${encodeURIComponent(church)}&event=${encodeURIComponent(event)}&t=${encodeURIComponent(ticket.toUpperCase())}&k=${ticketKey(church, ticket)}`;
