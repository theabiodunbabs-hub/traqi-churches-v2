"use client";

import { useState } from "react";
import { DoorOpen, ScanLine, ShieldCheck } from "lucide-react";
import { useStore } from "@/lib/store";
import { QrScanner } from "@/components/qr-scanner";
import { Badge, Button, Empty, PageHeader, Panel, cx, inputCls, toast } from "@/components/ui";
import { gateTeam } from "@/lib/r13";
import { shortDate } from "@/lib/format";
import type { GateInfo } from "@/lib/live";

/** Round 13: the gate team (Security, or a team the admin chose) scans gate passes. Equipment without one doesn't leave. */
export default function GatePage() {
  const { state, access, gatePass } = useStore();
  const [scan, setScan] = useState(false);
  const [code, setCode] = useState("");
  const [info, setInfo] = useState<(GateInfo & { token: string }) | null>(null);
  if (!access) return null;
  if (!gateTeam(state, access)) return <div className="mx-auto max-w-xl"><Empty title="For the gate team" body="Only the gate team checks gate passes. The admin chooses who." icon={<ShieldCheck size={26} />} /></div>;
  const look = async (raw: string) => {
    const token = raw.replace(/^traqi-gate:/, "").trim();
    if (token.length < 6) return toast("Scan the pass, or type its code");
    try {
      // Typed codes are the first 8 characters; find the full token among loans this person can see (demo), or ask the server
      const full = state.loans.find((l) => l.gateToken?.startsWith(token))?.gateToken ?? token;
      const r = await gatePass(full);
      setInfo({ ...r, token: full }); setScan(false);
    } catch (e) { toast(e instanceof Error ? e.message : "That didn't work"); }
  };
  const mark = async (dir: "out" | "in") => { if (!info) return; try { await gatePass(info.token, dir); toast(dir === "out" ? "Logged: left the premises" : "Logged: came back in"); setInfo(null); setCode(""); } catch (e) { toast(e instanceof Error ? e.message : "That didn't work"); } };
  const ok = info && (info.status === "approved" || info.status === "out");
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title="Gate passes" sub="Scan the pass on the borrower's phone or printout. Every scan is logged." />
      {scan ? <QrScanner onCode={(c) => void look(c)} onClose={() => setScan(false)} /> : (
        <Panel>
          <Button variant="primary" className="w-full py-4" onClick={() => setScan(true)}><ScanLine size={18} /> Scan a gate pass</Button>
          <div className="mt-3 flex gap-2"><input className={cx(inputCls, "font-mono")} value={code} onChange={(e) => setCode(e.target.value)} placeholder="Or type the code" /><Button onClick={() => void look(code)}>Check</Button></div>
        </Panel>
      )}
      {info && (
        <div className={cx("mt-4 rounded-3xl p-5", ok ? "bg-good-soft" : "bg-alert-soft")}>
          {info.status === "unknown" ? <p className="text-[16px] font-semibold text-alert">Not a valid gate pass. Don&apos;t let the equipment out.</p> : (
            <>
              <div className="mb-2 flex items-center gap-2"><Badge tone={ok ? "good" : "alert"}>{ok ? "Approved" : info.status === "returned" ? "Already returned" : "Not approved"}</Badge><span className="text-[13px] text-muted">{info.department}</span></div>
              <p className="text-[17px] font-semibold">{(info.items ?? []).map((i) => `${i.name}${i.quantity > 1 ? ` × ${i.quantity}` : ""}`).join(", ")}</p>
              <p className="mt-1 text-[14px]">{info.borrower}{info.approvedBy ? ` · approved by ${info.approvedBy}` : ""}</p>
              <p className="text-[14px]">Back by {info.to ? shortDate(info.to) : "—"}</p>
              {ok && <div className="mt-4 flex gap-2"><Button variant="primary" onClick={() => void mark("out")}><DoorOpen size={16} /> Leaving now</Button><Button onClick={() => void mark("in")}>Coming back in</Button></div>}
            </>
          )}
        </div>
      )}
    </div>
  );
}
