"use client";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { RequireAuth } from "@/components/auth/require-auth";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type Contract = { id:string; contractNumber:string; title:string; description:string; scope:string; deliverables:string[]; totalAmountCents:number; currency:string; startAt:string; dueAt:string; revisionLimit:number; cancellationPolicy:string; termsSnapshot:string; status:string; sentAt:string|null; customerAcceptedAt:string|null; freelancerAcceptedAt:string|null; order?:{id:string;orderNumber:string;status:string}|null; freelancer:{name:string|null}; customer:{name:string|null} };
function money(cents:number,currency:string){ try{return new Intl.NumberFormat("en-BD",{style:"currency",currency,maximumFractionDigits:2}).format(cents/100);}catch{return `${currency} ${(cents/100).toFixed(2)}`;} }

export default function CustomerContractDetailPage() {
  const params = useParams<{ id: string }>();
  const [item, setItem] = useState<Contract | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const load = async () => { setLoading(true); setError(null); try { const r = await fetch(`/api/contracts/${params.id}`, { cache: "no-store" }); const d = await r.json(); if (!r.ok) throw new Error(d?.message ?? "Failed"); setItem(d); } catch (e) { setError(e instanceof Error ? e.message : "Failed to load contract"); } finally { setLoading(false); } };
  useEffect(() => { void load(); }, [params.id]);
  const act = async (action: "accept" | "decline" | "cancel") => { setError(null); try { const r = await fetch(`/api/contracts/${params.id}/${action}`, { method: "PATCH" }); const d = await r.json(); if (!r.ok) throw new Error(d?.message ?? "Action failed"); await load(); } catch (e) { setError(e instanceof Error ? e.message : "Action failed"); } };
  return (
    <RequireAuth roles={["CUSTOMER","ADMIN"]}>
      <div className="space-y-6">
        <div><p className="text-sm font-semibold uppercase tracking-[0.18em] text-electric-blue">Customer</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">Contract detail</h1></div>
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {loading ? <p className="text-sm text-muted-foreground">Loading contract...</p> : null}
        {item ? <Card><CardContent className="p-6 space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between"><div><p className="text-lg font-semibold text-navy">{item.title}</p><p className="mt-1 text-sm text-muted-foreground">{item.contractNumber} · {money(item.totalAmountCents, item.currency)}</p><p className="mt-1 text-sm text-muted-foreground">Freelancer: {item.freelancer.name ?? "Freelancer"}</p></div><span className="inline-flex w-fit rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">{item.status}</span></div>
          <div className="grid gap-4 sm:grid-cols-2 border-t border-border pt-4 text-sm"><p><span className="font-medium text-navy">Start:</span> <span className="text-muted-foreground">{new Date(item.startAt).toLocaleString()}</span></p><p><span className="font-medium text-navy">Due:</span> <span className="text-muted-foreground">{new Date(item.dueAt).toLocaleString()}</span></p><p><span className="font-medium text-navy">Revision limit:</span> <span className="text-muted-foreground">{item.revisionLimit}</span></p>{item.order ? <p><span className="font-medium text-navy">Order:</span> <span className="text-muted-foreground">{item.order.orderNumber} ({item.order.status})</span></p> : null}</div>
          <div className="space-y-2 border-t border-border pt-4"><p className="text-sm font-medium text-navy">Scope</p><p className="text-sm leading-6 text-muted-foreground whitespace-pre-line">{item.scope}</p></div>
          {item.deliverables?.length ? <div className="space-y-2"><p className="text-sm font-medium text-navy">Deliverables</p><ul className="list-disc pl-5 text-sm text-muted-foreground space-y-1">{item.deliverables.map((d,i)=><li key={i}>{d}</li>)}</ul></div> : null}
          <div className="space-y-2"><p className="text-sm font-medium text-navy">Description</p><p className="text-sm leading-6 text-muted-foreground whitespace-pre-line">{item.description}</p></div>
          <div className="space-y-2"><p className="text-sm font-medium text-navy">Terms</p><p className="text-sm leading-6 text-muted-foreground whitespace-pre-line">{item.termsSnapshot}</p></div>
          <div className="flex flex-wrap gap-2 border-t border-border pt-4">
            {(item.status==="SENT" || item.status==="PENDING_ACCEPTANCE") ? <><Button size="sm" onClick={()=>void act("accept")}>Accept</Button><Button size="sm" variant="outline" onClick={()=>void act("decline")}>Decline</Button></> : null}
            {(item.status==="SENT" || item.status==="PENDING_ACCEPTANCE" || item.status==="ACCEPTED" || item.status==="ACTIVE") ? <Button size="sm" variant="outline" onClick={()=>void act("cancel")}>Cancel contract</Button> : null}
          </div>
        </CardContent></Card> : null}
      </div>
    </RequireAuth>
  );
}
