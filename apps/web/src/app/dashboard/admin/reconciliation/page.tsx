"use client";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

type Run = { id: string; status: string; startedAt: string; completedAt: string | null; summary: { findingsCount?: number; bySeverity?: Record<string, number> } | null; _count?: { findings: number } };
type Finding = { id: string; code: string; severity: string; category: string; entityType: string; entityId: string | null; paymentId: string | null; amountCents: number | null; currency: string | null; message: string; manualReviewRequired: boolean; reviewedAt: string | null; reviewNote: string | null };

function sevClass(sev: string): string {
  if (sev === "CRITICAL") return "bg-red-50 text-red-700 border-red-100";
  if (sev === "HIGH") return "bg-accent-soft text-warning border-accent/40";
  if (sev === "MEDIUM") return "bg-accent-soft text-primary border-border";
  return "bg-muted text-muted-foreground border-border";
}

export default function AdminReconciliationPage() {
  const [runs, setRuns] = useState<Run[]>([]);
  const [selected, setSelected] = useState<{ run: Run; findings: Finding[]; total?: number; page?: number; pageSize?: number } | null>(null);
  const [findPage, setFindPage] = useState(1);
  const [severity, setSeverity] = useState(""); const [category, setCategory] = useState(""); const [reviewed, setReviewed] = useState("");
  const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [loadingRuns, setLoadingRuns] = useState(true);

  async function loadRuns() {
    setLoadingRuns(true);
    try {
      const res = await fetch("/api/admin/reconciliation/runs", { cache: "no-store" }); const data = await res.json().catch(()=>null);
      if (!res.ok) throw new Error((data as {message?:string}|null)?.message ?? "Failed to load runs");
      setRuns(((data as {items?:Run[]}|null)?.items) ?? []);
    } finally { setLoadingRuns(false); }
  }
  async function loadRun(id: string, page = findPage) {
    const qs = new URLSearchParams(); if (severity) qs.set("severity", severity); if (category) qs.set("category", category); if (reviewed) qs.set("reviewed", reviewed); qs.set("page", String(page)); qs.set("pageSize", "50");
    const res = await fetch(`/api/admin/reconciliation/runs/${encodeURIComponent(id)}${qs.toString() ? `?${qs}` : ""}`, { cache: "no-store" }); const data = await res.json().catch(()=>null);
    if (!res.ok) throw new Error((data as {message?:string}|null)?.message ?? "Failed to load run");
    setSelected(data as { run: Run; findings: Finding[]; total?: number; page?: number; pageSize?: number });
    setFindPage(page);
  }
  useEffect(() => { void loadRuns().catch(e => setError(e instanceof Error ? e.message : "Failed to load runs")); }, []);
  useEffect(() => { if (selected?.run.id) void loadRun(selected.run.id, 1).catch(e => setError(e instanceof Error ? e.message : "Failed to load findings")); }, [severity, category, reviewed]);

  async function runNow() { setBusy(true); setError(null); try { const res = await fetch("/api/admin/reconciliation/run", { method: "POST" }); const data = await res.json().catch(()=>null); if (!res.ok) throw new Error((data as {message?:string}|null)?.message ?? "Failed"); await loadRuns(); const runId = (data as {run?:{id:string}}|null)?.run?.id; if (runId) { setFindPage(1); await loadRun(runId,1); } } catch (e) { setError(e instanceof Error ? e.message : "Failed"); } finally { setBusy(false); } }
  async function markReviewed(id: string) { setBusy(true); setError(null); try { const note = window.prompt("Review note (optional)") ?? undefined; const res = await fetch(`/api/admin/reconciliation/findings/${encodeURIComponent(id)}/review`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ note }) }); const data = await res.json().catch(()=>null); if (!res.ok) throw new Error((data as {message?:string}|null)?.message ?? "Failed"); if (selected?.run.id) await loadRun(selected.run.id, findPage); } catch (e) { setError(e instanceof Error ? e.message : "Failed"); } finally { setBusy(false); } }

  const summary = selected?.run.summary;
  return <div className="space-y-6">
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Admin finance</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Reconciliation</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Read-only financial integrity checks. Marking reviewed does not repair data or move money.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} onClick={() => void runNow()}>{busy ? "Running..." : "Run reconciliation"}</Button>
      </div>
    </div>

    {error ? <Alert variant="destructive">{error}</Alert> : null}

    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Card><CardContent className="p-5"><p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Runs</p><p className="mt-2 text-2xl font-bold text-navy">{runs.length}</p><p className="mt-1 text-xs text-muted-foreground">Available run records</p></CardContent></Card>
      <Card><CardContent className="p-5"><p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Findings (selected)</p><p className="mt-2 text-2xl font-bold text-navy">{summary?.findingsCount ?? selected?.run._count?.findings ?? selected?.total ?? 0}</p><p className="mt-1 text-xs text-muted-foreground">For the selected run</p></CardContent></Card>
      <Card><CardContent className="p-5"><p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Critical / High</p><p className="mt-2 text-2xl font-bold text-navy">{summary?.bySeverity?.CRITICAL ?? 0} / {summary?.bySeverity?.HIGH ?? 0}</p><p className="mt-1 text-xs text-muted-foreground">Needs priority review</p></CardContent></Card>
      <Card><CardContent className="p-5"><p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Run status</p><p className="mt-2 text-lg font-semibold text-navy">{selected?.run.status ?? "No run selected"}</p><p className="mt-1 text-xs text-muted-foreground">{selected ? new Date(selected.run.startedAt).toLocaleString() : "Select a run to inspect findings"}</p></CardContent></Card>
    </div>

    <div className="grid gap-6 xl:grid-cols-[340px_minmax(0,1fr)]">
      <Card className="h-fit">
        <CardHeader><CardTitle as="h2" className="text-lg">Runs</CardTitle><CardDescription>Select a run to inspect findings.</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          {loadingRuns ? <div className="space-y-3">{Array.from({length:3}).map((_,i)=><div key={i} className="h-20 animate-pulse motion-reduce:animate-none rounded-xl bg-muted" />)}</div> : null}
          {!loadingRuns && runs.length===0 ? <div className="rounded-xl border border-dashed border-border bg-muted/60 p-6 text-center text-sm text-muted-foreground">No reconciliation runs yet.</div> : null}
          {runs.map(r=>{
            const active = selected?.run.id === r.id;
            return <button key={r.id} className={`w-full rounded-xl border p-4 text-left transition-colors ${active ? "border-primary/30 bg-accent-soft/40" : "border-border hover:bg-muted/40"}`} onClick={()=>{setFindPage(1); void loadRun(r.id,1).catch(e=>setError(e instanceof Error?e.message:"Failed"));}}>
              <div className="flex items-center justify-between gap-2"><span className="text-sm font-medium text-navy">{new Date(r.startedAt).toLocaleString()}</span><span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">{r.status}</span></div>
              <p className="mt-2 text-xs text-muted-foreground">Findings: {r.summary?.findingsCount ?? r._count?.findings ?? 0}</p>
              <p className="mt-1 text-xs text-muted-foreground">Critical {r.summary?.bySeverity?.CRITICAL ?? 0} · High {r.summary?.bySeverity?.HIGH ?? 0}</p>
            </button>;
          })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle as="h2" className="text-lg">Findings</CardTitle>
          <CardDescription>Review evidence before taking any manual finance action elsewhere.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 md:grid-cols-3">
            <div className="space-y-1"><label className="text-xs font-medium text-muted-foreground" htmlFor="recon-severity">Severity</label><Select id="recon-severity" value={severity} onChange={e=>setSeverity(e.target.value)}><option value="">All severities</option>{["CRITICAL","HIGH","MEDIUM","LOW"].map(v=><option key={v} value={v}>{v}</option>)}</Select></div>
            <div className="space-y-1"><label className="text-xs font-medium text-muted-foreground" htmlFor="recon-reviewed">Review state</label><Select id="recon-reviewed" value={reviewed} onChange={e=>setReviewed(e.target.value)}><option value="">All review states</option><option value="false">Unreviewed</option><option value="true">Reviewed</option></Select></div>
            <div className="space-y-1"><label className="text-xs font-medium text-muted-foreground" htmlFor="recon-category">Category</label><Input id="recon-category" placeholder="Category" value={category} onChange={e=>setCategory(e.target.value)} /></div>
          </div>

          {!selected ? <div className="rounded-xl border border-dashed border-border bg-muted/60 p-8 text-center text-sm text-muted-foreground">Select a run to view findings.</div> : null}
          {selected && selected.findings.length===0 ? <div className="rounded-xl border border-dashed border-border bg-muted/60 p-8 text-center text-sm text-muted-foreground">No findings for the selected filters.</div> : null}
          {selected && selected.findings.length>0 ? <div className="space-y-3">{selected.findings.map(f=>
            <div key={f.id} className="rounded-xl border border-border p-4 space-y-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${sevClass(f.severity)}`}>{f.severity}</span>
                    <p className="text-sm font-semibold text-navy">{f.code}</p>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">{f.category} · {f.entityType}{f.entityId?` ${f.entityId.slice(0,8)}`:""}{f.amountCents!=null?` · BDT ${f.amountCents} minor ${f.currency ?? ""}`:""}</p>
                </div>
                {!f.reviewedAt ? <Button size="sm" variant="outline" disabled={busy} onClick={()=>void markReviewed(f.id)}>Mark reviewed</Button> : <span className="inline-flex rounded-full border border-emerald-100 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">Reviewed</span>}
              </div>
              <p className="text-sm leading-6 text-muted-foreground">{f.message}</p>
              {f.reviewNote?<p className="text-xs text-muted-foreground"><span className="font-medium text-foreground">Review note:</span> {f.reviewNote}</p>:null}
              {f.manualReviewRequired ? <p className="text-xs font-medium text-warning">Manual review required</p> : null}
            </div>
          )}</div> : null}

          {selected ? <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
            <Button size="sm" variant="outline" disabled={busy || findPage<=1} onClick={()=>void loadRun(selected.run.id, findPage-1)}>Previous</Button>
            <span className="text-sm text-muted-foreground">Page {selected.page ?? findPage} / {Math.max(1, Math.ceil((selected.total ?? 0)/(selected.pageSize ?? 50)))} ({selected.total ?? 0} total)</span>
            <Button size="sm" variant="outline" disabled={busy || findPage>=Math.max(1, Math.ceil((selected.total ?? 0)/(selected.pageSize ?? 50)))} onClick={()=>void loadRun(selected.run.id, findPage+1)}>Next</Button>
          </div> : null}
        </CardContent>
      </Card>
    </div>
  </div>;
}
