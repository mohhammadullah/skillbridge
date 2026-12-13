"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type Dispute = { id: string; status: string; reason: string; description: string; createdAt: string; order: { orderNumber: string; status: string } };
function tone(s:string){ if(s==="RESOLVED") return "bg-emerald-50 text-emerald-700 border-emerald-100"; if(s==="REJECTED"||s==="CLOSED") return "bg-slate-100 text-slate-600 border-slate-200"; if(s==="UNDER_REVIEW") return "bg-blue-50 text-electric-blue border-blue-100"; return "bg-amber-50 text-amber-700 border-amber-100"; }

export default function CustomerDisputesPage() {
  const sp = useSearchParams();
  const [items, setItems] = useState<Dispute[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [orderId, setOrderId] = useState(sp.get("orderId") ?? "");
  const [reason, setReason] = useState("SERVICE_NOT_DELIVERED");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/disputes/me", { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error((data as { message?: string } | null)?.message ?? "Failed to load disputes");
      setItems((((data as { items?: Dispute[] } | null)?.items) ?? []));
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to load disputes"); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);

  const submit = async () => {
    setSaving(true); setError(null); setSuccess(null);
    try {
      const res = await fetch("/api/disputes", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ orderId: orderId.trim(), reason, description: description.trim() }) });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error((data as { message?: string } | null)?.message ?? "Failed to open dispute");
      setSuccess("Dispute opened."); setOrderId(""); setDescription(""); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to open dispute"); } finally { setSaving(false); }
  };

  return (
    <div className="space-y-6">
      <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-electric-blue">Customer</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Disputes</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Open disputes for eligible orders only. Financial decisions do not auto-refund.</p></div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {success ? <Alert>{success}</Alert> : null}
      <Card><CardHeader><CardTitle as="h2" className="text-lg">Open a dispute</CardTitle><CardDescription>Provide the order ID and a clear description (minimum 10 characters).</CardDescription></CardHeader><CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2"><div className="space-y-2"><label htmlFor="dispute-order-id" className="text-sm font-medium text-navy">Order ID (UUID)</label><Input id="dispute-order-id" placeholder="Order ID" value={orderId} onChange={(e) => setOrderId(e.target.value)} /></div><div className="space-y-2"><label htmlFor="dispute-reason" className="text-sm font-medium text-navy">Reason</label><select id="dispute-reason" className="flex h-10 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" value={reason} onChange={(e) => setReason(e.target.value)}><option value="SERVICE_NOT_DELIVERED">Service not delivered</option><option value="QUALITY_ISSUE">Quality issue</option><option value="PAYMENT_ISSUE">Payment issue</option><option value="COMMUNICATION_ISSUE">Communication issue</option><option value="OTHER">Other</option></select></div></div>
        <div className="space-y-2"><label htmlFor="dispute-description" className="text-sm font-medium text-navy">Description</label><Input id="dispute-description" placeholder="Describe the issue" value={description} onChange={(e) => setDescription(e.target.value)} /></div>
        <Button onClick={() => void submit()} disabled={saving || !orderId.trim() || description.trim().length < 10}>{saving ? "Submitting..." : "Open dispute"}</Button>
      </CardContent></Card>
      <div className="space-y-3">
        <h2 className="text-xl font-semibold text-navy">My disputes</h2>
        {loading ? <div className="space-y-3">{Array.from({length:3}).map((_,i)=><div key={i} className="h-24 animate-pulse rounded-2xl border bg-card" />)}</div> : null}
        {!loading && items.length===0 ? <Card><CardContent className="py-14 text-center"><p className="font-semibold text-navy">No disputes</p><p className="mt-2 text-sm text-muted-foreground">Disputes you open will appear here.</p></CardContent></Card> : null}
        {items.map((d) => (
          <Card key={d.id}><CardContent className="p-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-navy">Order {d.order.orderNumber}</p><span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${tone(d.status)}`}>{d.status.replaceAll("_"," ")}</span></div><p className="mt-1 text-xs text-muted-foreground">{d.reason.replaceAll("_"," ")} · {new Date(d.createdAt).toLocaleString()}</p><p className="mt-2 text-sm leading-6 text-muted-foreground">{d.description}</p></div><Button size="sm" variant="outline" asChild><Link href={`/dashboard/customer/disputes/${d.id}`}>View</Link></Button></CardContent></Card>
        ))}
      </div>
    </div>
  );
}
