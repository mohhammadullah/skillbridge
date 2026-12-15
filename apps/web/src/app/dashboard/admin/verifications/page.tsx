"use client";

import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Dialog } from "@/components/ui/dialog";
import { Select } from "@/components/ui/select";

type Row = { id: string; type: string; status: string; fullName: string; businessName: string | null; bio: string; experienceSummary: string; skills: string[]; serviceCategories: string[]; portfolioUrl: string | null; profileUrl: string | null; adminNote: string | null; rejectionReason: string | null; createdAt: string; applicant: { name: string | null; email: string; role: string } };

const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  PENDING: ["UNDER_REVIEW", "NEEDS_INFORMATION", "APPROVED", "REJECTED"],
  UNDER_REVIEW: ["NEEDS_INFORMATION", "APPROVED", "REJECTED"],
  NEEDS_INFORMATION: ["UNDER_REVIEW", "APPROVED", "REJECTED"],
  APPROVED: [],
  REJECTED: [],
};


export default function AdminVerificationsPage() {
  const [items, setItems] = useState<Row[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [statusFilter, setStatusFilter] = useState("");
  const [pending, setPending] = useState<{ id: string; status: string } | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : "";
      const res = await fetch(`/api/provider-verification/admin${qs}`, { cache: "no-store" });
      const data = await res.json().catch(()=>null);
      if (!res.ok) throw new Error((data as { message?: string } | null)?.message ?? "Failed to load");
      setItems(((data as { items?: Row[] } | null)?.items) ?? []);
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to load"); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, [statusFilter]);

  const act = (id: string, status: string) => {
    setError(null);
    if ((status === "REJECTED" || status === "NEEDS_INFORMATION") && !(notes[id]?.trim() || reasons[id]?.trim())) {
      setError("A note or reason is required for reject/request information."); return;
    }
    setPending({ id, status });
  };

  const doAct = async (id: string, status: string) => {
    setBusyKey(id+status);
    try {
      const res = await fetch(`/api/provider-verification/${id}/review`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status, adminNote: notes[id] || undefined, rejectionReason: reasons[id] || undefined }) });
      const data = await res.json().catch(()=>null);
      if (!res.ok) { setError((data as { message?: string } | null)?.message ?? "Failed"); return; }
      await load();
    } finally { setBusyKey(null); }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Admin</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Provider verifications</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Review applications. Only approved applications create a verified badge. No automatic role or financial privileges.</p>
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      <Card><CardContent className="p-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1"><label className="text-xs font-medium text-muted-foreground" htmlFor="verification-status-filter">Filter by status</label><Select id="verification-status-filter" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}><option value="">All statuses</option><option value="PENDING">PENDING</option><option value="UNDER_REVIEW">UNDER_REVIEW</option><option value="NEEDS_INFORMATION">NEEDS_INFORMATION</option><option value="APPROVED">APPROVED</option><option value="REJECTED">REJECTED</option></Select></div>
        <p className="text-sm text-muted-foreground">{loading ? "Loading..." : `${items.length} application(s)`}</p>
      </CardContent></Card>
      {loading ? <div className="space-y-3">{Array.from({length:3}).map((_,i)=><Skeleton key={i} className="h-40 rounded-2xl border border-border" />)}</div> : null}
      {!loading ? <div className="space-y-4">{items.map((a) => (
        <Card key={a.id}><CardContent className="p-5 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="font-semibold text-navy">{a.fullName} <span className="font-normal text-muted-foreground">({a.applicant.email})</span></p>
              <p className="mt-1 text-xs text-muted-foreground">{a.type} · Applicant role: {a.applicant.role} · {new Date(a.createdAt).toLocaleString()}</p>
            </div>
            <StatusBadge status={a.status} />
          </div>
          {a.businessName ? <p className="text-sm"><span className="font-medium text-navy">Business:</span> <span className="text-muted-foreground">{a.businessName}</span></p> : null}
          <div className="rounded-xl bg-muted/60 p-4 text-sm leading-6 text-muted-foreground whitespace-pre-line">{a.bio}</div>
          <p className="text-sm text-muted-foreground"><span className="font-medium text-foreground">Experience:</span> {a.experienceSummary}</p>
          <div className="grid gap-2 text-xs text-muted-foreground sm:grid-cols-2"><p><span className="font-medium text-foreground">Skills:</span> {a.skills.join(", ") || "—"}</p><p><span className="font-medium text-foreground">Categories:</span> {a.serviceCategories.join(", ") || "—"}</p></div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">{a.portfolioUrl ? <span>Portfolio: {a.portfolioUrl}</span> : null}{a.profileUrl ? <span>Profile: {a.profileUrl}</span> : null}</div>
          {a.adminNote ? <p className="text-sm"><span className="font-medium text-navy">Admin note:</span> {a.adminNote}</p> : null}
          {a.rejectionReason ? <p className="text-sm"><span className="font-medium text-navy">Rejection reason:</span> {a.rejectionReason}</p> : null}
          <div className="grid gap-3 border-t border-border pt-4 sm:grid-cols-2">
            <div className="space-y-1"><label className="text-xs font-medium text-muted-foreground" htmlFor={`admin-note-${a.id}`}>Admin note</label><Input id={`admin-note-${a.id}`} placeholder="Admin note" value={notes[a.id] ?? ""} onChange={(e) => setNotes((p) => ({ ...p, [a.id]: e.target.value }))} /></div>
            <div className="space-y-1"><label className="text-xs font-medium text-muted-foreground" htmlFor={`admin-reason-${a.id}`}>Reason (required for reject/needs info)</label><Input id={`admin-reason-${a.id}`} placeholder="Reason" value={reasons[a.id] ?? ""} onChange={(e) => setReasons((p) => ({ ...p, [a.id]: e.target.value }))} /></div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={busyKey===a.id+"UNDER_REVIEW" || !(ALLOWED_TRANSITIONS[a.status] ?? []).includes("UNDER_REVIEW")} onClick={() => void act(a.id, "UNDER_REVIEW")}>Under review</Button>
            <Button size="sm" variant="outline" disabled={busyKey===a.id+"NEEDS_INFORMATION" || !(ALLOWED_TRANSITIONS[a.status] ?? []).includes("NEEDS_INFORMATION")} onClick={() => void act(a.id, "NEEDS_INFORMATION")}>Request info</Button>
            <Button size="sm" disabled={busyKey===a.id+"APPROVED" || !(ALLOWED_TRANSITIONS[a.status] ?? []).includes("APPROVED")} onClick={() => void act(a.id, "APPROVED")}>Approve</Button>
            <Button size="sm" variant="outline" disabled={busyKey===a.id+"REJECTED" || !(ALLOWED_TRANSITIONS[a.status] ?? []).includes("REJECTED")} onClick={() => void act(a.id, "REJECTED")}>Reject</Button>
          </div>
        </CardContent></Card>
      ))}{items.length===0 ? <Card><CardContent className="py-14 text-center"><p className="font-semibold text-navy">No applications found</p><p className="mt-2 text-sm text-muted-foreground">Verification applications will appear here.</p></CardContent></Card> : null}</div> : null}
      <Dialog open={pending!==null} onClose={()=>setPending(null)} title={pending?`Confirm status change to ${pending.status.replaceAll("_"," ")}?`:"Confirm"} description="This updates the applicant's verification status. The decision is audited." confirmLabel="Confirm" confirmVariant={pending?.status==="REJECTED"?"danger":"primary"} onConfirm={()=>{ const p=pending; setPending(null); if(p) void doAct(p.id,p.status); }} />
    </div>
  );
}
