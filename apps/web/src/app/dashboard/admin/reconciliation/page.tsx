"use client";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type Run = { id: string; status: string; startedAt: string; completedAt: string | null; summary: { findingsCount?: number; bySeverity?: Record<string, number> } | null; _count?: { findings: number } };
type Finding = { id: string; code: string; severity: string; category: string; entityType: string; entityId: string | null; paymentId: string | null; amountCents: number | null; currency: string | null; message: string; manualReviewRequired: boolean; reviewedAt: string | null; reviewNote: string | null };

export default function AdminReconciliationPage() {
  const [runs, setRuns] = useState<Run[]>([]);
  const [selected, setSelected] = useState<{ run: Run; findings: Finding[]; total?: number; page?: number; pageSize?: number } | null>(null);
  const [findPage, setFindPage] = useState(1);
  const [severity, setSeverity] = useState(""); const [category, setCategory] = useState(""); const [reviewed, setReviewed] = useState("");
  const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false);

  async function loadRuns() {
    const res = await fetch("/api/admin/reconciliation/runs", { cache: "no-store" }); const data = await res.json();
    if (!res.ok) throw new Error((data as {message?:string})?.message ?? "Failed to load runs");
    setRuns(((data as {items?:Run[]}).items) ?? []);
  }
  async function loadRun(id: string, page = findPage) {
    const qs = new URLSearchParams(); if (severity) qs.set("severity", severity); if (category) qs.set("category", category); if (reviewed) qs.set("reviewed", reviewed); qs.set("page", String(page)); qs.set("pageSize", "50");
    const res = await fetch(`/api/admin/reconciliation/runs/${encodeURIComponent(id)}${qs.toString() ? `?${qs}` : ""}`, { cache: "no-store" }); const data = await res.json();
    if (!res.ok) throw new Error((data as {message?:string})?.message ?? "Failed to load run");
    setSelected(data as { run: Run; findings: Finding[]; total?: number; page?: number; pageSize?: number });
    setFindPage(page);
  }
  useEffect(() => { void loadRuns().catch(e => setError(e instanceof Error ? e.message : "Failed")); }, []);
  useEffect(() => { if (selected?.run.id) void loadRun(selected.run.id, 1).catch(e => setError(e instanceof Error ? e.message : "Failed")); }, [severity, category, reviewed]);

  async function runNow() { setBusy(true); setError(null); try { const res = await fetch("/api/admin/reconciliation/run", { method: "POST" }); const data = await res.json(); if (!res.ok) throw new Error((data as {message?:string})?.message ?? "Failed"); await loadRuns(); const runId = (data as {run?:{id:string}}).run?.id; if (runId) { setFindPage(1); await loadRun(runId,1); } } catch (e) { setError(e instanceof Error ? e.message : "Failed"); } finally { setBusy(false); } }
  async function markReviewed(id: string) { setBusy(true); setError(null); try { const note = window.prompt("Review note (optional)") ?? undefined; const res = await fetch(`/api/admin/reconciliation/findings/${encodeURIComponent(id)}/review`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ note }) }); const data = await res.json().catch(()=>null); if (!res.ok) throw new Error((data as {message?:string})?.message ?? "Failed"); if (selected?.run.id) await loadRun(selected.run.id, findPage); } catch (e) { setError(e instanceof Error ? e.message : "Failed"); } finally { setBusy(false); } }

  return <div className="space-y-6">
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between"><div><p className="text-sm font-semibold uppercase tracking-[0.18em] text-electric-blue">Admin finance</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">Reconciliation</h1><p className="mt-2 text-sm leading-6 text-muted-foreground">Read-only financial integrity checks. Marking reviewed does not repair data or move money.</p></div><Button disabled={busy} onClick={() => void runNow()}>Run reconciliation</Button></div>
    {error ? <Alert variant="destructive">{error}</Alert> : null}
    <div className="grid gap-4 xl:grid-cols-[360px_minmax(0,1fr)]">
      <Card><CardContent className="p-5 space-y-3"><h2 className="font-semibold text-navy">Runs</h2>{runs.length===0?<p className="text-sm text-muted-foreground">No runs yet.</p>:runs.map(r=><button key={r.id} className="w-full text-left rounded-xl border border-border p-3 hover:bg-muted/40 transition-colors" onClick={()=>{setFindPage(1); void loadRun(r.id,1);}}><div className="flex items-center justify-between gap-2"><span className="text-sm font-medium text-navy">{new Date(r.startedAt).toLocaleString()}</span><span className="text-xs rounded-full bg-muted px-2 py-0.5 text-muted-foreground">{r.status}</span></div><p className="mt-1 text-xs text-muted-foreground">Findings: {r.summary?.findingsCount ?? r._count?.findings ?? 0} · Critical {r.summary?.bySeverity?.CRITICAL ?? 0} · High {r.summary?.bySeverity?.HIGH ?? 0}</p></button>)}</CardContent></Card>
      <Card><CardContent className="p-5 space-y-4"><div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"><div><h2 className="font-semibold text-navy">Findings</h2><p className="mt-1 text-sm text-muted-foreground">Review evidence before taking any manual finance action elsewhere.</p></div></div>
        <div className="flex flex-wrap gap-2"><select className="h-10 rounded-lg border border-border bg-card px-3 text-sm" value={severity} onChange={e=>setSeverity(e.target.value)}><option value="">All severities</option>{["CRITICAL","HIGH","MEDIUM","LOW"].map(v=><option key={v} value={v}>{v}</option>)}</select><select className="h-10 rounded-lg border border-border bg-card px-3 text-sm" value={reviewed} onChange={e=>setReviewed(e.target.value)}><option value="">All review states</option><option value="false">Unreviewed</option><option value="true">Reviewed</option></select><input className="h-10 rounded-lg border border-border bg-card px-3 text-sm" placeholder="Category" value={category} onChange={e=>setCategory(e.target.value)} /></div>
        {!selected ? <p className="text-sm text-muted-foreground">Select a run.</p> : selected.findings.length===0 ? <p className="text-sm text-muted-foreground">No findings for filters.</p> : <div className="space-y-3">{selected.findings.map(f=><div key={f.id} className="rounded-xl border border-border p-4 space-y-2"><div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between"><div><p className="text-sm font-medium text-navy">{f.severity} · {f.code}</p><p className="mt-1 text-xs text-muted-foreground">{f.category} · {f.entityType}{f.entityId?` ${f.entityId.slice(0,8)}`:""} {f.amountCents!=null?`· BDT ${f.amountCents} minor ${f.currency ?? ""}`:""}</p></div>{!f.reviewedAt ? <Button size="sm" variant="outline" disabled={busy} onClick={()=>void markReviewed(f.id)}>Mark reviewed</Button> : <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">Reviewed</span>}</div><p className="text-sm text-muted-foreground">{f.message}</p>{f.reviewNote?<p className="text-xs text-muted-foreground">Note: {f.reviewNote}</p>:null}</div>)}<div className="flex flex-wrap items-center gap-2 pt-2"><Button size="sm" variant="outline" disabled={busy || findPage<=1} onClick={()=>selected && void loadRun(selected.run.id, findPage-1)}>Prev</Button><span className="text-xs text-muted-foreground">Page {selected.page ?? findPage} / {Math.max(1, Math.ceil((selected.total ?? 0)/(selected.pageSize ?? 50)))} ({selected.total ?? 0})</span><Button size="sm" variant="outline" disabled={busy || findPage>=Math.max(1, Math.ceil((selected.total ?? 0)/(selected.pageSize ?? 50)))} onClick={()=>selected && void loadRun(selected.run.id, findPage+1)}>Next</Button></div></div>}
      </CardContent></Card>
    </div>
  </div>;
}
