"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type Report = { id: string; targetType: string; targetId: string; reason: string; description: string | null; status: string; resolutionNote: string | null; createdAt: string };

export default function CustomerReportsPage() {
  const sp = useSearchParams();
  const [items, setItems] = useState<Report[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [targetType, setTargetType] = useState(sp.get("targetType") ?? "USER");
  const [targetId, setTargetId] = useState(sp.get("targetId") ?? "");
  const [reason, setReason] = useState(sp.get("reason") ?? "SPAM");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  const load = async () => {
    const res = await fetch("/api/reports/me", { cache: "no-store" });
    const data = await res.json();
    if (!res.ok) throw new Error((data as { message?: string })?.message ?? "Failed to load reports");
    setItems(((data as { items?: Report[] }).items) ?? []);
  };
  useEffect(() => { void load().catch((e) => setError(e instanceof Error ? e.message : "Failed to load")); }, []);

  const submit = async () => {
    setSaving(true); setError(null); setSuccess(null);
    try {
      const res = await fetch("/api/reports", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ targetType, targetId: targetId.trim(), reason, description: description.trim() || undefined }) });
      const data = await res.json();
      if (!res.ok) throw new Error((data as { message?: string })?.message ?? "Failed to submit report");
      setSuccess("Report submitted."); setTargetId(""); setDescription(""); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to submit report"); } finally { setSaving(false); }
  };

  return (
    <div className="space-y-6">
      <div><p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Trust</p><h1 className="text-navy mt-2 text-3xl font-bold tracking-tight">My Reports</h1><p className="text-muted-foreground mt-2 text-sm">Report users, services, or reviews. Identity and target validity are verified server-side.</p></div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {success ? <Alert>{success}</Alert> : null}
      <Card><CardContent className="p-5 space-y-3">
        <p className="font-semibold text-navy">Submit report</p>
        <div className="flex gap-2 flex-wrap"><select className="border rounded-md px-3 py-2 text-sm" value={targetType} onChange={(e) => setTargetType(e.target.value)}><option value="USER">User</option><option value="SERVICE">Service</option><option value="REVIEW">Review</option></select><select className="border rounded-md px-3 py-2 text-sm" value={reason} onChange={(e) => setReason(e.target.value)}><option>SPAM</option><option>HARASSMENT</option><option>INAPPROPRIATE_CONTENT</option><option>FRAUD</option><option>FAKE_REVIEW</option><option>OTHER</option></select></div>
        <Input placeholder="Target ID (UUID)" value={targetId} onChange={(e) => setTargetId(e.target.value)} />
        <Input placeholder="Description (optional)" value={description} onChange={(e) => setDescription(e.target.value)} />
        <Button onClick={() => void submit()} disabled={saving || !targetId.trim()}>{saving ? "Submitting..." : "Submit report"}</Button>
      </CardContent></Card>
      <div className="space-y-3">{items.map((r) => (<Card key={r.id}><CardContent className="p-5"><p className="text-navy font-semibold">{r.targetType} · {r.reason} · {r.status}</p><p className="text-muted-foreground text-xs mt-1">Target: {r.targetId} · {new Date(r.createdAt).toLocaleString()}</p>{r.description ? <p className="text-sm mt-2">{r.description}</p> : null}{r.resolutionNote ? <p className="text-sm mt-2 text-slate-600">Resolution: {r.resolutionNote}</p> : null}</CardContent></Card>))}{items.length===0 ? <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">No reports yet.</CardContent></Card> : null}</div>
    </div>
  );
}
