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
  const load = async () => { setLoading(true); setError(null); try { const [r, ar] = await Promise.all([fetch(`/api/orders/${params.id}`, { cache: "no-store" }), fetch(`/api/orders/${params.id}/activities`, { cache: "no-store" })]); const d = await r.json(); const ad = await ar.json(); if (!r.ok) throw new Error(d?.message ?? "Failed"); if (!ar.ok) throw new Error(ad?.message ?? "Failed"); setItem(d); setActivities(Array.isArray(ad)?ad:[]); } catch(e){ setError(e instanceof Error?e.message:"Failed to load"); } finally { setLoading(false); } };
  useEffect(() => { void load(); }, [params.id]);
  const initiatePayment = async () => {
    setError(null);
    const r = await fetch(`/api/payments/orders/${params.id}/initiate`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({}) });
    const d = await r.json();
    if (!r.ok) { setError((d as { message?: string })?.message ?? "Failed to initiate payment"); return; }
    const checkoutUrl = (d as { checkoutUrl?: string | null }).checkoutUrl;
    if (checkoutUrl) { window.location.href = checkoutUrl; return; }
    setError("Payment initiation was accepted by server but no checkout URL was returned. Payment was not marked as successful.");
  };
  const openConversation = async () => {
    const r = await fetch(`/api/conversations/order/${params.id}`, { method: "POST" });
    const d = await r.json();
    if (!r.ok) { setError((d as { message?: string })?.message ?? "Failed to open conversation"); return; }
    router.push(`/dashboard/messages/${(d as { id: string }).id}`);
  };
  const act = async (action: "request-revision"|"complete"|"cancel") => { setError(null); const r = await fetch(`/api/orders/${params.id}/${action}`, { method:"PATCH", headers:{"content-type":"application/json"}, body: JSON.stringify({ message: message || undefined }) }); const d = await r.json().catch(()=>({})); if(!r.ok){ setError(d?.message ?? "Action failed"); return; } setMessage(""); await load(); };
  return (
    <RequireAuth roles={["CUSTOMER","ADMIN"]}>
      <div className="space-y-6">
        <div><p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Customer</p><h1 className="text-navy mt-2 text-3xl font-bold tracking-tight">Order detail</h1></div>
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {loading || !item ? <p className="text-muted-foreground text-sm">Loading...</p> : (
          <>
            <Card><CardContent className="space-y-4 p-6">
              <div><div className="flex items-start justify-between gap-3"><p className="text-navy text-xl font-semibold">{item.contract.title}</p><div className="flex gap-2"><Button variant="outline" size="sm" onClick={() => void initiatePayment()}>Pay</Button><Button variant="outline" size="sm" onClick={() => void openConversation()}>Message</Button></div></div><p className="text-muted-foreground text-sm">{item.orderNumber} · {item.status} · {item.contract.contractNumber}</p></div>
              <p className="text-sm"><span className="font-medium">Freelancer:</span> {item.freelancer.name ?? "Freelancer"}</p>
              <p className="text-sm"><span className="font-medium">Revision limit:</span> {item.contract.revisionLimit}</p>
              <div className="space-y-2"><Label>Message (optional for revision/cancel)</Label><textarea className="border-input bg-card w-full rounded-md border px-3 py-2 text-sm" rows={3} value={message} onChange={(e)=>setMessage(e.target.value)} /></div>
              <div className="flex flex-wrap gap-2">
                {item.status === "SUBMITTED" ? <Button onClick={() => void act("complete")}>Confirm completion</Button> : null}
                {item.status === "SUBMITTED" ? <Button variant="outline" onClick={() => void act("request-revision")}>Request revision</Button> : null}
                {!["COMPLETED","CANCELLED"].includes(item.status) ? <Button variant="outline" onClick={() => void act("cancel")}>Cancel order</Button> : null}
              </div>
            </CardContent></Card>
            <Card><CardContent className="p-6 space-y-3">
              <p className="text-navy font-semibold">Activity timeline</p>
              {activities.length === 0 ? <p className="text-muted-foreground text-sm">No activity yet.</p> : activities.map((a)=>(<div key={a.id} className="border-l pl-3 text-sm"><p className="font-medium">{a.action} {a.newStatus ? `→ ${a.newStatus}` : ""}</p><p className="text-muted-foreground text-xs">{new Date(a.createdAt).toLocaleString()} · {a.actor.name ?? a.actor.role}</p>{a.message ? <p className="text-muted-foreground">{a.message}</p> : null}</div>))}
            </CardContent></Card>
          </>
        )}
      </div>
    </RequireAuth>
  );
}
