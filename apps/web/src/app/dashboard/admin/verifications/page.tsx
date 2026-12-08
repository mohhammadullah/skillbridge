"use client";

import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type Row = { id: string; type: string; status: string; fullName: string; businessName: string | null; bio: string; experienceSummary: string; skills: string[]; serviceCategories: string[]; portfolioUrl: string | null; profileUrl: string | null; adminNote: string | null; rejectionReason: string | null; createdAt: string; applicant: { name: string | null; email: string; role: string } };

export default function AdminVerificationsPage() {
  const [items, setItems] = useState<Row[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [statusFilter, setStatusFilter] = useState("");

  const load = async () => {
    try {
      const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : "";
      const res = await fetch(`/api/provider-verification/admin${qs}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error((data as { message?: string })?.message ?? "Failed to load");
      setItems(((data as { items?: Row[] }).items) ?? []);
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to load"); }
  };
  useEffect(() => { void load(); }, [statusFilter]);

  const act = async (id: string, status: string) => {
    setError(null);
    if ((status === "REJECTED" || status === "NEEDS_INFORMATION") && !(notes[id]?.trim() || reasons[id]?.trim())) {
      setError("A note or reason is required for reject/request information."); return;
    }
    if (!confirm(`Confirm status change to ${status}?`)) return;
    const res = await fetch(`/api/provider-verification/${id}/review`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status, adminNote: notes[id] || undefined, rejectionReason: reasons[id] || undefined }) });
    const data = await res.json();
    if (!res.ok) { setError((data as { message?: string })?.message ?? "Failed"); return; }
    await load();
  };

  return (
    <div className="space-y-6">
      <div><p className="text-sm font-semibold uppercase tracking-[0.18em] text-electric-blue">Admin</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">Provider verifications</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Review applications. Only approved applications create a verified badge. No automatic role/financial privileges.</p></div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      <Card><CardContent className="p-4 flex flex-col gap-3 sm:flex-row sm:items-end"><div className="space-y-1"><label className="text-xs text-muted-foreground">Filter status</label><select className="h-10 rounded-lg border border-border bg-card px-3 text-sm" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}><option value="">All</option><option value="PENDING">PENDING</option><option value="UNDER_REVIEW">UNDER_REVIEW</option><option value="NEEDS_INFORMATION">NEEDS_INFORMATION</option><option value="APPROVED">APPROVED</option><option value="REJECTED">REJECTED</option></select></div></CardContent></Card>
      <div className="space-y-3">{items.map((a) => (
        <Card key={a.id}><CardContent className="p-5 space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div><p className="font-semibold text-navy">{a.fullName} <span className="font-normal text-muted-foreground">({a.applicant.email})</span></p><p className="mt-1 text-xs text-muted-foreground">{a.type} · Applicant role: {a.applicant.role} · {new Date(a.createdAt).toLocaleString()}</p></div>
            <span className="inline-flex w-fit rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">{a.status}</span>
          </div>
          {a.businessName ? <p className="text-sm"><span className="font-medium text-navy">Business:</span> <span className="text-muted-foreground">{a.businessName}</span></p> : null}
          <p className="text-sm leading-6 text-muted-foreground whitespace-pre-line">{a.bio}</p>
          <p className="text-sm text-muted-foreground"><span className="font-medium text-foreground">Experience:</span> {a.experienceSummary}</p>
          <p className="text-xs text-muted-foreground">Skills: {a.skills.join(", ") || "—"} | Categories: {a.serviceCategories.join(", ") || "—"}</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">{a.portfolioUrl ? <span>Portfolio: {a.portfolioUrl}</span> : null}{a.profileUrl ? <span>Profile: {a.profileUrl}</span> : null}</div>
          {a.adminNote ? <p className="text-sm"><span className="font-medium text-navy">Admin note:</span> {a.adminNote}</p> : null}
          {a.rejectionReason ? <p className="text-sm"><span className="font-medium text-navy">Rejection reason:</span> {a.rejectionReason}</p> : null}
          <div className="grid gap-3 sm:grid-cols-2 border-t border-border pt-4"><div className="space-y-1"><label className="text-xs text-muted-foreground">Admin note</label><Input placeholder="Admin note" value={notes[a.id] ?? ""} onChange={(e) => setNotes((p) => ({ ...p, [a.id]: e.target.value }))} /></div><div className="space-y-1"><label className="text-xs text-muted-foreground">Rejection/reason (required for reject/needs info)</label><Input placeholder="Reason" value={reasons[a.id] ?? ""} onChange={(e) => setReasons((p) => ({ ...p, [a.id]: e.target.value }))} /></div></div>
          <div className="flex gap-2 flex-wrap">
            <Button size="sm" variant="outline" onClick={() => void act(a.id, "UNDER_REVIEW")}>Under review</Button>
            <Button size="sm" variant="outline" onClick={() => void act(a.id, "NEEDS_INFORMATION")}>Request info</Button>
            <Button size="sm" onClick={() => void act(a.id, "APPROVED")}>Approve</Button>
            <Button size="sm" variant="outline" onClick={() => void act(a.id, "REJECTED")}>Reject</Button>
          </div>
        </CardContent></Card>
      ))}{items.length===0 ? <Card><CardContent className="py-12 text-center text-sm text-muted-foreground">No applications found.</CardContent></Card> : null}</div>
    </div>
  );
}
