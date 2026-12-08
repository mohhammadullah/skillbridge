"use client";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { RequireAuth } from "@/components/auth/require-auth";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";

type Order = { id:string; orderNumber:string; status:string; startedAt:string|null; submittedAt:string|null; completedAt:string|null; cancelledAt:string|null; contract:{id:string;contractNumber:string;title:string;revisionLimit:number}; freelancer:{name:string|null} };
type Activity = { id:string; action:string; previousStatus:string|null; newStatus:string|null; message:string|null; createdAt:string; actor:{name:string|null;role:string} };

export default function CustomerOrderDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [item, setItem] = useState<Order | null>(null);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const load = async () => { setLoading(true); setError(null); try { const [r,a] = await Promise.all([fetch(`/api/orders/${params.id}`, { cache: "no-store" }), fetch(`/api/orders/${params.id}/activity`, { cache: "no-store" })]); const d = await r.json(); const ad = await a.json(); if (!r.ok) throw new Error(d?.message ?? "Failed"); if(!a.ok) throw new Error(ad?.message ?? "Failed"); setItem(d); setActivities(Array.isArray(ad)?ad:[]);} catch (e) { setError(e instanceof Error ? e.message : "Failed to load order"); } finally { setLoading(false); } };
  useEffect(() => { void load(); }, [params.id]);
  const act = async (action: "accept" | "revision" | "cancel") => { setError(null); try { const r = await fetch(`/api/orders/${params.id}/${action}`, { method:"PATCH", headers:{"content-type":"application/json"}, body: JSON.stringify(action==="revision"?{message}:{}) }); const d = await r.json(); if (!r.ok) throw new Error(d?.message ?? "Action failed"); if (action==="revision") setMessage(""); await load(); } catch (e) { setError(e instanceof Error ? e.message : "Action failed"); } };
  const pay = async () => { if (!item) return; setError(null); try { const r = await fetch(`/api/payments/orders/${item.id}/initiate`, { method:"POST", headers:{"content-type":"application/json"}, body:"{}" }); const d = await r.json().catch(()=>null) as { checkoutUrl?: string | null; message?: string } | null; if (!r.ok) throw new Error(d?.message ?? "Payment initiation failed"); const checkoutUrl = d?.checkoutUrl; if (!checkoutUrl) { router.push("/dashboard/customer/payments"); return; } window.location.href = checkoutUrl; } catch (e) { setError(e instanceof Error ? e.message : "Payment initiation failed"); } };
  return (
    <RequireAuth roles={["CUSTOMER","ADMIN"]}>
      <div className="space-y-6">
        <div><p className="text-sm font-semibold uppercase tracking-[0.18em] text-electric-blue">Customer</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">Order detail</h1></div>
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {loading ? <p className="text-sm text-muted-foreground">Loading order...</p> : null}
        {item ? <Card><CardContent className="p-6 space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div><p className="text-lg font-semibold text-navy">{item.contract.title}</p><p className="mt-1 text-sm text-muted-foreground">{item.orderNumber} · {item.contract.contractNumber}</p><p className="mt-1 text-sm text-muted-foreground">Freelancer: {item.freelancer.name ?? "Freelancer"} · Revisions allowed: {item.contract.revisionLimit}</p></div>
            <span className="inline-flex w-fit rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">{item.status}</span>
          </div>
          <div className="flex flex-wrap gap-2 border-t border-border pt-4">
            {item.status==="SUBMITTED" ? <Button size="sm" onClick={()=>void act("accept")}>Accept delivery</Button> : null}
            {(item.status==="REQUESTED" || item.status==="ACCEPTED" || item.status==="IN_PROGRESS" || item.status==="SUBMITTED") ? <Button size="sm" variant="outline" onClick={()=>void act("cancel")}>Cancel order</Button> : null}
            {item.status==="ACCEPTED" ? <Button size="sm" onClick={()=>void pay()}>Pay now</Button> : null}
            <Button size="sm" variant="outline" onClick={()=>router.push(`/dashboard/customer/disputes?orderId=${encodeURIComponent(item.id)}`)}>Open dispute</Button>
          </div>
          {item.status==="SUBMITTED" ? <div className="space-y-2 border-t border-border pt-4"><Label htmlFor="revision">Revision request message</Label><textarea id="revision" className="min-h-[96px] w-full rounded-lg border border-border bg-card px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" value={message} onChange={(e)=>setMessage(e.target.value)} placeholder="Describe what needs to change" /><Button size="sm" variant="outline" onClick={()=>void act("revision")} disabled={!message.trim()}>Request revision</Button></div> : null}
        </CardContent></Card> : null}

        <Card><CardContent className="p-6 space-y-3">
          <div><h2 className="text-lg font-semibold text-navy">Order activity</h2><p className="mt-1 text-sm text-muted-foreground">Status and action timeline.</p></div>
          {activities.length===0 ? <p className="text-sm text-muted-foreground">No activity yet.</p> : null}
          <div className="space-y-2">{activities.map((a)=>(<div key={a.id} className="rounded-xl border border-border bg-background p-3"><p className="text-sm font-medium text-navy">{a.action.replaceAll("_", " ")}{a.newStatus ? ` · ${a.newStatus}` : ""}</p><p className="mt-1 text-xs text-muted-foreground">{a.actor.name ?? "User"} ({a.actor.role}) · {new Date(a.createdAt).toLocaleString()}</p>{a.message ? <p className="mt-2 text-sm text-muted-foreground">{a.message}</p> : null}</div>))}</div>
        </CardContent></Card>
      </div>
    </RequireAuth>
  );
}
