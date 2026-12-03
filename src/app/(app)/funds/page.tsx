"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";

/** Round 13: Fund requests are now Budgets (Resources › Budgets). Old links still work. */
export default function FundsPage() { return <Suspense><Moved /></Suspense>; }
function Moved() {
  const router = useRouter();
  const q = useSearchParams();
  useEffect(() => { router.replace(`/budgets${q.toString() ? `?${q.toString()}` : ""}`); }, [router, q]);
  return null;
}
