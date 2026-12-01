/**
 * Invite names: traqi.church/heirs/rise-2026/tunde. The first name, then surname letters one at a time until it's free,
 * then a number. The database gives them (round 10: people_invite_assign); this is the same rule for the demo and the tests.
 */

const ODD: Record<string, string> = { "ß": "ss", "æ": "ae", "œ": "oe", "ø": "o", "ł": "l", "đ": "d", "ı": "i", "ɛ": "e", "ɔ": "o", "ŋ": "n", "ɓ": "b", "ɗ": "d", "ƙ": "k" };
/** Letters and numbers only: accents, spaces and punctuation go. */
export const inviteSlug = (t: string) => t.toLowerCase().replace(/[ßæœøłđıɛɔŋɓɗƙ]/g, (c) => ODD[c]).normalize("NFKD").replace(/[^a-z0-9]/g, "");

/** Words that mean something else in a link (the database also refuses every reserved church address). */
export const RESERVED = new Set(("today people welfare attendance classes events departments finance messages settings activity owner login signup start join "
  + "welcome update display checkin invite api c e admin help about pricing privacy terms support traqi app www mail static public auth dashboard door "
  + "prayer meeting offline icons sw share tickets ticket register demo here opengraphimage twitterimage icon appleicon sitemap robots manifest favicon page layout route "
  + "edit registration feedback programme speakers event official live watch null undefined guest member").split(" "));

/** The invite name for someone, given every name already taken in the church (names are never used twice). */
export function inviteCodeFor(first: string, last: string, taken: Set<string>): string {
  let f = inviteSlug(first), l = inviteSlug(last);
  if (!f) { f = l; l = ""; }
  if (!f) f = "friend";
  for (let i = 0; i <= l.length; i++) {
    const k = f + l.slice(0, i);
    if (!RESERVED.has(k) && !taken.has(k)) return k;
  }
  for (let n = 2; ; n++) if (!taken.has(`${f}${l}${n}`)) return `${f}${l}${n}`;
}

/** Give everyone in the list who has no invite name one, in order. People who have one keep it. */
export function withInviteCodes<T extends { firstName: string; lastName: string; inviteCode?: string }>(people: T[]): T[] {
  const taken = new Set(people.map((p) => p.inviteCode).filter((x): x is string => !!x));
  let changed = false;
  const out = people.map((p) => {
    if (p.inviteCode) return p;
    const inviteCode = inviteCodeFor(p.firstName, p.lastName, taken);
    taken.add(inviteCode); changed = true;
    return { ...p, inviteCode };
  });
  return changed ? out : people;
}
