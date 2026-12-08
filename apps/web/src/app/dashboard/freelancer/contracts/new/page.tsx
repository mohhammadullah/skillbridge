"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { RequireAuth } from "@/components/auth/require-auth";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function NewContractForm() {
  const router = useRouter();
  const sp = useSearchParams();
  const [form, setForm] = useState({
    bookingId: sp.get("bookingId") ?? "",
    title: "Service contract",
    description: "Contract created from an accepted booking.",
    scope: "Deliver the agreed service as discussed in the booking.",
    deliverables: "Completed service delivery",
    totalAmountCents: 1500,
    currency: "BDT",
    startAt: "2026-12-10T00:00:00.000Z",
    dueAt: "2026-12-15T00:00:00.000Z",
    revisionLimit: 1,
    cancellationPolicy: "Either party may cancel before work starts with written notice.",
    terms: "Both parties agree to the scope, deliverables, timeline, and amount.",
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (k: string, v: string | number) => setForm((p) => ({ ...p, [k]: v }));
  const submit = async () => {
    setSaving(true); setError(null);
    try {
      const res = await fetch("/api/contracts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...form, totalAmountCents: Number(form.totalAmountCents), revisionLimit: Number(form.revisionLimit), deliverables: form.deliverables.split("\n").map(s=>s.trim()).filter(Boolean) }) });
      const data = await res.json().catch(()=>null);
      if (!res.ok) throw new Error((data as {message?:string}|null)?.message ?? "Failed to create contract");
      router.push(`/dashboard/freelancer/contracts/${(data as {id:string}).id}`);
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to create contract"); }
    finally { setSaving(false); }
  };
  return (
    <div className="space-y-6">
      <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-electric-blue">Freelancer</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Create contract</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Create a booking-based contract draft for an accepted booking.</p></div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">Contract draft</CardTitle><CardDescription>Fill in the terms clearly before sending for acceptance.</CardDescription></CardHeader><CardContent className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2 sm:col-span-2"><Label>Booking ID (accepted booking)</Label><Input value={form.bookingId} onChange={(e)=>set("bookingId", e.target.value)} placeholder="Booking UUID" /></div>
          <div className="space-y-2 sm:col-span-2"><Label>Title</Label><Input value={form.title} onChange={(e)=>set("title", e.target.value)} /></div>
          <div className="space-y-2 sm:col-span-2"><Label>Description</Label><textarea className="min-h-[96px] w-full rounded-lg border border-border bg-card px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" rows={3} value={form.description} onChange={(e)=>set("description", e.target.value)} /></div>
          <div className="space-y-2 sm:col-span-2"><Label>Scope</Label><textarea className="min-h-[96px] w-full rounded-lg border border-border bg-card px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" rows={3} value={form.scope} onChange={(e)=>set("scope", e.target.value)} /></div>
          <div className="space-y-2 sm:col-span-2"><Label>Deliverables (one per line)</Label><textarea className="min-h-[96px] w-full rounded-lg border border-border bg-card px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" rows={3} value={form.deliverables} onChange={(e)=>set("deliverables", e.target.value)} /></div>
          <div className="space-y-2"><Label>Total amount (minor units)</Label><Input type="number" value={form.totalAmountCents} onChange={(e)=>set("totalAmountCents", Number(e.target.value))} /></div>
          <div className="space-y-2"><Label>Currency</Label><Input value={form.currency} onChange={(e)=>set("currency", e.target.value)} /></div>
          <div className="space-y-2"><Label>Start at (ISO)</Label><Input value={form.startAt} onChange={(e)=>set("startAt", e.target.value)} /></div>
          <div className="space-y-2"><Label>Due at (ISO)</Label><Input value={form.dueAt} onChange={(e)=>set("dueAt", e.target.value)} /></div>
          <div className="space-y-2"><Label>Revision limit</Label><Input type="number" value={form.revisionLimit} onChange={(e)=>set("revisionLimit", Number(e.target.value))} /></div>
          <div className="space-y-2"><Label>Cancellation policy</Label><textarea className="min-h-[96px] w-full rounded-lg border border-border bg-card px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" rows={2} value={form.cancellationPolicy} onChange={(e)=>set("cancellationPolicy", e.target.value)} /></div>
          <div className="space-y-2 sm:col-span-2"><Label>Terms</Label><textarea className="min-h-[96px] w-full rounded-lg border border-border bg-card px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" rows={3} value={form.terms} onChange={(e)=>set("terms", e.target.value)} /></div>
        </div>
        <Button onClick={() => void submit()} disabled={saving || !form.bookingId}>{saving ? "Creating..." : "Create draft contract"}</Button>
      </CardContent></Card>
    </div>
  );
}

export default function NewContractPage() {
  return <RequireAuth roles={["FREELANCER"]}><Suspense fallback={<p className="text-sm text-muted-foreground">Loading...</p>}><NewContractForm /></Suspense></RequireAuth>;
}
