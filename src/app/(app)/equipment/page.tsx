"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { EquipmentList } from "@/components/equipment";
import { EquipmentActions, IssueDetail, IssueForm, IssuesList, LoanDetail, LoanForm, LoansList, StockTakeSheet, StockTakes } from "@/components/resources";
import { PageHeader, Tabs } from "@/components/ui";
import { useStore } from "@/lib/store";
import { decidesIssue, loansWaiting } from "@/lib/equipment";

export default function EquipmentPage() { return <Suspense><Equipment /></Suspense>; }

type Tab = "items" | "issues" | "loans" | "stock";
/** Resources › Equipment: what departments own, issues, borrowing and stock-taking (rounds 12 and 13). */
function Equipment() {
  const q = useSearchParams();
  const { state, access, me } = useStore();
  const [tab, setTab] = useState<Tab>(q.get("issue") ? "issues" : q.get("loan") || q.get("borrow") ? "loans" : q.get("stock") || q.get("take") ? "stock" : "items");
  const [logging, setLogging] = useState<string | null>(q.get("log"));
  const [adding, setAdding] = useState(false);
  const [issue, setIssue] = useState<string | null>(q.get("issue"));
  const [loan, setLoan] = useState<string | null>(q.get("loan"));
  const [borrow, setBorrow] = useState<string | null>(q.get("borrow"));
  const [take, setTake] = useState<string | null>(q.get("take") ?? (q.get("stock") ? state.stockTakes.find((t) => t.groupId === q.get("stock") && (t.status === "open" || t.status === "submitted"))?.id ?? null : null));
  if (!access || !me) return null;
  const issuesWaiting = state.issues.filter((i) => i.status === "pending" && i.byId !== me.id && decidesIssue(state, access, i)).length;
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Equipment" sub="What each department owns, its condition, issues, borrowing and stock-taking." />
      <EquipmentActions onLog={() => setLogging("")} onAdd={() => { setTab("items"); setAdding(true); }} />
      <div className="mb-4"><Tabs value={tab} onChange={setTab} items={[{ key: "items", label: "Items" }, { key: "issues", label: "Issues", count: issuesWaiting || undefined }, { key: "loans", label: "Borrowing", count: loansWaiting(state, access).length || undefined }, { key: "stock", label: "Stock-taking" }]} /></div>
      {tab === "items" && <EquipmentList key={`${q.get("id") ?? q.get("item") ?? ""}${adding}`} openId={q.get("id") ?? q.get("item")} attentionFirst={q.has("attention")} addNow={adding} onAdded={() => setAdding(false)} />}
      {tab === "issues" && <IssuesList onOpen={setIssue} />}
      {tab === "loans" && <LoansList onOpen={setLoan} onNew={() => setBorrow("")} />}
      {tab === "stock" && <StockTakes onOpen={setTake} />}
      {logging !== null && <IssueForm itemId={logging || undefined} onClose={() => setLogging(null)} />}
      {issue && <IssueDetail id={issue} onClose={() => setIssue(null)} />}
      {loan && <LoanDetail id={loan} onClose={() => setLoan(null)} />}
      {borrow !== null && <LoanForm itemId={borrow || undefined} onClose={() => setBorrow(null)} />}
      {take && <StockTakeSheet id={take} onClose={() => setTake(null)} />}
    </div>
  );
}
