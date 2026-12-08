"use client";

import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type Row = { id: string; action: string; entityType: string; entityId: string; summary: string; createdAt: string; actor: { name: string | null; email: string } | null; metadata: unknown };

export default function AdminAuditLogsPage() {
  const [items, setItems] = useState<Row[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [action, setAction] = useState("");
  const [entityType, setEntityType] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);

  const load = async (p = page) => {
    try {
      const qs = new URLSearchParams();
      if (action.trim()) qs.set("action", action.trim());
      if (entityType.trim()) qs.set("entityType", entityType.trim());
      qs.set("page", String(p));
      qs.set("limit", "20");
      const res = await fetch(`/api/admin/audit-logs?${qs.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error((data as { message?: string })?.message ?? "Failed to load audit logs");
      setItems(((data as { items?: Row[] }).items) ?? []);
      setTotal(Number((data as { total?: number }).total ?? 0));
      setPage(p);
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to load audit logs"); }
  };
  useEffect(() => { void load(1); }, []);

  return (
    <div className="space-y-6">
      <div><p className="text-sm font-semibold uppercase tracking-[0.18em] text-electric-blue">Admin</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">Audit logs</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Immutable admin action history. Sensitive fields are sanitized server-side.</p></div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      <Card><CardContent className="p-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
        <div className="space-y-1"><label className="text-xs text-muted-foreground">Action</label><Input value={action} onChange={(e) => setAction(e.target.value)} placeholder="e.g. REPORT_MODERATED" /></div>
        <div className="space-y-1"><label className="text-xs text-muted-foreground">Entity type</label><Input value={entityType} onChange={(e) => setEntityType(e.target.value)} placeholder="e.g. DISPUTE" /></div>
        <Button onClick={() => void load(1)}>Filter</Button>
      </CardContent></Card>
      <div className="space-y-3">{items.map((l) => (
        <Card key={l.id}><CardContent className="p-4 space-y-1">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between"><p className="font-semibold text-navy">{l.action} · {l.entityType}</p><span className="text-xs text-muted-foreground">{new Date(l.createdAt).toLocaleString()}</span></div>
          <p className="text-xs text-muted-foreground">Actor: {l.actor?.name ?? l.actor?.email ?? "Unknown"} · Entity: <span className="font-mono">{l.entityId}</span></p>
          <p className="text-sm text-muted-foreground">{l.summary}</p>
        </CardContent></Card>
      ))}{items.length===0 ? <Card><CardContent className="py-12 text-center text-sm text-muted-foreground">No audit logs found.</CardContent></Card> : null}</div>
      <div className="flex flex-wrap gap-2 items-center"><Button variant="outline" disabled={page<=1} onClick={() => void load(page-1)}>Prev</Button><span className="text-sm text-muted-foreground">Page {page} · {total} total</span><Button variant="outline" disabled={page*20>=total} onClick={() => void load(page+1)}>Next</Button></div>
    </div>
  );
}
