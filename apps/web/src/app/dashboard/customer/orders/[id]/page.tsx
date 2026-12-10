"use client";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { RequireAuth } from "@/components/auth/require-auth";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Label } from "@/components/ui/label";

type Order = { id:string; orderNumber:string; status:string; startedAt:string|null; submittedAt:string|null; completedAt:string|null; cancelledAt:string|null; payment:{status:string;isTestMode?:boolean}|null; contract:{id:string;contractNumber:string;title:string;revisionLimit:number}; freelancer:{name:string|null} };
type Activity = { id:string; action:string; previousStatus:string|null; newStatus:string|null; message:string|null; createdAt:string; actor:{name:string|null;role:string} };
function tone(s:string){ if(s==="COMPLETED") return "bg-emerald-50 text-emerald-700 border-emerald-100"; if(s==="CANCELLED") return "bg-slate-100 text-slate-600 border-slate-200"; if(s==="IN_PROGRESS"||s==="SUBMITTED"||s==="DELIVERED") return "bg-blue-50 text-electric-blue border-blue-100"; return "bg-amber-50 text-amber-700 border-amber-100"; }

export default function CustomerOrderDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [item, setItem] = useState<Order | null>(null);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy,setBusy]=useState<string|null>(null);
  const load = async () => { setLoading(true); setError(null); try { const [r,a] = await Promise.all([fetch(`/api/orders/${params.id}`, { cache: "no-store" }), fetch(`/api/orders/${params.id}/activities`, { cache: "no-store" })]); const d = await r.json().catch(()=>null); const ad = await a.json().catch(()=>null); if (!r.ok) throw new Error((d as {message?:string}|null)?.message ?? "Failed to load order"); if(!a.ok) throw new Error((ad as {message?:string}|null)?.message ?? "Failed to load activity"); setItem(d as Order); setActivities(Array.isArray(ad)?ad:[]);} catch (e) { setError(e instanceof Error ? e.message : "Failed to load order"); } finally { setLoading(false); } };
  useEffect(() => { void load(); }, [params.id]);
  const openConversation = async () => { const r = await fetch(`/api/conversations/order/${params.id}`, { method: "POST" }); const d = await r.json().catch(()=>null); if (!r.ok) { setError((d as {message?:string}|null)?.message ?? "Failed to open conversation"); return; } router.push(`/dashboard/messages/${(d as {id:string}).id}`); };
  const act = async (action: "complete" | "request-revision" | "cancel") => { setError(null); setBusy(action); try { const r = await fetch(`/api/orders/${params.id}/${action}`, { method:"PATCH", headers:{"content-type":"application/json"}, body: JSON.stringify(action==="request-revision"?{message}:{}) }); const d = await r.json().catch(()=>null); if (!r.ok) throw new Error((d as {message?:string}|null)?.message ?? "Action failed"); if (action==="request-revision") setMessage(""); await load(); } catch (e) { setError(e instanceof Error ? e.message : "Action failed"); } finally { setBusy(null); } };
  const pay = async () => { if (!item) return; setError(null); setBusy("pay"); try { const r = await fetch(`/api/payments/orders/${item.id}/initiate`, { method:"POST", headers:{"content-type":"application/json"}, body:"{}" }); const d = await r.json().catch(()=>null) as { checkoutUrl?: string | null; message?: string } | null; if (!r.ok) throw new Error(d?.message ?? "Payment initiation failed"); const checkoutUrl = d?.checkoutUrl; if (!checkoutUrl) { router.push("/dashboard/customer/payments"); return; } window.location.href = checkoutUrl; } catch (e) { setError(e instanceof Error ? e.message : "Payment initiation failed"); } finally { setBusy(null); } };
  return (
    <RequireAuth roles={["CUSTOMER","ADMIN"]}>
      <div className="space-y-6">
        <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-electric-blue">Customer</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Order detail</h1><p className="mt-2 text-sm leading-6 text-muted-foreground">Review delivery, request revisions, or complete the order.</p></div>
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {loading || !item ? <div className="h-40 animate-pulse rounded-2xl border bg-card" /> : (
          <>
            <Card><CardHeader><div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><div><div className="flex flex-wrap items-center gap-2"><CardTitle className="text-xl">{item.contract.title}</CardTitle><span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${tone(item.status)}`}>{item.status.replaceAll("_"," ")}</span></div><CardDescription className="mt-2">{item.orderNumber} · {item.contract.contractNumber} · Freelancer: {item.freelancer.name ?? "Freelancer"} · Revisions allowed: {item.contract.revisionLimit}</CardDescription></div><Button variant="outline" size="sm" onClick={() => void openConversation()}>Message</Button></div></CardHeader><CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 text-sm text-muted-foreground"><p><span className="font-medium text-foreground">Started:</span> {item.startedAt ? new Date(item.startedAt).toLocaleString() : "—"}</p><p><span className="font-medium text-foreground">Submitted:</span> {item.submittedAt ? new Date(item.submittedAt).toLocaleString() : "—"}</p><p><span className="font-medium text-foreground">Completed:</span> {item.completedAt ? new Date(item.completedAt).toLocaleString() : "—"}</p><p><span className="font-medium text-foreground">Cancelled:</span> {item.cancelledAt ? new Date(item.cancelledAt).toLocaleString() : "—"}</p></div>
              <div className="flex flex-wrap gap-2 border-t border-border pt-4">
                {item.status==="SUBMITTED" && item.payment?.status==="SUCCEEDED" ? <Button disabled={busy==="complete"} onClick={()=>void act("complete")}>Accept delivery</Button> : null}
                {(item.status==="REQUESTED" || item.status==="ACCEPTED" || item.status==="IN_PROGRESS" || item.status==="SUBMITTED") ? <Button variant="outline" disabled={busy==="cancel"} onClick={()=>void act("cancel")}>Cancel order</Button> : null}
                {item.status==="CREATED" && item.payment?.status!=="SUCCEEDED" ? <Button disabled={busy==="pay"} onClick={()=>void pay()}>Pay now</Button> : null}
                {item.payment?.status==="SUCCEEDED" ? <span className="inline-flex items-center rounded-full border border-emerald-100 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">PAID{item.payment?.isTestMode ? " (TEST)" : ""}</span> : null}
                <Button variant="outline" onClick={()=>router.push(`/dashboard/customer/disputes?orderId=${encodeURIComponent(item.id)}`)}>Open dispute</Button>
              </div>
              {item.status==="SUBMITTED" && item.payment?.status==="SUCCEEDED" ? <div className="space-y-2 border-t border-border pt-4"><Label htmlFor="revision">Request a revision</Label><textarea id="revision" className="min-h-[96px] w-full rounded-lg border border-border bg-card px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" value={message} onChange={(e)=>setMessage(e.target.value)} placeholder="Describe what needs to change" /><Button variant="outline" onClick={()=>void act("request-revision")} disabled={!message.trim() || busy==="request-revision"}>{busy==="request-revision"?"Sending...":"Request revision"}</Button></div> : null}
            </CardContent></Card>
            <Card><CardHeader><CardTitle className="text-lg">Order activity</CardTitle><CardDescription>Status and action timeline.</CardDescription></CardHeader><CardContent className="space-y-3">{activities.length===0 ? <p className="text-sm text-muted-foreground">No activity yet.</p> : activities.map((a)=>(<div key={a.id} className="rounded-xl border border-border bg-slate-50/60 p-4 text-sm"><p className="font-medium text-navy">{a.action.replaceAll("_", " ")}{a.newStatus ? ` → ${a.newStatus.replaceAll("_"," ")}` : ""}</p><p className="mt-1 text-xs text-muted-foreground">{a.actor.name ?? "User"} ({a.actor.role}) · {new Date(a.createdAt).toLocaleString()}</p>{a.message ? <p className="mt-2 text-muted-foreground whitespace-pre-line">{a.message}</p> : null}</div>))}</CardContent></Card>
          </>
        )}
      </div>
    </RequireAuth>
  );
}
