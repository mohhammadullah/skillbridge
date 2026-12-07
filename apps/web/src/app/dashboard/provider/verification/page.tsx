"use client";

import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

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
      <div><p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Trust</p><h1 className="text-navy mt-2 text-3xl font-bold tracking-tight">Provider Verification</h1><p className="text-muted-foreground mt-2 text-sm">Apply for verification. Only admin-approved applications receive a verified badge. No sensitive identity documents are collected in this phase.</p></div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {success ? <Alert>{success}</Alert> : null}
      {latest ? <Card><CardContent className="p-5"><p className="font-semibold text-navy">Current status: {latest.status}</p><p className="text-sm text-muted-foreground mt-1">Type: {latest.type} · Submitted {new Date(latest.submittedAt).toLocaleString()}</p>{latest.adminNote ? <p className="text-sm mt-2">Admin note: {latest.adminNote}</p> : null}{latest.rejectionReason ? <p className="text-sm mt-2">Reason: {latest.rejectionReason}</p> : null}{latest.status === "NEEDS_INFORMATION" ? <p className="text-sm mt-2 text-amber-700">You can resubmit below with updated information.</p> : null}{latest.status === "REJECTED" ? <p className="text-sm mt-2 text-amber-700">You may submit a new application after rejection.</p> : null}</CardContent></Card> : null}
      <Card><CardContent className="p-5 space-y-3">
        <p className="font-semibold text-navy">Submit / Resubmit application</p>
        <select className="border rounded-md px-3 py-2 text-sm" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}><option value="FREELANCER">Freelancer</option><option value="SERVICE_PROVIDER">Service provider</option><option value="BUSINESS">Business</option></select>
        <Input placeholder="Full name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
        <Input placeholder="Business name (optional)" value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} />
        <Input placeholder="Professional title (optional)" value={form.professionalTitle} onChange={(e) => setForm({ ...form, professionalTitle: e.target.value })} />
        <Input placeholder="Bio (min 20 chars)" value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} />
        <Input placeholder="Experience summary" value={form.experienceSummary} onChange={(e) => setForm({ ...form, experienceSummary: e.target.value })} />
        <Input placeholder="Skills (comma separated)" value={form.skills} onChange={(e) => setForm({ ...form, skills: e.target.value })} />
        <Input placeholder="Service categories (comma separated)" value={form.serviceCategories} onChange={(e) => setForm({ ...form, serviceCategories: e.target.value })} />
        <Input placeholder="Public portfolio URL (https, optional)" value={form.portfolioUrl} onChange={(e) => setForm({ ...form, portfolioUrl: e.target.value })} />
        <Input placeholder="Public profile URL (https, optional)" value={form.profileUrl} onChange={(e) => setForm({ ...form, profileUrl: e.target.value })} />
        <Button onClick={() => void submit()} disabled={saving}>{saving ? "Submitting..." : "Submit application"}</Button>
      </CardContent></Card>
      <div className="space-y-3">
        <p className="font-semibold text-navy">Application history</p>
        {loading ? <p className="text-sm text-muted-foreground">Loading...</p> : null}
        {items.map((a) => (<Card key={a.id}><CardContent className="p-4"><p className="font-medium text-navy">{a.type} · {a.status}</p><p className="text-xs text-muted-foreground mt-1">{new Date(a.createdAt).toLocaleString()}</p>{a.rejectionReason ? <p className="text-sm mt-1">Reason: {a.rejectionReason}</p> : null}</CardContent></Card>))}
        {!loading && items.length === 0 ? <Card><CardContent className="py-8 text-center text-sm text-muted-foreground">No applications yet.</CardContent></Card> : null}
      </div>
    </div>
  );
}
