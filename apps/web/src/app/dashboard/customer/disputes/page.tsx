"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type Dispute = { id: string; status: string; reason: string; description: string; createdAt: string; order: { orderNumber: string; status: string } };

export default function CustomerDisputesPage() {
  const sp = useSearchParams();
  const [items, setItems] = useState<Dispute[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [orderId, setOrderId] = useState(sp.get("orderId") ?? "");
  const [reason, setReason] = useState("SERVICE_NOT_DELIVERED");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  const load = async () => {
    const res = await fetch("/api/disputes/me", { cache: "no-store" });
    const data = await res.json();
    if (!res.ok) throw new Error((data as { message?: string })?.message ?? "Failed to load disputes");
    setItems(((data as { items?: Dispute[] }).items) ?? []);
  };
  useEffect(() => { void load().catch((e) => setError(e instanceof Error ? e.message : "Failed to load")); }, []);

  const submit = async () => {
    setSaving(true); setError(null); setSuccess(null);
    try {
      const res = await fetch("/api/disputes", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ orderId: orderId.trim(), reason, description: description.trim() }) });
      const data = await res.json();
      if (!res.ok) throw new Error((data as { message?: string })?.message ?? "Failed to open dispute");
      setSuccess("Dispute opened."); setOrderId(""); setDescription(""); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to open dispute"); } finally { setSaving(false); }
  };

  return (
    <div className="space-y-6">
      <div><p className="text-sm font-semibold uppercase tracking-[0.18em] text-electric-blue">Customer</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">Disputes</h1><p className="mt-2 text-sm leading-6 text-muted-foreground">Open disputes for eligible orders only. Participants and admins can view details. Financial decisions do not auto-refund.</p></div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {success ? <Alert>{success}</Alert> : null}
      <Card><CardContent className="p-6 space-y-4">
        <div><p className="font-semibold text-navy">Open dispute</p><p className="mt-1 text-sm text-muted-foreground">Provide the order ID and a clear description.</p></div>
        <div className="grid gap-4 sm:grid-cols-2"><div className="space-y-2"><label className="text-sm font-medium text-navy">Order ID (UUID)</label><Input placeholder="Order ID" value={orderId} onChange={(e) => setOrderId(e.target.value)} /></div><div className="space-y-2"><label className="text-sm font-medium text-navy">Reason</label><select className="flex h-10 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" value={reason} onChange={(e) => setReason(e.target.value)}><option value="SERVICE_NOT_DELIVERED">Service not delivered</option><option value="QUALITY_ISSUE">Quality issue</option><option value="PAYMENT_ISSUE">Payment issue</option><option value="COMMUNICATION_ISSUE">Communication issue</option><option value="OTHER">Other</option></select></div></div>
        <div className="space-y-2"><label className="text-sm font-medium text-navy">Description</label><Input placeholder="Describe the issue (min 10 characters)" value={description} onChange={(e) => setDescription(e.target.value)} /></div>
        <Button onClick={() => void submit()} disabled={saving || !orderId.trim() || description.trim().length < 10}>{saving ? "Submitting..." : "Open dispute"}</Button>
      </CardContent></Card>
      <div className="space-y-3">{items.map((d) => (
        <Card key={d.id}><CardContent className="p-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><div><p className="font-semibold text-navy">Order {d.order.orderNumber} · {d.status}</p><p className="mt-1 text-xs text-muted-foreground">{d.reason} · {new Date(d.createdAt).toLocaleString()}</p><p className="mt-2 text-sm text-muted-foreground">{d.description}</p></div><Button size="sm" variant="outline" asChild><Link href={`/dashboard/customer/disputes/${d.id}`}>View</Link></Button></CardContent></Card>
      ))}{items.length===0 ? <Card><CardContent className="py-12 text-center text-sm text-muted-foreground">No disputes.</CardContent></Card> : null}</div>
    </div>
  );
}
