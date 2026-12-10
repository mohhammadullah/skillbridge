"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ImageUploadField } from "@/components/image-upload-field";

type B = {
  id: string;
  name: string;
  slug: string;
  status: string;
  isVerified: boolean;
  description: string;
  addressLine1: string;
  district: string | null;
  area: string | null;
  phone: string | null;
  publicEmail: string | null;
  websiteUrl: string | null;
  logoUrl: string | null;
  coverImageUrl: string | null;
};

type BusinessForm = {
  name: string;
  description: string;
  addressLine1: string;
  district: string;
  area: string;
  phone: string;
  publicEmail: string;
  websiteUrl: string;
  logoUrl: string;
  coverImageUrl: string;
};

const emptyForm: BusinessForm = { name: "", description: "", addressLine1: "", district: "", area: "", phone: "", publicEmail: "", websiteUrl: "", logoUrl: "", coverImageUrl: "" };
const textareaClass = "flex w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-foreground shadow-none transition-colors placeholder:text-muted-foreground hover:border-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50";

function tone(s: string) {
  if (s === "APPROVED" || s === "ACTIVE") return "bg-emerald-50 text-emerald-700 border-emerald-100";
  if (s === "REJECTED" || s === "SUSPENDED") return "bg-red-50 text-red-700 border-red-100";
  return "bg-amber-50 text-amber-700 border-amber-100";
}

function BusinessFields({ form, setForm, prefix }: { form: BusinessForm; setForm: (f: BusinessForm) => void; prefix: string }) {
  const set = (patch: Partial<BusinessForm>) => setForm({ ...form, ...patch });
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2 sm:col-span-2"><Label htmlFor={`${prefix}-name`}>Business name</Label><Input id={`${prefix}-name`} value={form.name} onChange={(e) => set({ name: e.target.value })} /></div>
      <div className="space-y-2 sm:col-span-2">
        <Label htmlFor={`${prefix}-description`}>Description</Label>
        <textarea id={`${prefix}-description`} className={textareaClass} rows={4} value={form.description} onChange={(e) => set({ description: e.target.value })} />
      </div>
      <div className="space-y-2 sm:col-span-2"><Label htmlFor={`${prefix}-address`}>Address line 1</Label><Input id={`${prefix}-address`} value={form.addressLine1} onChange={(e) => set({ addressLine1: e.target.value })} /></div>
      <div className="space-y-2"><Label htmlFor={`${prefix}-district`}>District</Label><Input id={`${prefix}-district`} value={form.district} onChange={(e) => set({ district: e.target.value })} /></div>
      <div className="space-y-2"><Label htmlFor={`${prefix}-area`}>Area</Label><Input id={`${prefix}-area`} value={form.area} onChange={(e) => set({ area: e.target.value })} /></div>
      <div className="space-y-2"><Label htmlFor={`${prefix}-phone`}>Phone</Label><Input id={`${prefix}-phone`} value={form.phone} onChange={(e) => set({ phone: e.target.value })} /></div>
      <div className="space-y-2"><Label htmlFor={`${prefix}-email`}>Public email</Label><Input id={`${prefix}-email`} type="email" value={form.publicEmail} onChange={(e) => set({ publicEmail: e.target.value })} /></div>
      <div className="space-y-2"><Label htmlFor={`${prefix}-website`}>Website</Label><Input id={`${prefix}-website`} value={form.websiteUrl} onChange={(e) => set({ websiteUrl: e.target.value })} placeholder="https://…" /></div>
      <div className="space-y-2 sm:col-span-2"><ImageUploadField id={`${prefix}-logo`} label="Logo" value={form.logoUrl} onChange={(url) => set({ logoUrl: url })} /></div>
      <div className="space-y-2 sm:col-span-2"><ImageUploadField id={`${prefix}-cover`} label="Cover image" value={form.coverImageUrl} onChange={(url) => set({ coverImageUrl: url })} /></div>
    </div>
  );
}

function toPayload(f: BusinessForm) {
  return {
    name: f.name.trim(),
    description: f.description.trim(),
    addressLine1: f.addressLine1.trim(),
    district: f.district.trim() || undefined,
    area: f.area.trim() || undefined,
    phone: f.phone.trim() || undefined,
    publicEmail: f.publicEmail.trim() || undefined,
    websiteUrl: f.websiteUrl.trim() || undefined,
    logoUrl: f.logoUrl.trim() || undefined,
    coverImageUrl: f.coverImageUrl.trim() || undefined,
  };
}

export default function BusinessProfilePage() {
  const [items, setItems] = useState<B[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [f, setF] = useState<BusinessForm>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<BusinessForm>(emptyForm);
  const [savingEdit, setSavingEdit] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const r = await fetch("/api/local-businesses/me", { cache: "no-store" });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error((d as { message?: string } | null)?.message ?? "Failed to load business profile");
      setItems(Array.isArray(d) ? (d as B[]) : []);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to load business profile");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const create = async () => {
    setErr(null);
    setMsg(null);
    try {
      const r = await fetch("/api/local-businesses", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(toPayload(f)) });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error((d as { message?: string } | null)?.message ?? "Failed to create business");
      setMsg("Business created (draft).");
      setF(emptyForm);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to create business");
    }
  };

  const saveEdit = async (id: string) => {
    setErr(null);
    setMsg(null);
    setSavingEdit(true);
    try {
      const r = await fetch(`/api/local-businesses/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(toPayload(editForm)) });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error((d as { message?: string } | null)?.message ?? "Failed to save changes");
      setMsg("Business profile updated.");
      setEditingId(null);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save changes");
    } finally {
      setSavingEdit(false);
    }
  };

  const submit = async (id: string) => {
    setErr(null);
    const r = await fetch(`/api/local-businesses/${id}/submit`, { method: "POST" });
    if (!r.ok) {
      const d = await r.json().catch(() => null);
      setErr((d as { message?: string } | null)?.message ?? "Submit failed");
      return;
    }
    await load();
  };

  const archive = async (id: string) => {
    setErr(null);
    const r = await fetch(`/api/local-businesses/${id}/archive`, { method: "POST" });
    if (!r.ok) {
      const d = await r.json().catch(() => null);
      setErr((d as { message?: string } | null)?.message ?? "Archive failed");
      return;
    }
    await load();
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-electric-blue">Business</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Local business profile</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Create and manage your local business profile. Submission goes through admin review. After approval you can set opening hours and answer customer inquiries.</p>
      </div>
      {err ? <Alert variant="destructive">{err}</Alert> : null}
      {msg ? <Alert>{msg}</Alert> : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Create business profile</CardTitle>
          <CardDescription>Start with a draft. You can submit for review when ready.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <BusinessFields form={f} setForm={setF} prefix="new" />
          <Button onClick={() => void create()}>Create draft</Button>
        </CardContent>
      </Card>

      <div className="space-y-3">
        <h2 className="text-xl font-semibold text-navy">Your businesses</h2>
        {loading ? <div className="space-y-3">{Array.from({ length: 2 }).map((_, i) => <div key={i} className="h-24 animate-pulse rounded-2xl border bg-card" />)}</div> : null}
        {!loading && items.length === 0 ? <Card><CardContent className="py-14 text-center"><p className="font-semibold text-navy">No business profile yet</p><p className="mt-2 text-sm text-muted-foreground">Create a draft above to get started.</p></CardContent></Card> : null}
        {items.map((b) => (
          <Card key={b.id}>
            <CardContent className="space-y-4 p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-navy">{b.name}</p>
                    <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${tone(b.status)}`}>{b.status}</span>
                    {b.isVerified ? <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">Verified</span> : null}
                  </div>
                  <p className="mt-2 text-sm text-muted-foreground">Public page: /local/{b.slug}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" asChild><Link href={`/dashboard/business/${b.id}`}>Hours & inquiries</Link></Button>
                  <Button size="sm" variant="outline" onClick={() => { setEditingId(editingId === b.id ? null : b.id); setEditForm({ name: b.name, description: b.description, addressLine1: b.addressLine1, district: b.district ?? "", area: b.area ?? "", phone: b.phone ?? "", publicEmail: b.publicEmail ?? "", websiteUrl: b.websiteUrl ?? "", logoUrl: b.logoUrl ?? "", coverImageUrl: b.coverImageUrl ?? "" }); }}>Edit</Button>
                  {(b.status === "DRAFT" || b.status === "REJECTED") ? <Button size="sm" onClick={() => void submit(b.id)}>Submit for review</Button> : null}
                  {b.status !== "ARCHIVED" ? <Button size="sm" variant="outline" onClick={() => void archive(b.id)}>Archive</Button> : null}
                </div>
              </div>
              {editingId === b.id ? (
                <div className="space-y-4 border-t border-border pt-4">
                  <BusinessFields form={editForm} setForm={setEditForm} prefix={`edit-${b.id}`} />
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => void saveEdit(b.id)} disabled={savingEdit}>{savingEdit ? "Saving…" : "Save changes"}</Button>
                    <Button size="sm" variant="outline" onClick={() => setEditingId(null)}>Cancel</Button>
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
