/** Round 13 demo data for Heirs Church: family links, a child's safety details, testimonies, an issue, a loan, a budget task and a worker's budget. */
import type { BudgetTask, ChildSafety, ChurchEvent, Equipment, EquipmentIssue, EquipmentLoan, FundRequest, Group, Household, Person, Relationship, Testimony } from "./types";

type In = { people: Person[]; groups: Group[]; households: Household[]; events: ChurchEvent[]; equipment: Equipment[]; P: Record<string, Person>; stampISO: (h: number) => string; dayISO: (d: number) => string };

export function buildRound13({ people, groups, events, equipment, P, stampISO, dayISO }: In) {
  people.forEach((p) => { if (p.householdId && !p.householdRole) p.householdRole = p.isChild ? "child" : p.gender === "M" ? "head" : "spouse"; });
  const at = stampISO(-200);
  const byName = (f: string, l: string, child = false) => people.find((p) => p.firstName === f && p.lastName === l && !!p.isChild === child);
  const rel = (id: string, a?: Person, b?: Person, kind: Relationship["kind"] = "parent"): Relationship[] => (a && b ? [{ id, a: a.id, b: b.id, kind, byId: a.id, at, status: "confirmed" }] : []);
  const tiwa = byName("Tiwa", "Oyelaran", true), tobi = byName("Tobi", "Oyelaran", true), fatima = byName("Fatima", "Bello", true);
  const titi = byName("Titilayo", "Oyelaran"), hauwa = byName("Hauwa", "Bello");
  const relationships: Relationship[] = [
    ...rel("rl1", P.lead, titi, "spouse"), ...rel("rl2", P.lead, tiwa), ...rel("rl3", P.lead, tobi), ...rel("rl4", titi, tiwa), ...rel("rl5", titi, tobi),
    ...rel("rl6", P.member, hauwa, "spouse"), ...rel("rl7", P.member, fatima), ...rel("rl8", hauwa, fatima),
  ];
  const childSafety: ChildSafety[] = tobi ? [{ id: tobi.id, allergies: "Peanuts", medical: "Mild asthma: inhaler in his bag", pickup: [{ name: "Mrs Kemi Ade", relation: "Aunt", phone: "0803 555 0199" }] }] : [];
  const media = groups.find((g) => g.tags?.includes("media"));
  const mixer = equipment.find((x) => x.groupId === media?.id && x.status === "approved");
  const issues: EquipmentIssue[] = mixer ? [{ id: "is1", itemId: mixer.id, groupId: mixer.groupId, byId: P.worker.id, at: stampISO(-30), condition: "Needs repair", description: "The left speaker output crackles when the volume goes up.", solution: "Replace the output jack.", status: "pending", history: [{ at: stampISO(-30), byId: P.worker.id, action: "Logged" }] }] : [];
  const choir = groups.find((g) => /choir/i.test(g.name));
  const loans: EquipmentLoan[] = mixer && choir ? [{ id: "ln1", kind: "internal", groupId: mixer.groupId, toGroupId: choir.id, byId: P.worker.id, at: stampISO(-20), items: [{ itemId: mixer.id, name: mixer.name, quantity: 1 }], purpose: "Choir rehearsal for the carol service", where: "Annex hall", from: dayISO(3), to: dayISO(4), status: "requested", history: [{ at: stampISO(-20), byId: P.worker.id, action: "Asked to borrow" }] }] : [];
  const budgetTasks: BudgetTask[] = media ? [{ id: "bt1", groupId: media.id, byId: P.media.id, toId: P.worker.id, at: stampISO(-48), title: "Two extra wireless mics for Sunday", brief: "Get two quotes; must work with our receiver.", due: dayISO(6), purposeKind: "general", status: "open" }] : [];
  const ev = events.find((e) => Date.parse(e.start) < Date.now()) ?? events[0];
  const testimonies: Testimony[] = [
    { id: "tm1", personId: P.member.id, byId: P.member.id, at: stampISO(-72), summary: "God gave me a job after eight months of waiting.", labels: ["Job", "Provision"], details: "After eight months without work, I was called for an interview the week after the Sunday prophetic word. I got the job and started on Monday.", triggers: [{ kind: "prophetic", date: dayISO(-14) }], share: "myself", status: "new", history: [{ at: stampISO(-72), byId: P.member.id, action: "Shared" }] },
    { id: "tm2", personId: P.worker.id, byId: P.worker.id, at: stampISO(-120), summary: "My mother was healed after the crusade.", labels: ["Healing"], details: "My mother had been ill for months. After the healing night she went for tests and the doctors found nothing wrong.", triggers: ev ? [{ kind: "programme", eventId: ev.id }] : [], share: "read_anon", status: "new", history: [{ at: stampISO(-120), byId: P.worker.id, action: "Shared" }] },
  ];
  const funds: FundRequest[] = media ? [{ id: "fr-r13", byId: P.worker.id, at: stampISO(-26), title: "HDMI cables for the overflow hall", purpose: "The overflow screen loses signal; the cables are too long and thin.", category: "Equipment", groupId: media.id, purposeKind: "general",
    lines: [{ id: "l1", item: "HDMI cable 15m (active)", spec: "Active, 4K", qty: 2, unit: 18000 }], stage: "department", history: [{ at: stampISO(-26), byId: P.worker.id, action: `Sent to the head of ${media.name}` }], payments: [] }] : [];
  return { relationships, childSafety, issues, loans, budgetTasks, testimonies, funds };
}
