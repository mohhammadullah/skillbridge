"use client";

import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type Row = { id: string; action: string; entityType: string; entityId: string; summary: string; createdAt: string; actor: { name: string | null; email: string } | null; metadata: unknown };

export default function AdminAuditLogsPage() {
  const [items, setItems] = useState<Row[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [action, setAction] = useState("");
  const [entityType, setEntityType] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);

  const load = async (p = page) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (action.trim()) qs.set("action", action.trim());
      if (entityType.trim()) qs.set("entityType", entityType.trim());
      qs.set("page", String(p));
      qs.set("limit", "20");
      const res = await fetch(`/api/admin/audit-logs?${qs.toString()}`, { cache: "no-store" });
      const data = await res.json().catch(()=>null);
      if (!res.ok) throw new Error((data as { message?: string } | null)?.message ?? "Failed to load audit logs");
      setItems(((data as { items?: Row[] } | null)?.items) ?? []);
      setTotal(Number((data as { total?: number } | null)?.total ?? 0));
      setPage(p);
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to load audit logs"); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(1); }, []);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Admin</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Audit logs</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Immutable admin action history. Sensitive fields are sanitized server-side.</p>
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      <Card><CardContent className="p-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
        <div className="space-y-1 min-w-[220px]"><label className="text-xs font-medium text-muted-foreground">Action</label><Input value={action} onChange={(e) => setAction(e.target.value)} placeholder="e.g. REPORT_MODERATED" /></div>
        <div className="space-y-1 min-w-[220px]"><label className="text-xs font-medium text-muted-foreground">Entity type</label><Input value={entityType} onChange={(e) => setEntityType(e.target.value)} placeholder="e.g. DISPUTE" /></div>
        <Button onClick={() => void load(1)} disabled={loading}>{loading ? "Loading..." : "Apply filters"}</Button>
      </CardContent></Card>
      {loading ? <div className="space-y-3">{Array.from({length:4}).map((_,i)=><Skeleton key={i} className="h-20 rounded-2xl border border-border" />)}</div> : null}
      {!loading ? <div className="space-y-3">{items.map((l) => (
        <Card key={l.id}><CardContent className="p-4 space-y-2">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-semibold text-navy">{l.action}</p>
              <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-medium text-muted-foreground">{l.entityType}</span>
            </div>
            <span className="text-xs text-muted-foreground">{new Date(l.createdAt).toLocaleString()}</span>
          </div>
          <p className="text-xs text-muted-foreground">Actor: {l.actor?.name ?? l.actor?.email ?? "Unknown"} · Entity: <span className="font-mono">{l.entityId}</span></p>
          <p className="text-sm leading-6 text-muted-foreground">{l.summary}</p>
        </CardContent></Card>
      ))}{items.length===0 ? <Card><CardContent className="py-14 text-center"><p className="font-semibold text-navy">No audit logs found</p><p className="mt-2 text-sm text-muted-foreground">Try adjusting filters or check back later.</p></CardContent></Card> : null}</div> : null}
      <div className="flex flex-wrap items-center gap-3"><Button variant="outline" disabled={page<=1 || loading} onClick={() => void load(page-1)}>Previous</Button><span className="text-sm text-muted-foreground">Page {page} · {total} total</span><Button variant="outline" disabled={page*20>=total || loading} onClick={() => void load(page+1)}>Next</Button></div>
    </div>
  );
}
