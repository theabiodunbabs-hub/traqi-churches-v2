"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, Baby, Check, Heart, HeartPulse, KeyRound, Lock, Plus, ShieldAlert, Trash2, UserPlus, Users, X } from "lucide-react";
import { useStore, type FamilyInput } from "@/lib/store";
import { Avatar, Badge, Button, Field, Panel, Sheet, cx, inputCls, toast } from "./ui";
import { BirthdayPicker } from "./birthday-picker";
import { fullName, shortDate } from "@/lib/format";
import { REL_WORD, ageGroupOf, ageOf, childAccess, comingOfAge, emergencyAccess, inToday, isParentOf, pendingLinksFor, treeOf, childrenOf } from "@/lib/family";
import type { ChildCustody, ChildSafety, HouseholdRole, Person, Relationship } from "@/lib/types";

const now = () => new Date().toISOString();
const ROLE_WORD: Record<HouseholdRole, string> = { head: "Head", spouse: "Spouse", child: "Child", dependant: "Dependant", other: "Other" };

function Person1({ p, sub }: { p: Person; sub?: string }) {
  return <Link href={`/people/${p.id}`} className="flex items-center gap-2.5 rounded-xl p-1.5 hover:bg-page"><Avatar person={p} size={32} /><span className="min-w-0"><b className="block truncate text-[14px] font-medium">{fullName(p)}</b>{sub && <span className="block text-[12px] text-muted">{sub}</span>}</span></Link>;
}

/** The family tree on a profile: parents above, spouse beside, children below, siblings alongside; staff link people and set the home. */
export function FamilyPanel({ person }: { person: Person }) {
  const { state, access, me } = useStore();
  const [editing, setEditing] = useState(false);
  if (!access || !me) return null;
  const t = treeOf(state, person.id);
  const staff = access.can("people.edit") || access.leadsFamilyLife || access.isPastoral;
  const any = t.parents.length || t.spouse || t.children.length || t.siblings.length || t.home.length;
  if (!any && !staff) return null;
  const sub = (p: Person) => [p.isChild && (ageOf(p.birthday) !== null ? `${ageOf(p.birthday)} yrs` : "Child"), p.outsider && "Not in the church"].filter(Boolean).join(" · ") || undefined;
  return (
    <Panel title={<span className="flex items-center gap-2"><Users size={17} className="text-brand" /> Family{t.household ? ` · ${t.household.name}` : ""}</span>} action={staff && <Button className="py-1.5 text-[13px]" onClick={() => setEditing(true)}>Edit</Button>}>
      {!any ? <p className="text-sm text-muted">No family linked yet.</p> : (
        <div className="space-y-3">
          {t.grandparents.length > 0 && <Gen label="Grandparents" list={t.grandparents} sub={sub} />}
          {t.parents.length > 0 && <Gen label="Parents" list={t.parents} sub={sub} />}
          <div className="rounded-2xl bg-brand-soft p-2"><div className="grid gap-1 sm:grid-cols-2"><Person1 p={person} sub={person.householdRole ? ROLE_WORD[person.householdRole] : undefined} />{t.spouse && <Person1 p={t.spouse} sub={`Spouse${t.spouse.outsider ? " · not in the church" : ""}`} />}</div></div>
          {t.siblings.length > 0 && <Gen label="Brothers and sisters" list={t.siblings} sub={sub} />}
          {t.children.length > 0 && <Gen label="Children" list={t.children} sub={sub} />}
          {t.grandchildren.length > 0 && <Gen label="Grandchildren" list={t.grandchildren} sub={sub} />}
          {t.home.filter((h) => ![t.spouse?.id, ...t.children.map((c) => c.id), ...t.parents.map((c) => c.id), ...t.siblings.map((c) => c.id)].includes(h.id)).length > 0 && <Gen label="Also at home" list={t.home.filter((h) => ![t.spouse?.id, ...t.children.map((c) => c.id), ...t.parents.map((c) => c.id), ...t.siblings.map((c) => c.id)].includes(h.id))} sub={(p) => p.householdRole ? ROLE_WORD[p.householdRole] : undefined} />}
        </div>
      )}
      {editing && <FamilyEdit person={person} onClose={() => setEditing(false)} />}
    </Panel>
  );
}
function Gen({ label, list, sub }: { label: string; list: Person[]; sub: (p: Person) => string | undefined }) {
  return <div><p className="mb-1 text-[12px] font-semibold uppercase tracking-wide text-muted">{label}</p><div className="grid gap-1 sm:grid-cols-2">{list.map((p) => <Person1 key={p.id} p={p} sub={sub(p)} />)}</div></div>;
}

/** Staff: the home (with each person's role) and family links. */
function FamilyEdit({ person, onClose }: { person: Person; onClose: () => void }) {
  const { state, me, put, drop, setHousehold, newId, updatePerson } = useStore();
  const hh = state.households.find((h) => h.id === person.householdId);
  const [name, setName] = useState(hh?.name ?? `${person.lastName} family`);
  const [members, setMembers] = useState<{ personId: string; role: HouseholdRole }[]>(() => hh ? state.people.filter((p) => p.householdId === hh.id).map((p) => ({ personId: p.id, role: p.householdRole ?? (p.isChild ? "child" : "other") })) : [{ personId: person.id, role: person.isChild ? "child" : "head" }]);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<Relationship["kind"]>("spouse");
  const links = state.relationships.filter((r) => r.a === person.id || r.b === person.id);
  if (!me) return null;
  const found = q.trim().length >= 2 ? state.people.filter((p) => p.id !== person.id && !p.removed && fullName(p).toLowerCase().includes(q.toLowerCase())).slice(0, 6) : [];
  const link = (other: Person) => {
    const [a, b] = kind === "parent" || kind === "guardian" ? (person.isChild || (ageOf(person.birthday) ?? 99) < (ageOf(other.birthday) ?? 0) ? [other.id, person.id] : [person.id, other.id]) : [person.id, other.id];
    put("relationships", { id: newId("rl"), a, b, kind, byId: me.id, at: now(), status: "confirmed" }, `linked ${fullName(person)} and ${fullName(other)} (${kind})`);
    setQ(""); toast("Linked");
  };
  return (
    <Sheet open onClose={onClose} wide title="Family" footer={<Button variant="primary" className="w-full py-3" onClick={() => { setHousehold({ id: hh?.id ?? newId("h"), name: name.trim() || `${person.lastName} family`, address: hh?.address }, members); toast("Saved"); onClose(); }}>Save the home</Button>}>
      <div className="space-y-5">
        <Field label="Home"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <ul className="space-y-2">{members.map((m) => { const p = state.people.find((x) => x.id === m.personId); return (
          <li key={m.personId} className="flex items-center gap-2"><span className="flex-1 text-[14px]">{fullName(p)}</span>
            <select className={cx(inputCls, "w-36 py-1.5")} value={m.role} onChange={(e) => setMembers(members.map((x) => (x.personId === m.personId ? { ...x, role: e.target.value as HouseholdRole } : x)))}>{(Object.keys(ROLE_WORD) as HouseholdRole[]).map((r) => <option key={r} value={r}>{ROLE_WORD[r]}</option>)}</select>
            <button type="button" aria-label="Take out of the home" onClick={() => setMembers(members.filter((x) => x.personId !== m.personId))}><X size={15} className="text-muted" /></button></li>
        ); })}</ul>
        <div>
          <p className="mb-1.5 text-[14px] font-medium">Add someone, or link family</p>
          <div className="mb-2 flex flex-wrap gap-1.5">{(["spouse", "parent", "guardian", "sibling"] as const).map((k) => <button type="button" key={k} onClick={() => setKind(k)} className={cx("min-h-8 rounded-full px-3 text-[13px] ring-1", kind === k ? "bg-deep text-white ring-deep" : "bg-surface ring-line")}>{REL_WORD[k]}</button>)}</div>
          <input className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a name" />
          {found.length > 0 && <ul className="mt-1 divide-y divide-line rounded-xl ring-1 ring-line">{found.map((p) => <li key={p.id} className="flex items-center gap-2 px-3 py-2 text-[14px]"><span className="flex-1">{fullName(p)}</span>
            <Button className="py-1 text-[12.5px]" onClick={() => link(p)}>Link as {REL_WORD[kind].toLowerCase()}</Button>
            {!members.some((m) => m.personId === p.id) && <Button className="py-1 text-[12.5px]" onClick={() => setMembers([...members, { personId: p.id, role: p.isChild ? "child" : "other" }])}>Add to home</Button>}</li>)}</ul>}
        </div>
        {links.length > 0 && <ul className="space-y-1.5">{links.map((r) => { const o = state.people.find((p) => p.id === (r.a === person.id ? r.b : r.a)); return <li key={r.id} className="flex items-center gap-2 text-[14px]"><span className="flex-1">{REL_WORD[r.kind]}: {fullName(o)}{r.status === "pending" && <Badge tone="glow">Waiting to confirm</Badge>}</span><button type="button" aria-label="Remove link" onClick={() => drop("relationships", r.id, `removed a family link`)}><Trash2 size={14} className="text-muted" /></button></li>; })}</ul>}
        <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" checked={!!person.isChild} onChange={(e) => updatePerson(person.id, { isChild: e.target.checked })} className="size-4" /> {person.firstName} is a child (under 18)</label>
      </div>
    </Sheet>
  );
}

/** A child's record, in layers: basic for most staff; safety (allergies, medical, pickup) for parents, Children's Church head and teachers; custody for the lead pastor and head. */
export function ChildPanel({ child }: { child: Person }) {
  const { state, access, me, put, updatePerson, childEmergency, inviteChild } = useStore();
  const [emergency, setEmergency] = useState(false);
  const [reason, setReason] = useState("");
  const [shown, setShown] = useState<Partial<ChildSafety> | null>(null);
  const [editing, setEditing] = useState(false);
  const [custodyText, setCustodyText] = useState("");
  if (!access || !me || !child.isChild) return null;
  const custody = state.childCustody.find((c) => c.id === child.id);
  const acc = childAccess(state, access, child, !!custody?.sharedWith.includes(me.id));
  if (!acc.basic && !isParentOf(state, me.id, child.id)) return null;
  const safety = state.childSafety.find((x) => x.id === child.id);
  const ag = ageGroupOf(state, child);
  const age = ageOf(child.birthday);
  const parent = isParentOf(state, me.id, child.id);
  const views = safety?.views ?? [];
  return (
    <Panel title={<span className="flex items-center gap-2"><Baby size={17} className="text-brand" /> Child&apos;s record</span>}>
      <div className="flex flex-wrap gap-1.5 text-[13px]">
        {age !== null && <Badge>{age} years</Badge>}{ag && <Badge tone="brand">{ag.name}</Badge>}{child.school && <Badge>{child.school}</Badge>}
        {acc.allergyIcon && !acc.safety && safety?.allergies && <Badge tone="alert">⚠️ Allergy noted</Badge>}
      </div>
      {acc.family && <div className="mt-2 text-[13.5px]">Parents: {treeOf(state, child.id).parents.map((p) => (p.id === me.id ? `${fullName(p)} (you)` : fullName(p))).join(", ") || "not linked yet"}</div>}
      {(child.milestones?.dedication || child.milestones?.salvation || child.milestones?.baptism) && <p className="mt-2 text-[13px] text-ink-soft">{[child.milestones?.dedication && `Dedicated ${shortDate(child.milestones.dedication)}`, child.milestones?.salvation && `Saved ${shortDate(child.milestones.salvation)}`, child.milestones?.baptism && `Baptised ${shortDate(child.milestones.baptism)}`].filter(Boolean).join(" · ")}</p>}
      {acc.safety ? (
        <div className="mt-3 space-y-1.5 rounded-2xl bg-page p-3 text-[14px] ring-1 ring-line">
          <p><b>Allergies:</b> {safety?.allergies || "None recorded"}</p>
          <p><b>Medical notes:</b> {safety?.medical || "None recorded"}</p>
          <p><b>May collect:</b> {safety?.pickup.length ? safety.pickup.map((x) => `${x.name}${x.relation ? ` (${x.relation})` : ""}`).join(", ") : "Parents only"}</p>
          {(parent || access.isLead || access.isPastoral) && <Button className="mt-1 py-1.5 text-[13px]" onClick={() => setEditing(true)}>Edit</Button>}
        </div>
      ) : emergencyAccess(state, access) && (
        shown ? <div className="mt-3 rounded-2xl bg-alert-soft p-3 text-[14px]"><p><b>Allergies:</b> {shown.allergies || "None"}</p><p><b>Medical:</b> {shown.medical || "None"}</p><p><b>May collect:</b> {(shown.pickup ?? []).map((x) => x.name).join(", ") || "Parents only"}</p><p className="mt-1 text-[12px]">This was logged and the parents were told.</p></div>
        : emergency ? <div className="mt-3 space-y-2 rounded-2xl bg-alert-soft p-3"><input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="What's the emergency?" /><div className="flex gap-2"><Button onClick={() => setEmergency(false)}>Cancel</Button><Button variant="primary" onClick={async () => { if (reason.trim().length < 3) return toast("Say what the emergency is"); try { setShown(await childEmergency(child.id, reason.trim())); } catch (e) { toast(e instanceof Error ? e.message : "That didn't work"); } }}><ShieldAlert size={15} /> Open the medical notes</Button></div><p className="text-[12px]">It&apos;s logged, and the parents are told.</p></div>
        : <Button className="mt-3" onClick={() => setEmergency(true)}><HeartPulse size={15} /> Emergency: open medical notes</Button>
      )}
      {views.length > 0 && (parent || acc.safety) && <p className="mt-2 text-[12.5px] text-alert">Opened in an emergency: {views.slice(-3).map((v) => `${shortDate(v.at.slice(0, 10))} by ${fullName(state.people.find((p) => p.id === v.byId))} (${v.reason})`).join("; ")}</p>}
      {(acc.custody || parent) && (
        <div className="mt-3 rounded-2xl bg-deep p-3 text-[13.5px] text-white">
          <p className="mb-1 flex items-center gap-1.5 font-semibold"><Lock size={13} /> Custody notes</p>
          {custody && (acc.custody || custody.byId === me.id) ? <p className="whitespace-pre-line">{custody.note}</p> : !custody && <p className="opacity-70">None.</p>}
          {custody && access.isLead && <ShareCustody c={custody} />}
          {!custody && (parent || acc.custody) && <div className="mt-2 flex gap-2"><input className={cx(inputCls, "text-ink")} value={custodyText} onChange={(e) => setCustodyText(e.target.value)} placeholder="e.g. Only the mother collects" /><Button onClick={() => { if (!custodyText.trim()) return; put("childCustody", { id: child.id, note: custodyText.trim(), byId: me.id, at: now(), sharedWith: [] }, "added a custody note"); setCustodyText(""); }}>Add</Button></div>}
        </div>
      )}
      {parent && age !== null && age >= 13 && !child.inviteCode && <Button className="mt-3" onClick={async () => { try { const tok = await inviteChild(child.id); await navigator.clipboard?.writeText(`${location.origin}/invite/${tok}`).catch(() => {}); toast("Login link copied. Send it to them."); } catch (e) { toast(e instanceof Error ? e.message : "That didn't work"); } }}><KeyRound size={15} /> Give {child.firstName} their own login</Button>}
      {access.can("people.edit") && (age ?? 0) >= 18 && <Button className="mt-3" onClick={() => { updatePerson(child.id, { isChild: false, householdRole: "dependant" }); toast(`${child.firstName} is now an adult record`); }}><UserPlus size={15} /> Make {child.firstName} their own adult record</Button>}
      {editing && <SafetyEdit child={child} onClose={() => setEditing(false)} />}
    </Panel>
  );
}
function ShareCustody({ c }: { c: ChildCustody }) {
  const { state, put } = useStore();
  return <select className={cx(inputCls, "mt-2 text-ink")} value="" onChange={(e) => { if (e.target.value) put("childCustody", { ...c, sharedWith: [...c.sharedWith, e.target.value] }, "shared a custody note"); }}>
    <option value="">{c.sharedWith.length ? `Shared with ${c.sharedWith.map((id) => fullName(state.people.find((p) => p.id === id))).join(", ")}. Share with…` : "Share with someone (e.g. the Family Life head)…"}</option>
    {state.people.filter((p) => !p.isChild && !c.sharedWith.includes(p.id) && state.assignments.some((a) => a.personId === p.id)).map((p) => <option key={p.id} value={p.id}>{fullName(p)}</option>)}
  </select>;
}
function SafetyEdit({ child, onClose }: { child: Person; onClose: () => void }) {
  const { state, put, updatePerson } = useStore();
  const cur = state.childSafety.find((x) => x.id === child.id);
  const [f, setF] = useState<ChildSafety>(cur ?? { id: child.id, pickup: [] });
  const [school, setSchool] = useState(child.school ?? "");
  const [ms, setMs] = useState(child.milestones ?? {});
  return (
    <Sheet open onClose={onClose} title={`${child.firstName}'s details`} footer={<Button variant="primary" className="w-full py-3" onClick={() => { const { views: _v, ...rest } = f; put("childSafety", { ...rest, views: cur?.views }, "updated a child's details"); updatePerson(child.id, { school: school || undefined, milestones: ms }); toast("Saved"); onClose(); }}>Save</Button>}>
      <div className="space-y-4">
        <Field label="Allergies"><input className={inputCls} value={f.allergies ?? ""} onChange={(e) => setF({ ...f, allergies: e.target.value })} placeholder="Peanuts" /></Field>
        <Field label="Medical notes"><textarea className={cx(inputCls, "min-h-16")} value={f.medical ?? ""} onChange={(e) => setF({ ...f, medical: e.target.value })} placeholder="Asthma: inhaler in the bag" /></Field>
        <Field label="Who may collect them (besides parents)">
          <ul className="space-y-2">{f.pickup.map((x, i) => <li key={i} className="grid grid-cols-[1fr_1fr_1fr_2rem] gap-2"><input className={inputCls} value={x.name} onChange={(e) => setF({ ...f, pickup: f.pickup.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)) })} placeholder="Name" /><input className={inputCls} value={x.relation ?? ""} onChange={(e) => setF({ ...f, pickup: f.pickup.map((y, j) => (j === i ? { ...y, relation: e.target.value } : y)) })} placeholder="Aunt" /><input className={inputCls} value={x.phone ?? ""} onChange={(e) => setF({ ...f, pickup: f.pickup.map((y, j) => (j === i ? { ...y, phone: e.target.value } : y)) })} placeholder="Phone" /><button type="button" aria-label="Remove" onClick={() => setF({ ...f, pickup: f.pickup.filter((_, j) => j !== i) })}><X size={15} /></button></li>)}</ul>
          <button type="button" className="mt-1 text-sm font-medium text-brand" onClick={() => setF({ ...f, pickup: [...f.pickup, { name: "" }] })}>+ Add someone</button>
        </Field>
        <Field label="School class"><input className={inputCls} value={school} onChange={(e) => setSchool(e.target.value)} placeholder="Primary 4" /></Field>
        <div className="grid grid-cols-3 gap-2">{(["dedication", "salvation", "baptism"] as const).map((k) => <Field key={k} label={k[0].toUpperCase() + k.slice(1)}><input type="date" className={inputCls} value={ms[k] ?? ""} onChange={(e) => setMs({ ...ms, [k]: e.target.value || undefined })} /></Field>)}</div>
      </div>
    </Sheet>
  );
}

/** My Family on a member's home: add a child or spouse, confirm links, today's pickup codes. */
export function MyFamily() {
  const { state, me, put, addFamily } = useStore();
  const [adding, setAdding] = useState<null | "child" | "spouse">(null);
  if (!me || me.isChild) return null;
  const t = treeOf(state, me.id);
  const pending = pendingLinksFor(state, me.id);
  const codes = inToday(state).filter((c) => t.children.some((k) => k.id === c.childId) && !c.pickedAt);
  return (
    <section id="family" className="card p-5">
      <div className="mb-3 flex items-center gap-3"><span className="flex size-10 items-center justify-center rounded-xl bg-brand-soft text-brand"><Heart size={18} /></span><b className="flex-1 font-display text-[17px]">My family</b>
        <Button className="py-1.5 text-[13px]" onClick={() => setAdding("child")}><Plus size={14} /> Child</Button>{!t.spouse && <Button className="py-1.5 text-[13px]" onClick={() => setAdding("spouse")}><Plus size={14} /> Spouse</Button>}</div>
      {pending.map((r) => { const by = state.people.find((p) => p.id === r.byId); return (
        <div key={r.id} className="mb-2 flex flex-wrap items-center gap-2 rounded-xl bg-glow-soft px-3 py-2 text-[14px]"><span className="flex-1">{fullName(by)} added you as their {r.kind === "spouse" ? "spouse" : REL_WORD[r.kind].toLowerCase()}.</span>
          <Button variant="primary" className="py-1 text-[13px]" onClick={() => { put("relationships", { ...r, status: "confirmed" }, "confirmed a family link"); toast("Confirmed"); }}><Check size={13} /> Confirm</Button></div>
      ); })}
      {codes.map((c) => <div key={c.id} className="mb-2 flex items-center gap-3 rounded-xl bg-deep px-3 py-2 text-white"><KeyRound size={16} /><span className="flex-1 text-[14px]">{state.people.find((p) => p.id === c.childId)?.firstName}&apos;s pickup code</span><b className="font-mono text-[20px] tracking-widest">{c.code}</b></div>)}
      {!t.spouse && !t.children.length ? <p className="text-[14px] text-muted">Add your spouse and children so the church knows your family.</p> : (
        <div className="grid gap-1 sm:grid-cols-2">{[t.spouse, ...t.children].filter((p): p is Person => !!p).map((p) => <Person1 key={p.id} p={p} sub={p.isChild ? (ageOf(p.birthday) !== null ? `${ageOf(p.birthday)} yrs` : "Child") : "Spouse"} />)}</div>
      )}
      {adding && <AddFamily kind={adding} onClose={() => setAdding(null)} onSave={async (f) => { try { const r = await addFamily(f); toast(r.status === "pending" ? "Sent: they'll confirm from their account" : "Added"); setAdding(null); } catch (e) { toast(e instanceof Error ? e.message : "That didn't work"); } }} />}
    </section>
  );
}
function AddFamily({ kind, onClose, onSave }: { kind: "child" | "spouse"; onClose: () => void; onSave: (f: FamilyInput) => void }) {
  const { me } = useStore();
  const [f, setF] = useState<FamilyInput>({ kind, firstName: "", lastName: kind === "child" ? me?.lastName ?? "" : "", gender: kind === "spouse" ? (me?.gender === "M" ? "F" : "M") : "M" });
  return (
    <Sheet open onClose={onClose} title={kind === "child" ? "Add a child" : "Add your spouse"} footer={<Button variant="primary" className="w-full py-3" onClick={() => { if (!f.firstName.trim() || !f.lastName.trim()) return toast("Enter their name"); if (kind === "child" && !f.birthday) return toast("Enter the birthday"); onSave(f); }}>Add</Button>}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3"><input className={inputCls} value={f.firstName} onChange={(e) => setF({ ...f, firstName: e.target.value })} placeholder="First name" /><input className={inputCls} value={f.lastName} onChange={(e) => setF({ ...f, lastName: e.target.value })} placeholder="Last name" /></div>
        <div className="flex gap-1.5">{([["M", kind === "child" ? "Boy" : "Male"], ["F", kind === "child" ? "Girl" : "Female"]] as const).map(([k, l]) => <button type="button" key={k} onClick={() => setF({ ...f, gender: k })} className={cx("min-h-10 flex-1 rounded-xl ring-1", f.gender === k ? "bg-deep text-white ring-deep" : "bg-page ring-line")}>{l}</button>)}</div>
        {kind === "child" ? (
          <>
            <Field label="Birthday (with the year)"><input type="date" className={inputCls} value={f.birthday ?? ""} onChange={(e) => setF({ ...f, birthday: e.target.value })} /></Field>
            <Field label="School class (optional)"><input className={inputCls} value={f.school ?? ""} onChange={(e) => setF({ ...f, school: e.target.value })} placeholder="Primary 4" /></Field>
            <p className="text-[12.5px] text-muted">Children never need a phone or email; you&apos;re their contact. Allergies and who may collect them can be added on their record.</p>
          </>
        ) : (
          <><Field label="Their phone (optional)" hint="If they're in the church, they'll confirm from their account."><input className={inputCls} value={f.phone ?? ""} onChange={(e) => setF({ ...f, phone: e.target.value })} inputMode="tel" /></Field><p className="text-[12.5px] text-muted">Not in the church? That&apos;s fine; Family Life will see your whole family.</p></>
        )}
      </div>
    </Sheet>
  );
}

/** For the admin: young people who turned 18, and teens who could have their own login. */
export function ComingOfAge() {
  const { state, access } = useStore();
  if (!access?.can("people.edit")) return null;
  const c = comingOfAge(state);
  if (!c.adults.length) return null;
  return <div className="rounded-2xl bg-brand-soft px-4 py-3 text-[14px]"><AlertTriangle size={14} className="mr-1 inline" /> {c.adults.length} young {c.adults.length === 1 ? "person has" : "people have"} turned 18: {c.adults.map((p) => <Link key={p.id} className="font-medium text-brand underline" href={`/people/${p.id}`}>{p.firstName}</Link>)}. Make them their own adult record.</div>;
}
