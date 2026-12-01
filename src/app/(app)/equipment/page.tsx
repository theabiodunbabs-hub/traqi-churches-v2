"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { EquipmentList } from "@/components/equipment";
import { PageHeader } from "@/components/ui";

export default function EquipmentPage() { return <Suspense><Equipment /></Suspense>; }

/** Ministry > Equipment: what the departments own (round 12). */
function Equipment() {
  const q = useSearchParams();
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Equipment" sub="What each department owns. Budgets can refer to listed items." />
      <EquipmentList key={q.get("id") ?? ""} openId={q.get("id")} />
    </div>
  );
}
