"use client";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { RequireAuth } from "@/components/auth/require-auth";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type Contract = { id:string; contractNumber:string; title:string; description:string; scope:string; deliverables:string[]; totalAmountCents:number; currency:string; startAt:string; dueAt:string; revisionLimit:number; cancellationPolicy:string; termsSnapshot:string; status:string; sentAt:string|null; customerAcceptedAt:string|null; freelancerAcceptedAt:string|null; order?:{id:string;orderNumber:string;status:string}|null; freelancer:{name:string|null}; customer:{name:string|null} };

export default function FreelancerContractDetailPage() {
  const params = useParams<{ id: string }>();
  const [item, setItem] = useState<Contract | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const load = async () => { setLoading(true); setError(null); try { const r = await fetch(`/api/contracts/${params.id}`, { cache: "no-store" }); const d = await r.json(); if (!r.ok) throw new Error(d?.message ?? "Failed"); setItem(d); } catch (e) { setError(e instanceof Error ? e.message : "Failed to load"); } finally { setLoading(false); } };
  useEffect(() => { void load(); }, [params.id]);
  const act = async (action: "send"|"accept"|"reject"|"cancel") => { setError(null); const r = await fetch(`/api/contracts/${params.id}/${action}`, { method: "PATCH" }); const d = await r.json().catch(()=>({})); if (!r.ok) { setError(d?.message ?? "Action failed"); return; } await load(); };
  return (
    <RequireAuth roles={["FREELANCER", "ADMIN"]}>
      <div className="space-y-6">
        <div><p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Freelancer</p><h1 className="text-navy mt-2 text-3xl font-bold tracking-tight">Contract detail</h1></div>
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {loading || !item ? <p className="text-muted-foreground text-sm">Loading...</p> : (
          <Card><CardContent className="space-y-4 p-6">
            <div className="flex items-start justify-between gap-4"><div><p className="text-navy text-xl font-semibold">{item.title}</p><p className="text-muted-foreground text-sm">{item.contractNumber} · {item.status}</p></div><p className="font-medium">{item.currency} {(item.totalAmountCents/100).toFixed(2)}</p></div>
            <p className="text-sm"><span className="font-medium">Customer:</span> {item.customer.name ?? "Customer"}</p>
            <p className="text-sm"><span className="font-medium">Scope:</span> {item.scope}</p>
            <div className="text-sm"><span className="font-medium">Deliverables:</span><ul className="list-disc pl-5">{(item.deliverables ?? []).map((d,i)=><li key={i}>{d}</li>)}</ul></div>
            <p className="text-sm"><span className="font-medium">Timeline:</span> {new Date(item.startAt).toLocaleString()} → {new Date(item.dueAt).toLocaleString()}</p>
            <p className="text-sm"><span className="font-medium">Revision limit:</span> {item.revisionLimit}</p>
            <p className="text-sm"><span className="font-medium">Cancellation policy:</span> {item.cancellationPolicy}</p>
            <div className="text-sm"><span className="font-medium">Terms snapshot:</span><pre className="bg-muted mt-2 whitespace-pre-wrap rounded-md p-3 text-xs">{item.termsSnapshot}</pre></div>
            <div className="text-muted-foreground text-xs space-y-1">
              <p>Sent: {item.sentAt ? new Date(item.sentAt).toLocaleString() : "—"}</p>
              <p>Freelancer accepted: {item.freelancerAcceptedAt ? new Date(item.freelancerAcceptedAt).toLocaleString() : "—"}</p>
              <p>Customer accepted: {item.customerAcceptedAt ? new Date(item.customerAcceptedAt).toLocaleString() : "—"}</p>
            </div>
            {item.order ? <Alert variant="success">Order created: {item.order.orderNumber} ({item.order.status}) — <a className="underline" href={`/dashboard/freelancer/orders/${item.order.id}`}>Open order</a></Alert> : null}
            <div className="flex gap-2 flex-wrap">
              {item.status === "DRAFT" ? <Button onClick={() => void act("send")}>Send for acceptance</Button> : null}
              {item.status === "PENDING_ACCEPTANCE" ? <><Button onClick={() => void act("accept")}>Accept contract</Button><Button variant="outline" onClick={() => void act("reject")}>Reject</Button><Button variant="outline" onClick={() => void act("cancel")}>Cancel</Button></> : null}
              {item.status === "DRAFT" ? <Button variant="outline" onClick={() => void act("cancel")}>Cancel draft</Button> : null}
            </div>
          </CardContent></Card>
        )}
      </div>
    </RequireAuth>
  );
}
