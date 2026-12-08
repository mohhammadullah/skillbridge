"use client";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { RequireAuth } from "@/components/auth/require-auth";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";

type Contract = { id:string; contractNumber:string; title:string; description:string; scope:string; deliverables:string[]; totalAmountCents:number; currency:string; startAt:string; dueAt:string; revisionLimit:number; cancellationPolicy:string; termsSnapshot:string; status:string; sentAt:string|null; customerAcceptedAt:string|null; freelancerAcceptedAt:string|null; order?:{id:string;orderNumber:string;status:string}|null; freelancer:{name:string|null}; customer:{name:string|null} };
function money(cents:number,currency:string){ try{return new Intl.NumberFormat("en-BD",{style:"currency",currency,maximumFractionDigits:2}).format(cents/100);}catch{return `${currency} ${(cents/100).toFixed(2)}`;} }
function tone(s:string){ if(s==="ACTIVE"||s==="COMPLETED") return "bg-emerald-50 text-emerald-700 border-emerald-100"; if(s==="CANCELLED"||s==="REJECTED") return "bg-slate-100 text-slate-600 border-slate-200"; if(s==="SENT"||s==="PENDING_ACCEPTANCE") return "bg-blue-50 text-electric-blue border-blue-100"; return "bg-amber-50 text-amber-700 border-amber-100"; }

export default function FreelancerContractDetailPage() {
  const params = useParams<{ id: string }>();
  const [item, setItem] = useState<Contract | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy,setBusy]=useState<string|null>(null);
  const load = async () => { setLoading(true); setError(null); try { const r = await fetch(`/api/contracts/${params.id}`, { cache: "no-store" }); const d = await r.json().catch(()=>null); if (!r.ok) throw new Error((d as {message?:string}|null)?.message ?? "Failed to load contract"); setItem(d as Contract); } catch (e) { setError(e instanceof Error ? e.message : "Failed to load contract"); } finally { setLoading(false); } };
  useEffect(() => { void load(); }, [params.id]);
  const act = async (action: "send"|"accept"|"reject"|"cancel") => { setError(null); setBusy(action); const r = await fetch(`/api/contracts/${params.id}/${action}`, { method: "PATCH" }); const d = await r.json().catch(()=>null); if (!r.ok) { setError((d as {message?:string}|null)?.message ?? "Action failed"); setBusy(null); return; } await load(); setBusy(null); };
  return (
    <RequireAuth roles={["FREELANCER", "ADMIN"]}>
      <div className="space-y-6">
        <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-electric-blue">Freelancer</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Contract detail</h1><p className="mt-2 text-sm leading-6 text-muted-foreground">Review terms and manage contract actions.</p></div>
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {loading || !item ? <div className="h-40 animate-pulse rounded-2xl border bg-card" /> : (
          <Card><CardHeader><div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><div><div className="flex flex-wrap items-center gap-2"><CardTitle className="text-xl">{item.title}</CardTitle><span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${tone(item.status)}`}>{item.status.replaceAll("_"," ")}</span></div><CardDescription className="mt-2">{item.contractNumber} · Customer: {item.customer.name ?? "Customer"}</CardDescription></div><p className="text-lg font-semibold text-navy">{money(item.totalAmountCents, item.currency)}</p></div></CardHeader><CardContent className="space-y-5">
            <div className="space-y-2"><p className="text-sm font-medium text-navy">Scope</p><p className="text-sm leading-6 text-muted-foreground whitespace-pre-line">{item.scope}</p></div>
            <div className="space-y-2"><p className="text-sm font-medium text-navy">Deliverables</p><ul className="list-disc pl-5 text-sm text-muted-foreground space-y-1">{(item.deliverables ?? []).map((d,i)=><li key={i}>{d}</li>)}</ul></div>
            <div className="grid gap-3 sm:grid-cols-2 text-sm border-t border-border pt-4"><p><span className="font-medium text-navy">Start:</span> <span className="text-muted-foreground">{new Date(item.startAt).toLocaleString()}</span></p><p><span className="font-medium text-navy">Due:</span> <span className="text-muted-foreground">{new Date(item.dueAt).toLocaleString()}</span></p><p><span className="font-medium text-navy">Revision limit:</span> <span className="text-muted-foreground">{item.revisionLimit}</span></p><p><span className="font-medium text-navy">Cancellation policy:</span> <span className="text-muted-foreground">{item.cancellationPolicy}</span></p></div>
            <div className="space-y-2"><p className="text-sm font-medium text-navy">Terms snapshot</p><pre className="whitespace-pre-wrap rounded-xl border border-border bg-muted p-3 text-xs text-muted-foreground">{item.termsSnapshot}</pre></div>
            <div className="space-y-1 text-xs text-muted-foreground"><p>Sent: {item.sentAt ? new Date(item.sentAt).toLocaleString() : "—"}</p><p>Freelancer accepted: {item.freelancerAcceptedAt ? new Date(item.freelancerAcceptedAt).toLocaleString() : "—"}</p><p>Customer accepted: {item.customerAcceptedAt ? new Date(item.customerAcceptedAt).toLocaleString() : "—"}</p></div>
            {item.order ? <Alert>Order created: {item.order.orderNumber} ({item.order.status}) — <a className="underline font-medium" href={`/dashboard/freelancer/orders/${item.order.id}`}>Open order</a></Alert> : null}
            <div className="flex gap-2 flex-wrap border-t border-border pt-4">
              {item.status === "DRAFT" ? <Button disabled={busy==="send"} onClick={() => void act("send")}>Send for acceptance</Button> : null}
              {item.status === "PENDING_ACCEPTANCE" ? <><Button disabled={busy==="accept"} onClick={() => void act("accept")}>Accept contract</Button><Button variant="outline" disabled={busy==="reject"} onClick={() => void act("reject")}>Reject</Button><Button variant="outline" disabled={busy==="cancel"} onClick={() => void act("cancel")}>Cancel</Button></> : null}
              {item.status === "DRAFT" ? <Button variant="outline" disabled={busy==="cancel"} onClick={() => void act("cancel")}>Cancel draft</Button> : null}
            </div>
          </CardContent></Card>
        )}
      </div>
    </RequireAuth>
  );
}
