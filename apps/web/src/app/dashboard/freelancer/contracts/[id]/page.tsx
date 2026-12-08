"use client";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { RequireAuth } from "@/components/auth/require-auth";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type Contract = { id:string; contractNumber:string; title:string; description:string; scope:string; deliverables:string[]; totalAmountCents:number; currency:string; startAt:string; dueAt:string; revisionLimit:number; cancellationPolicy:string; termsSnapshot:string; status:string; sentAt:string|null; customerAcceptedAt:string|null; freelancerAcceptedAt:string|null; order?:{id:string;orderNumber:string;status:string}|null; freelancer:{name:string|null}; customer:{name:string|null} };
function money(cents:number,currency:string){ try{return new Intl.NumberFormat("en-BD",{style:"currency",currency,maximumFractionDigits:2}).format(cents/100);}catch{return `${currency} ${(cents/100).toFixed(2)}`;} }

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
        <div><p className="text-sm font-semibold uppercase tracking-[0.18em] text-electric-blue">Freelancer</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">Contract detail</h1></div>
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {loading || !item ? <p className="text-sm text-muted-foreground">Loading...</p> : (
          <Card><CardContent className="space-y-4 p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><div><p className="text-xl font-semibold text-navy">{item.title}</p><p className="mt-1 text-sm text-muted-foreground">{item.contractNumber} · {item.status}</p></div><p className="font-medium text-navy">{money(item.totalAmountCents, item.currency)}</p></div>
            <p className="text-sm"><span className="font-medium text-navy">Customer:</span> <span className="text-muted-foreground">{item.customer.name ?? "Customer"}</span></p>
            <div className="space-y-2 border-t border-border pt-4"><p className="text-sm font-medium text-navy">Scope</p><p className="text-sm leading-6 text-muted-foreground whitespace-pre-line">{item.scope}</p></div>
            <div className="space-y-2 text-sm"><p className="font-medium text-navy">Deliverables</p><ul className="list-disc pl-5 text-muted-foreground space-y-1">{(item.deliverables ?? []).map((d,i)=><li key={i}>{d}</li>)}</ul></div>
            <div className="grid gap-3 sm:grid-cols-2 text-sm border-t border-border pt-4"><p><span className="font-medium text-navy">Start:</span> <span className="text-muted-foreground">{new Date(item.startAt).toLocaleString()}</span></p><p><span className="font-medium text-navy">Due:</span> <span className="text-muted-foreground">{new Date(item.dueAt).toLocaleString()}</span></p><p><span className="font-medium text-navy">Revision limit:</span> <span className="text-muted-foreground">{item.revisionLimit}</span></p><p><span className="font-medium text-navy">Cancellation policy:</span> <span className="text-muted-foreground">{item.cancellationPolicy}</span></p></div>
            <div className="space-y-2 text-sm"><p className="font-medium text-navy">Terms snapshot</p><pre className="mt-2 whitespace-pre-wrap rounded-xl border border-border bg-muted p-3 text-xs text-muted-foreground">{item.termsSnapshot}</pre></div>
            <div className="space-y-1 text-xs text-muted-foreground">
              <p>Sent: {item.sentAt ? new Date(item.sentAt).toLocaleString() : "—"}</p>
              <p>Freelancer accepted: {item.freelancerAcceptedAt ? new Date(item.freelancerAcceptedAt).toLocaleString() : "—"}</p>
              <p>Customer accepted: {item.customerAcceptedAt ? new Date(item.customerAcceptedAt).toLocaleString() : "—"}</p>
            </div>
            {item.order ? <Alert>Order created: {item.order.orderNumber} ({item.order.status}) — <a className="underline" href={`/dashboard/freelancer/orders/${item.order.id}`}>Open order</a></Alert> : null}
            <div className="flex gap-2 flex-wrap border-t border-border pt-4">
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
