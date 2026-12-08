"use client";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { RequireAuth } from "@/components/auth/require-auth";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";

type Order = { id:string; orderNumber:string; status:string; startedAt:string|null; submittedAt:string|null; completedAt:string|null; cancelledAt:string|null; contract:{id:string;contractNumber:string;title:string;revisionLimit:number}; customer:{name:string|null} };
type Activity = { id:string; action:string; previousStatus:string|null; newStatus:string|null; message:string|null; createdAt:string; actor:{name:string|null;role:string} };

export default function FreelancerOrderDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [item, setItem] = useState<Order | null>(null);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const load = async () => { setLoading(true); setError(null); try { const [r, ar] = await Promise.all([fetch(`/api/orders/${params.id}`, { cache: "no-store" }), fetch(`/api/orders/${params.id}/activities`, { cache: "no-store" })]); const d = await r.json(); const ad = await ar.json(); if (!r.ok) throw new Error(d?.message ?? "Failed"); if (!ar.ok) throw new Error(ad?.message ?? "Failed"); setItem(d); setActivities(Array.isArray(ad)?ad:[]); } catch(e){ setError(e instanceof Error?e.message:"Failed to load"); } finally { setLoading(false); } };
  useEffect(() => { void load(); }, [params.id]);
  const openConversation = async () => {
    const r = await fetch(`/api/conversations/order/${params.id}`, { method: "POST" });
    const d = await r.json();
    if (!r.ok) { setError((d as { message?: string })?.message ?? "Failed to open conversation"); return; }
    router.push(`/dashboard/messages/${(d as { id: string }).id}`);
  };
  const act = async (action: "start"|"submit"|"cancel") => { setError(null); const r = await fetch(`/api/orders/${params.id}/${action}`, { method:"PATCH", headers:{"content-type":"application/json"}, body: JSON.stringify({ message: message || undefined }) }); const d = await r.json().catch(()=>({})); if(!r.ok){ setError(d?.message ?? "Action failed"); return; } setMessage(""); await load(); };
  return (
    <RequireAuth roles={["FREELANCER","ADMIN"]}>
      <div className="space-y-6">
        <div><p className="text-sm font-semibold uppercase tracking-[0.18em] text-electric-blue">Freelancer</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">Order detail</h1></div>
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {loading || !item ? <p className="text-sm text-muted-foreground">Loading...</p> : (
          <>
            <Card><CardContent className="space-y-4 p-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><div><p className="text-xl font-semibold text-navy">{item.contract.title}</p><p className="mt-1 text-sm text-muted-foreground">{item.orderNumber} · {item.status} · {item.contract.contractNumber}</p><p className="mt-1 text-sm text-muted-foreground"><span className="font-medium text-foreground">Customer:</span> {item.customer.name ?? "Customer"}</p></div><Button variant="outline" size="sm" onClick={() => void openConversation()}>Message</Button></div>
              <div className="space-y-2"><Label>Message (optional for submit/cancel)</Label><textarea className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" rows={3} value={message} onChange={(e)=>setMessage(e.target.value)} /></div>
              <div className="flex flex-wrap gap-2">
                {(item.status === "CREATED" || item.status === "REVISION_REQUESTED") ? <Button onClick={() => void act("start")}>Start work</Button> : null}
                {item.status === "IN_PROGRESS" ? <Button onClick={() => void act("submit")}>Submit work</Button> : null}
                {!["COMPLETED","CANCELLED"].includes(item.status) ? <Button variant="outline" onClick={() => void act("cancel")}>Cancel order</Button> : null}
              </div>
            </CardContent></Card>
            <Card><CardContent className="p-6 space-y-3">
              <p className="font-semibold text-navy">Activity timeline</p>
              {activities.length === 0 ? <p className="text-sm text-muted-foreground">No activity yet.</p> : activities.map((a)=>(<div key={a.id} className="rounded-xl border border-border bg-background p-3 text-sm"><p className="font-medium text-navy">{a.action}{a.newStatus ? ` -> ${a.newStatus}` : ""}</p><p className="mt-1 text-xs text-muted-foreground">{new Date(a.createdAt).toLocaleString()} · {a.actor.name ?? a.actor.role}</p>{a.message ? <p className="mt-2 text-muted-foreground">{a.message}</p> : null}</div>))}
            </CardContent></Card>
          </>
        )}
      </div>
    </RequireAuth>
  );
}
