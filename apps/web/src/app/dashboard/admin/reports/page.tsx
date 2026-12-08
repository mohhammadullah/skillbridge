"use client";

import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type Report = { id: string; targetType: string; targetId: string; reason: string; description: string | null; status: string; resolutionNote: string | null; createdAt: string; reporter: { name: string | null } };

export default function AdminReportsPage() {
  const [items, setItems] = useState<Report[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<Record<string, string>>({});
  const load = async () => {
    try {
      const res = await fetch("/api/reports/admin", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error((data as { message?: string })?.message ?? "Failed to load reports");
      setItems(((data as { items?: Report[] }).items) ?? []);
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to load reports"); }
  };
  useEffect(() => { void load(); }, []);

  const act = async (id: string, status: "UNDER_REVIEW" | "RESOLVED" | "DISMISSED") => {
    setError(null);
    const res = await fetch(`/api/reports/${id}/moderate`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status, resolutionNote: note[id] || undefined }) });
    const data = await res.json();
    if (!res.ok) { setError((data as { message?: string })?.message ?? "Failed"); return; }
    await load();
  };

  return (
    <div className="space-y-6">
      <div><p className="text-sm font-semibold uppercase tracking-[0.18em] text-electric-blue">Admin</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">Report moderation</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Review reports and resolve/dismiss with a note. No automatic user/service deletion.</p></div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      <div className="space-y-3">{items.map((r) => (
        <Card key={r.id}><CardContent className="p-5 space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div><p className="font-semibold text-navy">{r.targetType} · {r.reason}</p><p className="mt-1 text-xs text-muted-foreground">Reporter: {r.reporter.name ?? r.reporter.toString()} · Target: <span className="font-mono">{r.targetId}</span> · {new Date(r.createdAt).toLocaleString()}</p></div>
            <span className="inline-flex w-fit rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">{r.status}</span>
          </div>
          {r.description ? <p className="text-sm leading-6 text-muted-foreground whitespace-pre-line">{r.description}</p> : null}
          {r.resolutionNote ? <p className="text-sm text-foreground"><span className="font-medium">Resolution:</span> {r.resolutionNote}</p> : null}
          <div className="space-y-2 border-t border-border pt-4"><label className="text-xs text-muted-foreground">Resolution note (required for resolve/dismiss)</label><Input placeholder="Resolution note" value={note[r.id] ?? ""} onChange={(e) => setNote((p) => ({ ...p, [r.id]: e.target.value }))} /></div>
          <div className="flex gap-2 flex-wrap"><Button size="sm" variant="outline" onClick={() => void act(r.id, "UNDER_REVIEW")}>Under review</Button><Button size="sm" onClick={() => void act(r.id, "RESOLVED")}>Resolve</Button><Button size="sm" variant="outline" onClick={() => void act(r.id, "DISMISSED")}>Dismiss</Button></div>
        </CardContent></Card>
      ))}{items.length===0 ? <Card><CardContent className="py-12 text-center text-sm text-muted-foreground">No reports found.</CardContent></Card> : null}</div>
    </div>
  );
}
