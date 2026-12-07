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
      <div><p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Admin</p><h1 className="text-navy mt-2 text-3xl font-bold tracking-tight">Report Moderation</h1><p className="text-muted-foreground mt-2 text-sm">Review reports and resolve/dismiss with a note. No automatic user/service deletion.</p></div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      <div className="space-y-3">{items.map((r) => (
        <Card key={r.id}><CardContent className="p-5 space-y-3"><div><p className="text-navy font-semibold">{r.targetType} · {r.reason} · {r.status}</p><p className="text-muted-foreground text-xs mt-1">Reporter: {r.reporter.name ?? r.reporter.toString()} · Target: {r.targetId} · {new Date(r.createdAt).toLocaleString()}</p>{r.description ? <p className="text-sm mt-2">{r.description}</p> : null}{r.resolutionNote ? <p className="text-sm mt-2 text-slate-600">Resolution: {r.resolutionNote}</p> : null}</div>
        <Input placeholder="Resolution note (required for resolve/dismiss)" value={note[r.id] ?? ""} onChange={(e) => setNote((p) => ({ ...p, [r.id]: e.target.value }))} />
        <div className="flex gap-2 flex-wrap"><Button size="sm" variant="outline" onClick={() => void act(r.id, "UNDER_REVIEW")}>Under review</Button><Button size="sm" onClick={() => void act(r.id, "RESOLVED")}>Resolve</Button><Button size="sm" variant="outline" onClick={() => void act(r.id, "DISMISSED")}>Dismiss</Button></div></CardContent></Card>
      ))}{items.length===0 ? <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">No reports found.</CardContent></Card> : null}</div>
    </div>
  );
}
