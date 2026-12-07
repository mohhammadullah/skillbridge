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
      <div><p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Admin</p><h1 className="text-navy mt-2 text-3xl font-bold tracking-tight">Provider Verifications</h1><p className="text-muted-foreground mt-2 text-sm">Review applications. Only approved applications create a verified badge. No automatic role/financial privileges.</p></div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      <div className="flex gap-2 items-center">
        <label className="text-sm">Filter status</label>
        <select className="border rounded-md px-3 py-2 text-sm" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">All</option><option value="PENDING">PENDING</option><option value="UNDER_REVIEW">UNDER_REVIEW</option><option value="NEEDS_INFORMATION">NEEDS_INFORMATION</option><option value="APPROVED">APPROVED</option><option value="REJECTED">REJECTED</option>
        </select>
      </div>
      <div className="space-y-3">{items.map((a) => (
        <Card key={a.id}><CardContent className="p-5 space-y-3">
          <div><p className="text-navy font-semibold">{a.fullName} ({a.applicant.email}) · {a.type} · {a.status}</p>
          <p className="text-xs text-muted-foreground mt-1">Applicant role: {a.applicant.role} · {new Date(a.createdAt).toLocaleString()}</p>
          {a.businessName ? <p className="text-sm mt-1">Business: {a.businessName}</p> : null}
          <p className="text-sm mt-2">{a.bio}</p>
          <p className="text-sm mt-1 text-muted-foreground">Experience: {a.experienceSummary}</p>
          <p className="text-xs mt-1 text-muted-foreground">Skills: {a.skills.join(", ") || "—"} | Categories: {a.serviceCategories.join(", ") || "—"}</p>
          {a.portfolioUrl ? <p className="text-xs mt-1">Portfolio: {a.portfolioUrl}</p> : null}
          {a.profileUrl ? <p className="text-xs mt-1">Profile: {a.profileUrl}</p> : null}
          {a.adminNote ? <p className="text-sm mt-2">Admin note: {a.adminNote}</p> : null}
          {a.rejectionReason ? <p className="text-sm mt-1">Rejection reason: {a.rejectionReason}</p> : null}</div>
          <Input placeholder="Admin note" value={notes[a.id] ?? ""} onChange={(e) => setNotes((p) => ({ ...p, [a.id]: e.target.value }))} />
          <Input placeholder="Rejection/reason (required for reject/needs info)" value={reasons[a.id] ?? ""} onChange={(e) => setReasons((p) => ({ ...p, [a.id]: e.target.value }))} />
          <div className="flex gap-2 flex-wrap">
            <Button size="sm" variant="outline" onClick={() => void act(a.id, "UNDER_REVIEW")}>Under review</Button>
            <Button size="sm" variant="outline" onClick={() => void act(a.id, "NEEDS_INFORMATION")}>Request info</Button>
            <Button size="sm" onClick={() => void act(a.id, "APPROVED")}>Approve</Button>
            <Button size="sm" variant="outline" onClick={() => void act(a.id, "REJECTED")}>Reject</Button>
          </div>
        </CardContent></Card>
      ))}{items.length===0 ? <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">No applications found.</CardContent></Card> : null}</div>
    </div>
  );
}
