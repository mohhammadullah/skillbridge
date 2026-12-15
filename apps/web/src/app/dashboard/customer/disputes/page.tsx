"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";

type Dispute = { id: string; status: string; reason: string; description: string; createdAt: string; order: { orderNumber: string; status: string } };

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
        <div className="grid gap-4 sm:grid-cols-2"><div className="space-y-2"><label htmlFor="dispute-order-id" className="text-sm font-medium text-navy">Order ID (UUID)</label><Input id="dispute-order-id" placeholder="Order ID" value={orderId} onChange={(e) => setOrderId(e.target.value)} /></div><div className="space-y-2"><label htmlFor="dispute-reason" className="text-sm font-medium text-navy">Reason</label><Select id="dispute-reason" value={reason} onChange={(e) => setReason(e.target.value)}><option value="SERVICE_NOT_DELIVERED">Service not delivered</option><option value="QUALITY_ISSUE">Quality issue</option><option value="PAYMENT_ISSUE">Payment issue</option><option value="COMMUNICATION_ISSUE">Communication issue</option><option value="OTHER">Other</option></Select></div></div>
        <div className="space-y-2"><label htmlFor="dispute-description" className="text-sm font-medium text-navy">Description</label><Input id="dispute-description" placeholder="Describe the issue" value={description} onChange={(e) => setDescription(e.target.value)} /></div>
        <Button onClick={() => void submit()} disabled={saving || !orderId.trim() || description.trim().length < 10}>{saving ? "Submitting..." : "Open dispute"}</Button>
      </CardContent></Card>
      <div className="space-y-3">
        <h2 className="text-xl font-semibold text-navy">My disputes</h2>
        {loading ? <div className="space-y-3">{Array.from({length:3}).map((_,i)=><Skeleton key={i} className="h-24 rounded-2xl border border-border" />)}</div> : null}
        {!loading && items.length===0 ? <Card><CardContent className="py-14 text-center"><p className="font-semibold text-navy">No disputes</p><p className="mt-2 text-sm text-muted-foreground">Disputes you open will appear here.</p></CardContent></Card> : null}
        {items.map((d) => (
          <Card key={d.id}><CardContent className="p-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-navy">Order {d.order.orderNumber}</p><StatusBadge status={d.status} /></div><p className="mt-1 text-xs text-muted-foreground">{d.reason.replaceAll("_"," ")} · {new Date(d.createdAt).toLocaleString()}</p><p className="mt-2 text-sm leading-6 text-muted-foreground">{d.description}</p></div><Button size="sm" variant="outline" asChild><Link href={`/dashboard/customer/disputes/${d.id}`}>View</Link></Button></CardContent></Card>
        ))}
      </div>
    </div>
  );
}
