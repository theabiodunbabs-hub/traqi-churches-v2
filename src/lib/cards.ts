/** Round 15: celebration cards for birthdays, anniversaries and other special days. Who is celebrating, the photo,
 *  the design, the colours (from the church's own colour), the message, consent, and when the card goes out. */
import type { SeedState } from "./seed";
import type { Access } from "./access";
import type { CardDesign, CardOccasion, CardPhoto, CardPrefs, CelebrationCard, Person } from "./types";
import { ageOf, childrenOf, parentsOf, spouseOf } from "./family";
import { NO_BIRTH_YEAR, fullName } from "./format";

export const OCCASION: Record<CardOccasion, { label: string; one: string; heading: [string, string]; on: boolean; photo: string }> = {
  birthday: { label: "Birthdays", one: "Birthday", heading: ["Happy", "Birthday"], on: true, photo: "Their photo" },
  child_birthday: { label: "Children's birthdays", one: "Child's birthday", heading: ["Happy", "Birthday"], on: true, photo: "The child's photo (a parent uploads it)" },
  teen_birthday: { label: "Teens' birthdays", one: "Teen's birthday", heading: ["Happy", "Birthday"], on: true, photo: "Their photo" },
  anniversary: { label: "Wedding anniversaries", one: "Wedding anniversary", heading: ["Happy", "Anniversary"], on: true, photo: "A couple or family photo" },
  salvation: { label: "Spiritual birthdays (salvation)", one: "Spiritual birthday", heading: ["Happy Spiritual", "Birthday"], on: false, photo: "Their photo" },
  baptism: { label: "Baptism anniversaries", one: "Baptism anniversary", heading: ["Baptism", "Anniversary"], on: false, photo: "Their photo" },
};
export const OCCASIONS = Object.keys(OCCASION) as CardOccasion[];
export const DESIGN_NAME: Record<CardDesign, string> = { elegant: "Elegant", joyful: "Joyful", floral: "Floral", bold: "Modern bold", scripture: "Scripture", kids: "Kids", couple: "Couple", milestone: "Milestone" };
export const DESIGNS_FOR: Record<CardOccasion, CardDesign[]> = {
  birthday: ["elegant", "joyful", "floral", "bold", "scripture"],
  child_birthday: ["kids", "joyful"],
  teen_birthday: ["bold", "joyful"],
  anniversary: ["couple", "floral", "elegant"],
  salvation: ["scripture", "elegant"],
  baptism: ["scripture", "elegant"],
};
const MILESTONE_AGES = [18, 21, 30, 40, 50, 60, 65, 70, 75, 80, 90, 100];
const MILESTONE_YEARS = [10, 20, 25, 30, 35, 40, 50, 60];
export const anniversaryName = (n: number) => ({ 10: "Tin", 20: "China", 25: "Silver", 30: "Pearl", 35: "Coral", 40: "Ruby", 50: "Golden", 60: "Diamond" } as Record<number, string>)[n];

export const isOn = (s: SeedState, o: CardOccasion) => s.church.profile?.cards?.on?.[o] ?? OCCASION[o].on;
export const modeOf = (s: SeedState, o: CardOccasion) => s.church.profile?.cards?.mode?.[o] ?? "mix";
export const sendAtOf = (s: SeedState) => s.church.profile?.cards?.sendAt ?? "09:00";
export const prefsOf = (s: SeedState, id: string): CardPrefs | undefined => s.cardPrefs.find((p) => p.id === id);

export type Celebration = {
  key: string; occasion: CardOccasion; people: Person[]; date: string; year: number;
  /** Age, or years married or saved; null when no year is known. */
  n: number | null; milestone: boolean;
};
const md = (d: string) => d.slice(5, 10);
const live = (p: Person) => !p.removed && !p.inactive;
const yearsOn = (since: string, on: string) => { const y = Number(on.slice(0, 4)) - Number(since.slice(0, 4)); return Number(since.slice(0, 4)) <= NO_BIRTH_YEAR ? null : y; };

/** Everyone celebrating on one date (YYYY-MM-DD). */
export function celebrationsOn(s: SeedState, date: string): Celebration[] {
  const out: Celebration[] = [];
  const year = Number(date.slice(0, 4));
  const day = md(date);
  const leap = (d?: string) => d && md(d) === "02-29" && day === "02-28" && !(year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0));
  const people = s.people.filter((p) => live(p) && !prefsOf(s, p.id)?.off);
  for (const p of people) {
    if (p.birthday && (md(p.birthday) === day || leap(p.birthday))) {
      const age = ageOf(p.birthday, new Date(`${date}T12:00:00Z`));
      const occ: CardOccasion = p.isChild || (age !== null && age < 13) ? "child_birthday" : age !== null && age < 18 ? "teen_birthday" : "birthday";
      if (isOn(s, occ)) out.push({ key: p.id, occasion: occ, people: [p], date, year, n: age, milestone: age !== null && MILESTONE_AGES.includes(age) });
    }
    for (const [occ, when] of [["salvation", p.milestones?.salvation], ["baptism", p.milestones?.baptism]] as const) {
      if (when && isOn(s, occ) && md(when) === day && when.slice(0, 4) < date.slice(0, 4)) { const n = yearsOn(when, date); out.push({ key: p.id, occasion: occ, people: [p], date, year, n, milestone: n !== null && MILESTONE_YEARS.includes(n) }); }
    }
  }
  if (isOn(s, "anniversary")) {
    const seen = new Set<string>();
    for (const p of people.filter((x) => !x.isChild)) {
      // A linked spouse, else the other adult heading the same home
      const spouse = spouseOf(s, p.id) ?? (p.householdId ? s.people.find((x) => x.id !== p.id && x.householdId === p.householdId && !x.isChild && x.gender !== p.gender && (x.householdRole === "head" || x.householdRole === "spouse")) : undefined);
      const when = p.anniversary ?? spouse?.anniversary;
      if (!when || md(when) !== day || seen.has(p.id)) continue;
      // No card when the spouse has died or left, or when either has switched cards off
      if (spouse && (spouse.inactive || spouse.removed || prefsOf(s, spouse.id)?.off)) continue;
      const pair = spouse ? [p, spouse].sort((a, b) => a.id.localeCompare(b.id)) : [p];
      pair.forEach((x) => seen.add(x.id));
      const n = yearsOn(when, date);
      out.push({ key: pair.map((x) => x.id).join("|"), occasion: "anniversary", people: pair, date, year, n, milestone: n !== null && MILESTONE_YEARS.includes(n) });
    }
  }
  return out;
}
const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
/** The next few days' celebrations, soonest first. */
export function upcoming(s: SeedState, from: string, days = 7) {
  const out: (Celebration & { inDays: number })[] = [];
  for (let i = 0; i <= days; i++) celebrationsOn(s, addDays(from, i)).forEach((c) => out.push({ ...c, inDays: i }));
  return out;
}

export const namesOf = (c: Pick<Celebration, "people">) => c.people.length === 2 && c.people[0].lastName === c.people[1].lastName
  ? `${c.people[0].firstName} & ${c.people[1].firstName} ${c.people[0].lastName}` : c.people.map((p) => p.firstName).join(" & ");
export const titleNames = (c: Pick<Celebration, "people" | "occasion">) => c.occasion === "anniversary" && c.people.length === 2
  ? (c.people[0].lastName === c.people[1].lastName ? `${c.people.find((p) => p.gender === "M")?.firstName ?? c.people[0].firstName} & ${c.people.find((p) => p.gender === "F")?.firstName ?? c.people[1].firstName}` : namesOf(c))
  : fullName(c.people[0]);

/** This year's photo for the occasion; else last year's for a couple; else (birthdays) their profile picture. */
export function photoFor(s: SeedState, c: Pick<Celebration, "key" | "occasion" | "year" | "people">): CardPhoto | { url: string; fallback: true } | undefined {
  const mine = s.cardPhotos.filter((x) => x.key === c.key).sort((a, b) => b.year - a.year || b.at.localeCompare(a.at));
  const now = mine.find((x) => x.year === c.year && x.occasion === c.occasion);
  if (now) return now;
  if (c.occasion === "anniversary" && mine.find((x) => x.occasion === "anniversary")) return mine.find((x) => x.occasion === "anniversary");
  const p = c.people[0];
  return c.people.length === 1 && p.photo ? { url: p.photo, fallback: true } : undefined;
}
export const hasFreshPhoto = (s: SeedState, c: Pick<Celebration, "key" | "occasion" | "year">) => s.cardPhotos.some((x) => x.key === c.key && x.year === c.year && x.occasion === c.occasion);
/** Who is asked for the photo: the person, a parent for a child, both spouses for an anniversary. */
export function askWho(s: SeedState, c: Pick<Celebration, "occasion" | "people">): Person[] {
  if (c.occasion === "child_birthday") return parentsOf(s, c.people[0].id);
  return c.people;
}
/** Needs a photo: this year's isn't in, and either it's a couple or the person has no picture at all. */
export const needsPhoto = (s: SeedState, c: Celebration) => !hasFreshPhoto(s, c) && (c.occasion === "anniversary" || !c.people[0].photo || c.occasion === "child_birthday");

/** A different design each year, from those that suit the occasion; milestones get the milestone design. */
export function designFor(c: Pick<Celebration, "key" | "occasion" | "year" | "milestone">, chosen?: CardDesign): CardDesign {
  if (chosen) return chosen;
  if (c.milestone && c.occasion !== "child_birthday") return "milestone";
  const pool = DESIGNS_FOR[c.occasion];
  let h = c.year;
  for (const ch of c.key) h = (h * 31 + ch.charCodeAt(0)) % 9973;
  return pool[h % pool.length];
}

export const SCRIPTURE: Record<CardOccasion, { text: string; ref: string }> = {
  birthday: { text: "The LORD bless thee, and keep thee: the LORD make his face shine upon thee.", ref: "Numbers 6:24–25 (KJV)" },
  child_birthday: { text: "And Jesus increased in wisdom and stature, and in favour with God and man.", ref: "Luke 2:52 (KJV)" },
  teen_birthday: { text: "Let no man despise thy youth; but be thou an example of the believers.", ref: "1 Timothy 4:12 (KJV)" },
  anniversary: { text: "A threefold cord is not quickly broken.", ref: "Ecclesiastes 4:12 (KJV)" },
  salvation: { text: "If any man be in Christ, he is a new creature: old things are passed away; behold, all things are become new.", ref: "2 Corinthians 5:17 (KJV)" },
  baptism: { text: "Even so we also should walk in newness of life.", ref: "Romans 6:4 (KJV)" },
};
export function defaultMessage(c: Pick<Celebration, "occasion" | "n" | "people">, church: string) {
  const n = c.n;
  switch (c.occasion) {
    case "child_birthday": return `We thank God for you! May you grow in wisdom, stature and favour, and may this year be full of fun and blessings.`;
    case "teen_birthday": return `Happy birthday! May God guide your steps, fill you with wisdom and make this your best year yet.`;
    case "anniversary": return `${n ? `${n} years of love and faithfulness! ` : ""}May your home keep growing in joy, peace and God's grace. ${church} celebrates with you.`;
    case "salvation": return `${n ? `${n} year${n === 1 ? "" : "s"} ago ` : "On this day "}you gave your life to Christ. We celebrate God's faithfulness in your walk with Him.`;
    case "baptism": return `We celebrate the day you were baptised. May you keep walking in newness of life.`;
    default: return `May this new year of your life bring you joy, good health and God's favour in every way. ${church} celebrates you!`;
  }
}
export const signOffOf = (s: SeedState) => {
  if (s.church.profile?.cards?.signOff) return s.church.profile.cards.signOff;
  const lead = s.assignments.map((x) => ({ x, r: s.roles.find((r) => r.id === x.roleId) })).find(({ r }) => r?.key === "lead");
  const p = s.people.find((x) => x.id === lead?.x.personId);
  return p ? `With love from Pastor ${p.firstName} and the ${s.church.name} family` : `With love from the ${s.church.name} family`;
};
/** Show the age only when they (or a parent, for a child) said so; children's ages show by default. */
export const showsAge = (s: SeedState, c: Pick<Celebration, "occasion" | "people">) => c.occasion === "child_birthday" || c.occasion === "anniversary" || c.occasion === "salvation" || c.occasion === "baptism" || !!prefsOf(s, c.people[0].id)?.showAge;

/** Public posting: everyone on the card said yes; a child's yes must come from a parent. */
export function publicOk(s: SeedState, c: Pick<Celebration, "people">) {
  return c.people.every((p) => {
    const pr = prefsOf(s, p.id);
    if (!pr?.publicOk) return false;
    return p.isChild ? parentsOf(s, p.id).some((x) => x.id === pr.byId) : true;
  });
}

export type CardState = "held" | "waiting" | "scheduled" | "approved" | "sent" | "shared";
/** Held, waiting for approval, scheduled for the send time, or out (approved, sent at the time, or shared). */
export function cardState(s: SeedState, c: Pick<Celebration, "key" | "occasion" | "year" | "date">, now = new Date()): CardState {
  const rec = recordOf(s, c);
  if (rec?.status === "held") return "held";
  if (rec?.status === "shared") return "shared";
  if (rec?.status === "approved") return "approved";
  const mode = modeOf(s, c.occasion);
  if (mode === "approve") return "waiting";
  const today = now.toISOString().slice(0, 10);
  if (c.date < today) return "sent";
  if (c.date > today) return "scheduled";
  const [h, m] = sendAtOf(s).split(":").map(Number);
  const lagos = new Date(now.getTime() + 36e5);
  return mode === "auto" || lagos.getUTCHours() * 60 + lagos.getUTCMinutes() >= h * 60 + m ? "sent" : "scheduled";
}
export const isOut = (st: CardState) => st === "approved" || st === "sent" || st === "shared";
export const recordId = (c: Pick<Celebration, "key" | "occasion" | "year">) => `${c.key}~${c.occasion}~${c.year}`;
export const recordOf = (s: SeedState, c: Pick<Celebration, "key" | "occasion" | "year">): CelebrationCard | undefined => s.cards.find((x) => x.id === recordId(c));

/** Runs cards: the admin, pastors, people.edit and the Media team. */
export const runsCards = (s: SeedState, a: Pick<Access, "personId" | "isPastoral" | "isAdmin" | "can" | "isMediaHead">) =>
  a.isPastoral || a.isAdmin || a.isMediaHead || a.can("people.edit") || s.groups.some((g) => g.tags?.includes("media") && (g.memberIds.includes(a.personId) || g.leaderIds.includes(a.personId)));
/** Cards someone can see as theirs: their own, their children's, their marriage's. */
export const mineToday = (s: SeedState, me: string, date: string) => celebrationsOn(s, date).filter((c) => c.people.some((p) => p.id === me) || c.people.some((p) => p.isChild && childrenOf(s, me).some((k) => k.id === p.id)));

// ---------- Colours ----------
const hex = (h: string) => { const m = h.replace("#", "").match(/^([0-9a-f]{6}|[0-9a-f]{3})$/i); if (!m) return null; const x = m[1].length === 3 ? m[1].split("").map((c) => c + c).join("") : m[1]; return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16)); };
const toHex = (rgb: number[]) => `#${rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`;
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);
const lum = (rgb: number[]) => { const c = rgb.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
export const contrast = (a: string, b: string) => { const x = lum(hex(a)!), y = lum(hex(b)!); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
export type Palette = { main: string; deep: string; deeper: string; soft: string; tint: string; onMain: string; gold: string; ink: string };
/** A card palette from the church's colour: a deep shade for backgrounds, a soft tint, and text that stays readable. */
export function paletteFrom(color?: string): Palette {
  const base = hex(color ?? "") ?? hex("#5b3df5")!;
  let deep = base;
  while (lum(deep) > 0.035) deep = mix(deep, [0, 0, 0], 0.12);
  const deeper = mix(deep, [0, 0, 0], 0.45);
  const soft = mix(base, [255, 255, 255], 0.86);
  const tint = mix(base, [255, 255, 255], 0.65);
  const main = toHex(base);
  return { main, deep: toHex(deep), deeper: toHex(deeper), soft: toHex(soft), tint: toHex(tint), onMain: contrast(main, "#ffffff") >= 3 ? "#ffffff" : "#1a1530", gold: "#d9b35b", ink: "#1a1530" };
}
