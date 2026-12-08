"use client";

import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type Report = { id: string; targetType: string; targetId: string; reason: string; description: string | null; status: string; resolutionNote: string | null; createdAt: string; reporter: { name: string | null } };

function statusClass(status: string): string {
  if (status === "RESOLVED") return "bg-emerald-50 text-emerald-700 border-emerald-100";
  if (status === "DISMISSED") return "bg-slate-100 text-slate-600 border-slate-200";
  if (status === "UNDER_REVIEW") return "bg-amber-50 text-amber-700 border-amber-100";
  return "bg-blue-50 text-electric-blue border-blue-100";
}

export default function AdminReportsPage() {
  const [items, setItems] = useState<Report[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [note, setNote] = useState<Record<string, string>>({});
  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/reports/admin", { cache: "no-store" });
      const data = await res.json().catch(()=>null);
      if (!res.ok) throw new Error((data as { message?: string } | null)?.message ?? "Failed to load reports");
      setItems(((data as { items?: Report[] } | null)?.items) ?? []);
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to load reports"); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);

  const act = async (id: string, status: "UNDER_REVIEW" | "RESOLVED" | "DISMISSED") => {
    setError(null); setBusyId(id + status);
    try {
      const res = await fetch(`/api/reports/${id}/moderate`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status, resolutionNote: note[id] || undefined }) });
      const data = await res.json().catch(()=>null);
      if (!res.ok) { setError((data as { message?: string } | null)?.message ?? "Failed"); return; }
      await load();
    } finally { setBusyId(null); }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-electric-blue">Admin</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Report moderation</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Review reports and resolve or dismiss with a note. Moderation actions are recorded.</p>
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {loading ? <div className="space-y-3">{Array.from({length:3}).map((_,i)=><div key={i} className="h-32 animate-pulse rounded-2xl border bg-card" />)}</div> : null}
      {!loading ? <div className="space-y-4">{items.map((r) => (
        <Card key={r.id}><CardContent className="p-5 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-semibold text-navy">{r.targetType}</p>
                <span className="text-sm text-muted-foreground">{r.reason}</span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">Reporter: {r.reporter.name ?? "User"} · Target: <span className="font-mono">{r.targetId}</span> · {new Date(r.createdAt).toLocaleString()}</p>
            </div>
            <span className={`inline-flex w-fit rounded-full border px-2.5 py-1 text-xs font-semibold ${statusClass(r.status)}`}>{r.status.replaceAll("_"," ")}</span>
          </div>
          {r.description ? <div className="rounded-xl bg-slate-50 p-4 text-sm leading-6 text-muted-foreground whitespace-pre-line">{r.description}</div> : null}
          {r.resolutionNote ? <p className="text-sm text-foreground"><span className="font-medium text-navy">Resolution note:</span> {r.resolutionNote}</p> : null}
          <div className="space-y-2 border-t border-border pt-4">
            <label className="text-xs font-medium text-muted-foreground">Resolution note (required for resolve/dismiss)</label>
            <Input placeholder="Add a clear moderation note" value={note[r.id] ?? ""} onChange={(e) => setNote((p) => ({ ...p, [r.id]: e.target.value }))} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={busyId===r.id+"UNDER_REVIEW"} onClick={() => void act(r.id, "UNDER_REVIEW")}>Under review</Button>
            <Button size="sm" disabled={busyId===r.id+"RESOLVED"} onClick={() => void act(r.id, "RESOLVED")}>Resolve</Button>
            <Button size="sm" variant="outline" disabled={busyId===r.id+"DISMISSED"} onClick={() => void act(r.id, "DISMISSED")}>Dismiss</Button>
          </div>
        </CardContent></Card>
      ))}{items.length===0 ? <Card><CardContent className="py-14 text-center"><p className="font-semibold text-navy">No reports found</p><p className="mt-2 text-sm text-muted-foreground">Reports submitted by users will appear here.</p></CardContent></Card> : null}</div> : null}
    </div>
  );
}
