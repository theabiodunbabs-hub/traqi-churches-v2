/** Round 15 demo data for Heirs Church: last Sunday's altar call and who's following up whom, a pledge, disciplers,
 *  and a few birthdays and an anniversary this week, so the celebration cards have something to show. */
import type { AltarCall, AltarResponse, CardPrefs, ChurchProfile, Group, Person, Pledge, Programme, Relationship } from "./types";
import { builtInTemplates, callFrom } from "./altar";

type In = { people: Person[]; groups: Group[]; programmes: Programme[]; relationships: Relationship[]; P: Record<string, Person>; profile: ChurchProfile; stampISO: (h: number) => string; dayISO: (d: number) => string };

export function buildRound15({ people, groups, programmes, relationships, P, profile, stampISO, dayISO }: In) {
  const t = builtInTemplates({ groups, programmes });
  const sunday = stampISO(-24 * 5 - 3);
  const decision: AltarCall = { ...callFrom(t[0], "ac-sun", P.lead.id), title: "Give your life to Christ", theme: "Forgiveness: letting go", at: sunday, status: "closed", closedAt: sunday, until: sunday, preacherId: P.lead.id };
  const ministry: AltarCall = { ...callFrom(t[1], "ac-min", P.lead.id), at: stampISO(-24 * 5 - 2), status: "closed", closedAt: sunday, until: sunday };
  const giving: AltarCall = { ...callFrom(t[2], "ac-give", P.lead.id), title: "Building fund pledge", at: stampISO(-24 * 5 - 1), status: "closed", closedAt: sunday, until: sunday, settings: { purpose: "Building fund" } };
  const visitors = people.filter((p) => !p.isChild && (p.stage === "first_timer" || p.stage === "returning") && !Object.values(P).some((x) => x.id === p.id)).slice(0, 5);
  const fu = P.worker.id;
  const r = (id: string, p: Person | undefined, extra: Partial<AltarResponse>): AltarResponse[] => p ? [{ id, callId: "ac-sun", family: "decision", personId: p.id, at: sunday, choices: ["salvation"], answers: {}, via: "usher", byId: P.usher.id,
    stage: "new", outcomes: [], done: [], consent: true, route: "followup", ...extra }] : [];
  const altarResponses: AltarResponse[] = [
    ...r("ar1", visitors[0], { assigneeId: fu, disciplerId: P.worker.id, stage: "contacted", outcomes: [{ at: stampISO(-24 * 4), byId: fu, outcome: "reached", note: "Happy to come to class" }], done: ["message:welcome"], answers: { baptise: "Yes" } }),
    ...r("ar2", visitors[1], { assigneeId: fu, via: "screen", byId: undefined }),
    ...r("ar3", visitors[2], { assigneeId: fu, outcomes: [{ at: stampISO(-24 * 3), byId: fu, outcome: "no_answer" }], choices: ["rededicate"] }),
    ...r("ar4", visitors[3], { route: "pastor", assigneeId: P.resident.id, talk: true, choices: ["restoration"], stage: "contacted", outcomes: [{ at: stampISO(-24 * 4 - 20), byId: P.resident.id, outcome: "reached", note: "Booked to talk on Thursday" }] }),
    ...r("ar5", visitors[4], { via: "link", online: true, byId: undefined, route: undefined, assigneeId: undefined }),
    { id: "ar6", callId: "ac-min", family: "ministry", personId: P.member.id, at: ministry.at, choices: ["healing", "prayer"], answers: {}, via: "usher", byId: P.usher.id, details: "Pain in my back for two years.", stage: "contacted", outcomes: [{ at: stampISO(-24 * 4), byId: P.resident.id, outcome: "prayed" }], done: [], consent: true, route: "pastor", assigneeId: P.resident.id, member: true },
    { id: "ar7", callId: "ac-give", family: "giving", personId: P.member.id, at: giving.at, choices: ["money"], answers: { amount: "100000", due: dayISO(20), plan: "monthly" }, via: "usher", byId: P.usher.id, stage: "new", outcomes: [], done: [], consent: true, route: "followup", member: true },
  ];
  const pledges: Pledge[] = [{ id: "pl-demo", personId: P.member.id, responseId: "ar7", callId: "ac-give", at: giving.at, byId: P.lead.id, kind: "money", purpose: "Building fund", amount: 100000, due: dayISO(20), plan: "monthly",
    payments: [{ id: "pp1", at: stampISO(-24), amount: 25000, byId: P.lead.id }], status: "part" }];
  profile.altar = { disciplers: [{ personId: P.worker.id, limit: 3 }, { personId: P.usher.id, limit: 2 }] };

  // Celebrations: an adult turning 40 today, a member's birthday tomorrow, a child's in 3 days, the Lead Pastor's anniversary in 2
  const md = (d: number) => dayISO(d).slice(5);
  const year = Number(dayISO(0).slice(0, 4));
  const adults = people.filter((p) => !p.isChild && !Object.values(P).some((x) => x.id === p.id) && p.stage !== "first_timer");
  if (adults[0]) adults[0].birthday = `${year - 40}-${md(0)}`;
  if (adults[1]) adults[1].birthday = `${year - 33}-${md(0)}`;
  if (adults[2]) adults[2].birthday = `${year - 29}-${md(1)}`;
  const tiwa = people.find((p) => p.firstName === "Tiwa" && p.isChild);
  if (tiwa) tiwa.birthday = `${year - 6}-${md(3)}`;
  const spouse = relationships.find((x) => x.kind === "spouse" && (x.a === P.lead.id || x.b === P.lead.id));
  const lead = people.find((p) => p.id === P.lead.id);
  if (lead && spouse) lead.anniversary = `${year - 25}-${md(2)}`;
  const cardPrefs: CardPrefs[] = [adults[0], adults[2], P.member].filter(Boolean).map((p) => ({ id: p!.id, publicOk: true, byId: p!.id, at: stampISO(-500) }));
  return { altarCalls: [decision, ministry, giving], altarResponses, pledges, cardPrefs };
}
