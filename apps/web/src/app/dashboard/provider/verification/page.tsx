"use client";

import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type AppRow = { id: string; type: string; status: string; fullName: string; businessName: string | null; professionalTitle: string | null; adminNote: string | null; rejectionReason: string | null; createdAt: string; submittedAt: string };

const empty = { type: "FREELANCER", fullName: "", businessName: "", professionalTitle: "", bio: "", experienceSummary: "", skills: "", serviceCategories: "", portfolioUrl: "", profileUrl: "" };

export default function ProviderVerificationPage() {
  const [items, setItems] = useState<AppRow[]>([]);
  const [form, setForm] = useState(empty);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/provider-verification/me", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error((data as { message?: string })?.message ?? "Failed to load");
      setItems((data as AppRow[]) ?? []);
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to load"); } finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);

  const submit = async () => {
    setSaving(true); setError(null); setSuccess(null);
    try {
      const payload = {
        type: form.type,
        fullName: form.fullName.trim(),
        businessName: form.businessName.trim() || undefined,
        professionalTitle: form.professionalTitle.trim() || undefined,
        bio: form.bio.trim(),
        experienceSummary: form.experienceSummary.trim(),
        skills: form.skills.split(",").map((s) => s.trim()).filter(Boolean),
        serviceCategories: form.serviceCategories.split(",").map((s) => s.trim()).filter(Boolean),
        portfolioUrl: form.portfolioUrl.trim() || undefined,
        profileUrl: form.profileUrl.trim() || undefined,
      };
      const res = await fetch("/api/provider-verification", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const data = await res.json();
      if (!res.ok) throw new Error((data as { message?: string })?.message ?? "Failed to submit");
      setSuccess("Application submitted. Status will update after admin review.");
      setForm(empty);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to submit"); } finally { setSaving(false); }
  };

  const latest = items[0];
  return (
    <div className="space-y-6">
      <div><p className="text-sm font-semibold uppercase tracking-[0.18em] text-electric-blue">Provider</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">Provider verification</h1><p className="mt-2 text-sm leading-6 text-muted-foreground">Apply for verification. Only admin-approved applications receive a verified badge. No sensitive identity documents are collected in this phase.</p></div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {success ? <Alert>{success}</Alert> : null}
      {latest ? <Card><CardContent className="p-5 space-y-2"><p className="font-semibold text-navy">Current status: {latest.status}</p><p className="text-sm text-muted-foreground">Type: {latest.type} · Submitted {new Date(latest.submittedAt).toLocaleString()}</p>{latest.adminNote ? <p className="text-sm text-muted-foreground">Admin note: {latest.adminNote}</p> : null}{latest.rejectionReason ? <p className="text-sm text-muted-foreground">Reason: {latest.rejectionReason}</p> : null}{latest.status === "NEEDS_INFORMATION" ? <p className="text-sm text-amber-700">You can resubmit below with updated information.</p> : null}{latest.status === "REJECTED" ? <p className="text-sm text-amber-700">You may submit a new application after rejection.</p> : null}</CardContent></Card> : null}
      <Card><CardContent className="p-6 space-y-4">
        <p className="font-semibold text-navy">Submit / resubmit application</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2"><Label>Type</Label><select className="flex h-10 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}><option value="FREELANCER">Freelancer</option><option value="SERVICE_PROVIDER">Service provider</option><option value="BUSINESS">Business</option></select></div>
          <div className="space-y-2"><Label>Full name</Label><Input placeholder="Full name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></div>
          <div className="space-y-2"><Label>Business name (optional)</Label><Input placeholder="Business name" value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} /></div>
          <div className="space-y-2"><Label>Professional title (optional)</Label><Input placeholder="Professional title" value={form.professionalTitle} onChange={(e) => setForm({ ...form, professionalTitle: e.target.value })} /></div>
          <div className="space-y-2 sm:col-span-2"><Label>Bio (min 20 chars)</Label><Input placeholder="Bio" value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} /></div>
          <div className="space-y-2 sm:col-span-2"><Label>Experience summary</Label><Input placeholder="Experience summary" value={form.experienceSummary} onChange={(e) => setForm({ ...form, experienceSummary: e.target.value })} /></div>
          <div className="space-y-2"><Label>Skills (comma separated)</Label><Input placeholder="Skills" value={form.skills} onChange={(e) => setForm({ ...form, skills: e.target.value })} /></div>
          <div className="space-y-2"><Label>Service categories (comma separated)</Label><Input placeholder="Service categories" value={form.serviceCategories} onChange={(e) => setForm({ ...form, serviceCategories: e.target.value })} /></div>
          <div className="space-y-2"><Label>Public portfolio URL (https, optional)</Label><Input placeholder="https://..." value={form.portfolioUrl} onChange={(e) => setForm({ ...form, portfolioUrl: e.target.value })} /></div>
          <div className="space-y-2"><Label>Public profile URL (https, optional)</Label><Input placeholder="https://..." value={form.profileUrl} onChange={(e) => setForm({ ...form, profileUrl: e.target.value })} /></div>
        </div>
        <Button onClick={() => void submit()} disabled={saving}>{saving ? "Submitting..." : "Submit application"}</Button>
      </CardContent></Card>
      <div className="space-y-3">
        <p className="font-semibold text-navy">Application history</p>
        {loading ? <p className="text-sm text-muted-foreground">Loading...</p> : null}
        {items.map((a) => (<Card key={a.id}><CardContent className="p-4"><p className="font-medium text-navy">{a.type} · {a.status}</p><p className="mt-1 text-xs text-muted-foreground">{new Date(a.createdAt).toLocaleString()}</p>{a.rejectionReason ? <p className="mt-1 text-sm text-muted-foreground">Reason: {a.rejectionReason}</p> : null}</CardContent></Card>))}
        {!loading && items.length === 0 ? <Card><CardContent className="py-8 text-center text-sm text-muted-foreground">No applications yet.</CardContent></Card> : null}
      </div>
    </div>
  );
}
