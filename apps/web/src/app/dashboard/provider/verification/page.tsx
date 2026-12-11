"use client";

import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type AppRow = {
  id: string;
  type: string;
  status: string;
  fullName: string;
  businessName: string | null;
  professionalTitle: string | null;
  bio: string;
  experienceSummary: string;
  skills: string[];
  serviceCategories: string[];
  portfolioUrl: string | null;
  profileUrl: string | null;
  adminNote: string | null;
  rejectionReason: string | null;
  createdAt: string;
  submittedAt: string;
  reviewedAt: string | null;
};

const empty = { type: "FREELANCER", fullName: "", businessName: "", professionalTitle: "", bio: "", experienceSummary: "", skills: "", serviceCategories: "", portfolioUrl: "", profileUrl: "" };
type FormState = typeof empty;

const TYPES = [
  { value: "FREELANCER", label: "Freelancer" },
  { value: "SERVICE_PROVIDER", label: "Service provider" },
  { value: "BUSINESS", label: "Business" },
];

function tone(s: string) {
  if (s === "APPROVED") return "bg-emerald-50 text-emerald-700 border-emerald-100";
  if (s === "REJECTED") return "bg-red-50 text-red-700 border-red-100";
  if (s === "NEEDS_INFORMATION") return "bg-amber-50 text-amber-700 border-amber-100";
  return "bg-slate-100 text-slate-600 border-slate-200";
}

function stepsFor(status: string): Array<{ label: string; state: "done" | "current" | "todo" }> {
  const terminal = status === "APPROVED" ? "Approved" : status === "REJECTED" ? "Rejected" : status === "NEEDS_INFORMATION" ? "Needs information" : null;
  if (terminal) {
    return [
      { label: "Submitted", state: "done" },
      { label: "Under review", state: "done" },
      { label: terminal, state: "current" },
    ];
  }
  if (status === "UNDER_REVIEW") {
    return [
      { label: "Submitted", state: "done" },
      { label: "Under review", state: "current" },
      { label: "Decision", state: "todo" },
    ];
  }
  return [
    { label: "Submitted", state: "current" },
    { label: "Under review", state: "todo" },
    { label: "Decision", state: "todo" },
  ];
}

function StatusStepper({ status }: { status: string }) {
  const steps = stepsFor(status);
  return (
    <ol className="flex flex-wrap items-center gap-2" aria-label={`Application progress: ${status.replaceAll("_", " ")}`}>
      {steps.map((step, i) => (
        <li key={step.label} className="flex items-center gap-2" aria-current={step.state === "current" ? "step" : undefined}>
          <span
            aria-hidden="true"
            className={`flex h-6 w-6 items-center justify-center rounded-full border text-[11px] font-bold ${
              step.state === "done"
                ? "border-emerald-600 bg-emerald-600 text-white"
                : step.state === "current"
                  ? "border-electric-blue bg-electric-blue text-white"
                  : "border-border bg-white text-muted-foreground"
            }`}
          >
            {step.state === "done" ? "✓" : i + 1}
          </span>
          <span className={`text-sm ${step.state === "current" ? "font-semibold text-navy" : "text-muted-foreground"}`}>{step.label}</span>
          {i < steps.length - 1 ? <span aria-hidden="true" className="mx-1 h-px w-6 bg-border" /> : null}
        </li>
      ))}
    </ol>
  );
}

export default function ProviderVerificationPage() {
  const [items, setItems] = useState<AppRow[]>([]);
  const [form, setForm] = useState<FormState>(empty);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [prefilledKey, setPrefilledKey] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/provider-verification/me", { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error((data as { message?: string } | null)?.message ?? "Failed to load verification status");
      setItems(Array.isArray(data) ? (data as AppRow[]) : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load verification status");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { void load(); }, []);

  const latest = items.find((a) => a.type === form.type) ?? null;
  const needsInfo = latest?.status === "NEEDS_INFORMATION";
  const formBlocked = latest ? ["PENDING", "UNDER_REVIEW", "APPROVED"].includes(latest.status) : false;

  // Prefill-once per NEEDS_INFORMATION row so applicants edit their last answers.
  useEffect(() => {
    if (!latest || latest.status !== "NEEDS_INFORMATION") return;
    const key = `${latest.id}:${latest.submittedAt}`;
    if (prefilledKey === key) return;
    setPrefilledKey(key);
    setForm({
      type: latest.type,
      fullName: latest.fullName,
      businessName: latest.businessName ?? "",
      professionalTitle: latest.professionalTitle ?? "",
      bio: latest.bio,
      experienceSummary: latest.experienceSummary,
      skills: latest.skills.join(", "),
      serviceCategories: latest.serviceCategories.join(", "),
      portfolioUrl: latest.portfolioUrl ?? "",
      profileUrl: latest.profileUrl ?? "",
    });
  }, [latest, prefilledKey]);

  const submit = async () => {
    setSaving(true);
    setError(null);
    setSuccess(null);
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
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error((data as { message?: string } | null)?.message ?? "Failed to submit application");
      setSuccess(needsInfo ? "Application resubmitted. Status will update after admin review." : "Application submitted. Status will update after admin review.");
      setPrefilledKey(null);
      setForm({ ...empty, type: form.type });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to submit application");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-electric-blue">Provider</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Provider verification</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Apply for verification. Only admin-approved applications receive a verified badge. No sensitive identity documents are collected in this phase.</p>
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {success ? <Alert>{success}</Alert> : null}

      <div className="space-y-2">
        <Label htmlFor="verification-type">Application type</Label>
        <select
          id="verification-type"
          className="flex h-10 w-full max-w-xs rounded-lg border border-border bg-card px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          value={form.type}
          onChange={(e) => { setForm({ ...empty, type: e.target.value }); setPrefilledKey(null); }}
        >
          {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
      </div>

      {latest ? (
        <Card><CardContent className="space-y-3 p-5">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-semibold text-navy">Current status</p>
            <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${tone(latest.status)}`}>{latest.status.replaceAll("_", " ")}</span>
          </div>
          <StatusStepper status={latest.status} />
          <p className="text-sm text-muted-foreground">
            Type: {latest.type} · Submitted {new Date(latest.submittedAt).toLocaleString()}
            {latest.reviewedAt ? ` · Reviewed ${new Date(latest.reviewedAt).toLocaleString()}` : ""}
          </p>
          {latest.adminNote ? <p className="text-sm text-muted-foreground"><span className="font-medium text-foreground">Admin note:</span> {latest.adminNote}</p> : null}
          {latest.rejectionReason ? <p className="text-sm text-muted-foreground"><span className="font-medium text-foreground">Reason:</span> {latest.rejectionReason}</p> : null}
          {latest.status === "NEEDS_INFORMATION" ? <Alert>An admin needs more information. Your previous answers are prefilled below — update them and resubmit.</Alert> : null}
          {latest.status === "REJECTED" ? <Alert variant="destructive">This application was rejected. You can submit a new application below.</Alert> : null}
          {latest.status === "APPROVED" ? <Alert>You are verified for this type. The badge shows on your public profile.</Alert> : null}
          {latest.status === "PENDING" || latest.status === "UNDER_REVIEW" ? <p className="text-sm text-muted-foreground">Your application is with an admin. You can submit again after a decision or a request for more information.</p> : null}
        </CardContent></Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{needsInfo ? "Resubmit application" : latest?.status === "REJECTED" ? "Submit a new application" : "Submit application"}</CardTitle>
          <CardDescription>Provide accurate professional information. Public URLs only.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <fieldset disabled={formBlocked} className="space-y-4 disabled:opacity-60">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2"><Label>Full name</Label><Input value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></div>
              <div className="space-y-2"><Label>Business name (optional)</Label><Input value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} /></div>
              <div className="space-y-2"><Label>Professional title (optional)</Label><Input value={form.professionalTitle} onChange={(e) => setForm({ ...form, professionalTitle: e.target.value })} /></div>
              <div className="space-y-2"><Label>Bio (min 20 chars)</Label><Input value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} /></div>
              <div className="space-y-2"><Label>Experience summary</Label><Input value={form.experienceSummary} onChange={(e) => setForm({ ...form, experienceSummary: e.target.value })} /></div>
              <div className="space-y-2"><Label>Skills (comma separated)</Label><Input value={form.skills} onChange={(e) => setForm({ ...form, skills: e.target.value })} /></div>
              <div className="space-y-2"><Label>Service categories (comma separated)</Label><Input value={form.serviceCategories} onChange={(e) => setForm({ ...form, serviceCategories: e.target.value })} /></div>
              <div className="space-y-2"><Label>Public portfolio URL (https, optional)</Label><Input placeholder="https://..." value={form.portfolioUrl} onChange={(e) => setForm({ ...form, portfolioUrl: e.target.value })} /></div>
              <div className="space-y-2"><Label>Public profile URL (https, optional)</Label><Input placeholder="https://..." value={form.profileUrl} onChange={(e) => setForm({ ...form, profileUrl: e.target.value })} /></div>
            </div>
            <Button onClick={() => void submit()} disabled={saving}>{saving ? "Submitting..." : needsInfo ? "Resubmit application" : "Submit application"}</Button>
          </fieldset>
          {formBlocked ? <p className="text-sm text-muted-foreground">The form is locked while this application is {latest?.status.replaceAll("_", " ").toLowerCase()}. Switch type above to apply for a different one, or wait for the admin decision.</p> : null}
        </CardContent>
      </Card>

      <div className="space-y-3">
        <h2 className="text-xl font-semibold text-navy">Application history</h2>
        {loading ? <div className="space-y-3">{Array.from({ length: 2 }).map((_, i) => <div key={i} className="h-20 animate-pulse rounded-2xl border bg-card motion-reduce:animate-none" />)}</div> : null}
        {!loading && items.length === 0 ? <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">No applications yet.</CardContent></Card> : null}
        {items.map((a) => (
          <Card key={a.id}><CardContent className="flex flex-col gap-2 p-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-medium text-navy">{a.type.replaceAll("_", " ")}</p>
                <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${tone(a.status)}`}>{a.status.replaceAll("_", " ")}</span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {new Date(a.createdAt).toLocaleString()}
                {a.reviewedAt ? ` · Reviewed ${new Date(a.reviewedAt).toLocaleString()}` : ""}
              </p>
              {a.adminNote ? <p className="mt-1 text-sm text-muted-foreground"><span className="font-medium text-foreground">Admin note:</span> {a.adminNote}</p> : null}
              {a.rejectionReason ? <p className="mt-1 text-sm text-muted-foreground">Reason: {a.rejectionReason}</p> : null}
            </div>
          </CardContent></Card>
        ))}
      </div>
    </div>
  );
}
