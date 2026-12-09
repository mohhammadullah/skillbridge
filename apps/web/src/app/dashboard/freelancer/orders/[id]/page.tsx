"use client";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { RequireAuth } from "@/components/auth/require-auth";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Label } from "@/components/ui/label";

type Order = { id:string; orderNumber:string; status:string; startedAt:string|null; submittedAt:string|null; completedAt:string|null; cancelledAt:string|null; payment:{status:string}|null; contract:{id:string;contractNumber:string;title:string;revisionLimit:number}; customer:{name:string|null} };
type Activity = { id:string; action:string; previousStatus:string|null; newStatus:string|null; message:string|null; createdAt:string; actor:{name:string|null;role:string} };
function tone(s:string){ if(s==="COMPLETED") return "bg-emerald-50 text-emerald-700 border-emerald-100"; if(s==="CANCELLED") return "bg-slate-100 text-slate-600 border-slate-200"; if(s==="IN_PROGRESS"||s==="DELIVERED") return "bg-blue-50 text-electric-blue border-blue-100"; return "bg-amber-50 text-amber-700 border-amber-100"; }

export default function FreelancerOrderDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [item, setItem] = useState<Order | null>(null);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy,setBusy]=useState<string|null>(null);
  const load = async () => { setLoading(true); setError(null); try { const [r, ar] = await Promise.all([fetch(`/api/orders/${params.id}`, { cache: "no-store" }), fetch(`/api/orders/${params.id}/activities`, { cache: "no-store" })]); const d = await r.json().catch(()=>null); const ad = await ar.json().catch(()=>null); if (!r.ok) throw new Error((d as {message?:string}|null)?.message ?? "Failed to load order"); if (!ar.ok) throw new Error((ad as {message?:string}|null)?.message ?? "Failed to load activity"); setItem(d as Order); setActivities(Array.isArray(ad)?ad:[]); } catch(e){ setError(e instanceof Error?e.message:"Failed to load order"); } finally { setLoading(false); } };
  useEffect(() => { void load(); }, [params.id]);
  const openConversation = async () => {
    const r = await fetch(`/api/conversations/order/${params.id}`, { method: "POST" });
    const d = await r.json().catch(()=>null);
    if (!r.ok) { setError((d as { message?: string }|null)?.message ?? "Failed to open conversation"); return; }
    router.push(`/dashboard/messages/${(d as { id: string }).id}`);
  };
  const act = async (action: "start"|"submit"|"cancel") => { setError(null); setBusy(action); const r = await fetch(`/api/orders/${params.id}/${action}`, { method:"PATCH", headers:{"content-type":"application/json"}, body: JSON.stringify({ message: message || undefined }) }); const d = await r.json().catch(()=>null); if(!r.ok){ setError((d as {message?:string}|null)?.message ?? "Action failed"); setBusy(null); return; } setMessage(""); await load(); setBusy(null); };
  return (
    <RequireAuth roles={["FREELANCER","ADMIN"]}>
      <div className="space-y-6">
        <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-electric-blue">Freelancer</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Order detail</h1><p className="mt-2 text-sm leading-6 text-muted-foreground">Manage delivery and track order progress.</p></div>
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {loading || !item ? <div className="h-40 animate-pulse rounded-2xl border bg-card" /> : (
          <>
            <Card><CardHeader><div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><div><div className="flex flex-wrap items-center gap-2"><CardTitle className="text-xl">{item.contract.title}</CardTitle><span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${tone(item.status)}`}>{item.status.replaceAll("_"," ")}</span></div><CardDescription className="mt-2">{item.orderNumber} · {item.contract.contractNumber} · Customer: {item.customer.name ?? "Customer"}</CardDescription></div><Button variant="outline" size="sm" onClick={() => void openConversation()}>Message</Button></div></CardHeader><CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 text-sm text-muted-foreground"><p><span className="font-medium text-foreground">Started:</span> {item.startedAt ? new Date(item.startedAt).toLocaleString() : "—"}</p><p><span className="font-medium text-foreground">Submitted:</span> {item.submittedAt ? new Date(item.submittedAt).toLocaleString() : "—"}</p><p><span className="font-medium text-foreground">Completed:</span> {item.completedAt ? new Date(item.completedAt).toLocaleString() : "—"}</p><p><span className="font-medium text-foreground">Cancelled:</span> {item.cancelledAt ? new Date(item.cancelledAt).toLocaleString() : "—"}</p></div>
              <div className="space-y-2"><Label>Message (optional for submit/cancel)</Label><textarea className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" rows={3} value={message} onChange={(e)=>setMessage(e.target.value)} placeholder="Add context for the customer (optional)" /></div>
              {item.payment?.status !== "SUCCEEDED" && !["COMPLETED","CANCELLED"].includes(item.status) ? <p className="text-sm text-amber-700">Payment must be successfully settled before work can start or be submitted.</p> : null}
              <div className="flex flex-wrap gap-2 border-t border-border pt-4">
                {(item.payment?.status === "SUCCEEDED" && (item.status === "CREATED" || item.status === "REVISION_REQUESTED")) ? <Button disabled={busy==="start"} onClick={() => void act("start")}>Start work</Button> : null}
                {item.payment?.status === "SUCCEEDED" && item.status === "IN_PROGRESS" ? <Button disabled={busy==="submit"} onClick={() => void act("submit")}>Submit work</Button> : null}
                {!["COMPLETED","CANCELLED"].includes(item.status) ? <Button variant="outline" disabled={busy==="cancel"} onClick={() => void act("cancel")}>Cancel order</Button> : null}
              </div>
            </CardContent></Card>
            <Card><CardHeader><CardTitle className="text-lg">Activity timeline</CardTitle><CardDescription>Order events and messages.</CardDescription></CardHeader><CardContent className="space-y-3">
              {activities.length === 0 ? <p className="text-sm text-muted-foreground">No activity yet.</p> : activities.map((a)=>(<div key={a.id} className="rounded-xl border border-border bg-slate-50/60 p-4 text-sm"><p className="font-medium text-navy">{a.action.replaceAll("_"," ")}{a.newStatus ? ` → ${a.newStatus.replaceAll("_"," ")}` : ""}</p><p className="mt-1 text-xs text-muted-foreground">{new Date(a.createdAt).toLocaleString()} · {a.actor.name ?? a.actor.role}</p>{a.message ? <p className="mt-2 text-muted-foreground whitespace-pre-line">{a.message}</p> : null}</div>))}
            </CardContent></Card>
          </>
        )}
      </div>
    </RequireAuth>
  );
}
