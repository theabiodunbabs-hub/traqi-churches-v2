/**
 * Which event link gets copied or shared. One place, so every screen agrees:
 *  - anyone signed in shares their own invite link, on Home, the event page and their ticket;
 *  - the event's management Share tab shares the official link, with no name;
 *  - someone not signed in shares the link they came with.
 */
export const SITE = (process.env.NEXT_PUBLIC_SITE_URL || "https://traqi.church").replace(/\/+$/, "");

const low = (s: string) => s.trim().toLowerCase();

/** The official link: always the live address, lower case, never a person's name. */
export const officialLink = (church: string, event: string, site = SITE) => `${site}/${low(church)}/${low(event)}`;
/** The path of someone's invite link; the plain event path when they have no invite name. */
export const invitePath = (church: string, event: string, code?: string | null) => `/${church}/${event}${code ? `/${low(code)}` : ""}`;
/** Someone's own invite link. */
export const myInviteLink = (church: string, event: string, code?: string | null, origin = SITE) => `${origin}${invitePath(church, event, code)}`;

/** Where the link is being shared from. Only the management Share tab (and the images and QR code made there) is official. */
export type SharePlace = "manage-share" | "home" | "event" | "ticket" | "register-other" | "preview" | "other";
export type ShareContext = {
  place: SharePlace; church: string; event: string;
  /** The signed-in person's invite name in this church. */
  myCode?: string | null;
  /** The invite name in the link they came with, when it belongs to someone. */
  cameWith?: string | null;
  origin?: string; site?: string;
};
/** The link to copy or share here. */
export function shareLinkFor(c: ShareContext): string {
  if (c.place === "manage-share") return officialLink(c.church, c.event, c.site);
  return myInviteLink(c.church, c.event, c.myCode || c.cameWith, c.origin);
}

/** This page's address, or the live one when there's no browser. */
export const here = () => (typeof window === "undefined" ? SITE : location.origin);
