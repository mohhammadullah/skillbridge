"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/status-badge";

type Report = { id: string; targetType: string; targetId: string; reason: string; description: string | null; status: string; resolutionNote: string | null; createdAt: string };

export default function CustomerReportsPage() {
  const sp = useSearchParams();
  const [items, setItems] = useState<Report[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [targetType, setTargetType] = useState(sp.get("targetType") ?? "USER");
  const [targetId, setTargetId] = useState(sp.get("targetId") ?? "");
  const [reason, setReason] = useState(sp.get("reason") ?? "SPAM");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/reports/me", { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error((data as { message?: string } | null)?.message ?? "Failed to load reports");
      setItems((((data as { items?: Report[] } | null)?.items) ?? []));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load reports");
    } finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);

  const submit = async () => {
    setSaving(true); setError(null); setSuccess(null);
    try {
      const res = await fetch("/api/reports", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ targetType, targetId: targetId.trim(), reason, description: description.trim() || undefined }) });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error((data as { message?: string } | null)?.message ?? "Failed to submit report");
      setSuccess("Report submitted."); setTargetId(""); setDescription(""); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to submit report"); } finally { setSaving(false); }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Customer</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">My reports</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Report users, services, or reviews. Identity and target validity are verified server-side.</p>
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {success ? <Alert>{success}</Alert> : null}

      <Card>
        <CardHeader><CardTitle as="h2" className="text-lg">Submit a report</CardTitle><CardDescription>Provide the target ID and reason. False or abusive reports may be moderated.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="report-target-type">Target type</Label><Select id="report-target-type" value={targetType} onChange={(e) => setTargetType(e.target.value)}><option value="USER">User</option><option value="SERVICE">Service</option><option value="REVIEW">Review</option></Select></div>
            <div className="space-y-2"><Label htmlFor="report-reason">Reason</Label><Select id="report-reason" value={reason} onChange={(e) => setReason(e.target.value)}><option>SPAM</option><option>HARASSMENT</option><option>INAPPROPRIATE_CONTENT</option><option>FRAUD</option><option>FAKE_REVIEW</option><option>OTHER</option></Select></div>
          </div>
          <div className="space-y-2"><label className="text-sm font-medium text-navy">Target ID (UUID)</label><Input placeholder="Target ID" value={targetId} onChange={(e) => setTargetId(e.target.value)} /></div>
          <div className="space-y-2"><label className="text-sm font-medium text-navy">Description (optional)</label><Input placeholder="Additional details" value={description} onChange={(e) => setDescription(e.target.value)} /></div>
          <Button onClick={() => void submit()} disabled={saving || !targetId.trim()}>{saving ? "Submitting..." : "Submit report"}</Button>
        </CardContent>
      </Card>

      <div className="space-y-3">
        <h2 className="text-xl font-semibold text-navy">Submitted reports</h2>
        {loading ? <div className="space-y-3">{Array.from({length:3}).map((_,i)=><Skeleton key={i} className="h-24 rounded-2xl border border-border" />)}</div> : null}
        {!loading && items.length === 0 ? <Card><CardContent className="py-14 text-center"><p className="font-semibold text-navy">No reports yet</p><p className="mt-2 text-sm text-muted-foreground">Reports you submit will appear here.</p></CardContent></Card> : null}
        {items.map((r) => (
          <Card key={r.id}><CardContent className="p-5 space-y-2">
            <div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-navy">{r.targetType.replaceAll("_"," ")}</p><span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">{r.reason.replaceAll("_"," ")}</span><StatusBadge status={r.status} /></div>
            <p className="text-xs text-muted-foreground">Target: <span className="font-mono">{r.targetId}</span> · {new Date(r.createdAt).toLocaleString()}</p>
            {r.description ? <p className="text-sm leading-6 text-muted-foreground">{r.description}</p> : null}
            {r.resolutionNote ? <p className="text-sm text-foreground"><span className="font-medium text-navy">Resolution:</span> {r.resolutionNote}</p> : null}
          </CardContent></Card>
        ))}
      </div>
    </div>
  );
}
