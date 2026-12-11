"use client";

import { useCallback, useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ImageUploadField } from "@/components/image-upload-field";
import { useDashboardCapabilities } from "../../capabilities";

type S = {
  id: string;
  title: string;
  description: string;
  category: string | null;
  status: string;
  durationMin: number;
  priceMinor: number;
  currency: string;
  imageUrl: string | null;
  mode: string;
  locationLabel: string | null;
  preparationNotes: string | null;
  areas?: Array<{ id?: string; city: string | null; district: string | null; division: string | null; country: string | null; label: string | null; latitude: number | null; longitude: number | null; radiusKm: number | null }>;
};

type AreaRow = { city: string; district: string; division: string; country: string; label: string; latitude: string; longitude: string; radiusKm: string };
const emptyAreaRow: AreaRow = { city: "", district: "", division: "", country: "", label: "", latitude: "", longitude: "", radiusKm: "" };

function parseAreas(rows: AreaRow[]) {
  const out: Array<Record<string, string | number>> = [];
  for (const a of rows) {
    const row: Record<string, string | number> = {};
    if (a.city.trim()) row.city = a.city.trim();
    if (a.district.trim()) row.district = a.district.trim();
    if (a.division.trim()) row.division = a.division.trim();
    if (a.country.trim()) row.country = a.country.trim();
    if (a.label.trim()) row.label = a.label.trim();
    if (a.latitude.trim()) row.latitude = Number(a.latitude);
    if (a.longitude.trim()) row.longitude = Number(a.longitude);
    if (a.radiusKm.trim()) row.radiusKm = Number(a.radiusKm);
    if (Object.keys(row).length > 0) out.push(row);
  }
  return out;
}

function validateAreas(rows: AreaRow[]): string | null {
  if (rows.length > 20) return "At most 20 service areas are allowed.";
  for (const a of rows) {
    const hasText = Boolean(a.city.trim() || a.district.trim() || a.label.trim());
    const hasLat = Boolean(a.latitude.trim());
    const hasLng = Boolean(a.longitude.trim());
    const hasRadius = Boolean(a.radiusKm.trim());
    if (!hasText && !hasLat && !hasLng && !hasRadius && !a.division.trim() && !a.country.trim()) continue;
    if (hasLat !== hasLng) return "Each area's latitude and longitude must be provided together.";
    if (hasLat && hasLng) {
      const la = Number(a.latitude); const lo = Number(a.longitude);
      if (!Number.isFinite(la) || la < -90 || la > 90) return "Latitude must be between -90 and 90.";
      if (!Number.isFinite(lo) || lo < -180 || lo > 180) return "Longitude must be between -180 and 180.";
    }
    if (hasRadius) {
      if (!hasLat || !hasLng) return "Radius requires latitude and longitude.";
      const r = Number(a.radiusKm);
      if (!Number.isFinite(r) || r <= 0 || r > 500) return "Radius must be between 0.1 and 500 km.";
    }
    if (!hasText && !hasLat && !hasLng) return "Each area needs a city, district, label, or coordinates.";
  }
  return null;
}

type ServiceForm = {
  title: string;
  description: string;
  category: string;
  durationMin: string;
  priceMinor: string;
  currency: string;
  imageUrl: string;
  mode: string;
  locationLabel: string;
  preparationNotes: string;
  areas: AreaRow[];
};

const emptyForm: ServiceForm = { title: "", description: "", category: "", durationMin: "30", priceMinor: "0", currency: "BDT", imageUrl: "", mode: "ONLINE", locationLabel: "", preparationNotes: "", areas: [] };
const textareaClass = "flex w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-foreground shadow-none transition-colors placeholder:text-muted-foreground hover:border-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50";
const selectClass = "flex h-10 w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-foreground hover:border-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50";

function tone(s: string) {
  return s === "ACTIVE" ? "bg-emerald-50 text-emerald-700 border-emerald-100" : "bg-slate-100 text-slate-600 border-slate-200";
}

function toForm(s: S): ServiceForm {
  return {
    title: s.title,
    description: s.description,
    category: s.category ?? "",
    durationMin: String(s.durationMin),
    priceMinor: String(s.priceMinor),
    currency: s.currency,
    imageUrl: s.imageUrl ?? "",
    mode: s.mode,
    locationLabel: s.locationLabel ?? "",
    preparationNotes: s.preparationNotes ?? "",
    areas: (s.areas ?? []).map((a) => ({ city: a.city ?? "", district: a.district ?? "", division: a.division ?? "", country: a.country ?? "", label: a.label ?? "", latitude: a.latitude != null ? String(a.latitude) : "", longitude: a.longitude != null ? String(a.longitude) : "", radiusKm: a.radiusKm != null ? String(a.radiusKm) : "" })),
  };
}

function toPayload(f: ServiceForm) {
  return {
    title: f.title.trim(),
    description: f.description.trim(),
    category: f.category.trim() || undefined,
    durationMin: Number(f.durationMin),
    priceMinor: Number(f.priceMinor),
    currency: f.currency.trim().toUpperCase() || "BDT",
    imageUrl: f.imageUrl.trim() || undefined,
    mode: f.mode,
    locationLabel: f.locationLabel.trim() || undefined,
    preparationNotes: f.preparationNotes.trim() || undefined,
    areas: parseAreas(f.areas),
  };
}

function ServiceFields({ form, setForm, prefix }: { form: ServiceForm; setForm: (f: ServiceForm) => void; prefix: string }) {
  const set = (patch: Partial<ServiceForm>) => setForm({ ...form, ...patch });
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2 sm:col-span-2"><Label htmlFor={`${prefix}-title`}>Title</Label><Input id={`${prefix}-title`} value={form.title} onChange={(e) => set({ title: e.target.value })} /></div>
      <div className="space-y-2 sm:col-span-2">
        <Label htmlFor={`${prefix}-description`}>Description</Label>
        <textarea id={`${prefix}-description`} className={textareaClass} rows={4} value={form.description} onChange={(e) => set({ description: e.target.value })} />
      </div>
      <div className="space-y-2"><Label htmlFor={`${prefix}-category`}>Category</Label><Input id={`${prefix}-category`} value={form.category} onChange={(e) => set({ category: e.target.value })} /></div>
      <div className="space-y-2">
        <Label htmlFor={`${prefix}-mode`}>Mode</Label>
        <select id={`${prefix}-mode`} className={selectClass} value={form.mode} onChange={(e) => set({ mode: e.target.value })}>
          <option value="ONLINE">Online</option>
          <option value="IN_PERSON">In person</option>
          <option value="BOTH">Both</option>
        </select>
      </div>
      <div className="space-y-2"><Label htmlFor={`${prefix}-duration`}>Duration (minutes, 5–480)</Label><Input id={`${prefix}-duration`} inputMode="numeric" value={form.durationMin} onChange={(e) => set({ durationMin: e.target.value })} /></div>
      <div className="space-y-2"><Label htmlFor={`${prefix}-price`}>Price (minor units)</Label><Input id={`${prefix}-price`} inputMode="numeric" value={form.priceMinor} onChange={(e) => set({ priceMinor: e.target.value })} /></div>
      <div className="space-y-2"><Label htmlFor={`${prefix}-currency`}>Currency</Label><Input id={`${prefix}-currency`} value={form.currency} onChange={(e) => set({ currency: e.target.value })} /></div>
      <div className="space-y-2"><Label htmlFor={`${prefix}-location`}>Location label</Label><Input id={`${prefix}-location`} value={form.locationLabel} onChange={(e) => set({ locationLabel: e.target.value })} placeholder="e.g. Dhaka studio" /></div>
      <div className="space-y-3 sm:col-span-2">
        <div>
          <p className="text-sm font-semibold text-navy">Service coverage areas</p>
          <p className="mt-1 text-xs text-muted-foreground">For in-person appointments, customers must be inside one of these areas. Add a city/district, or coordinates with an optional radius (km).</p>
        </div>
        {form.areas.map((a, i) => {
          const patch = (p: Partial<AreaRow>) => set({ areas: form.areas.map((r, j) => (j === i ? { ...r, ...p } : r)) });
          return (
            <div key={i} className="space-y-3 rounded-xl border border-border bg-slate-50 p-4">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-navy">Area {i + 1}</p>
                <Button type="button" size="sm" variant="outline" onClick={() => set({ areas: form.areas.filter((_, j) => j !== i) })}>Remove area</Button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2"><Label htmlFor={`${prefix}-area-${i}-city`}>City</Label><Input id={`${prefix}-area-${i}-city`} placeholder="e.g. Dhaka" value={a.city} onChange={(e) => patch({ city: e.target.value })} /></div>
                <div className="space-y-2"><Label htmlFor={`${prefix}-area-${i}-district`}>District</Label><Input id={`${prefix}-area-${i}-district`} placeholder="e.g. Mirpur" value={a.district} onChange={(e) => patch({ district: e.target.value })} /></div>
                <div className="space-y-2"><Label htmlFor={`${prefix}-area-${i}-division`}>Division</Label><Input id={`${prefix}-area-${i}-division`} placeholder="e.g. Dhaka Division" value={a.division} onChange={(e) => patch({ division: e.target.value })} /></div>
                <div className="space-y-2"><Label htmlFor={`${prefix}-area-${i}-country`}>Country</Label><Input id={`${prefix}-area-${i}-country`} placeholder="e.g. Bangladesh" value={a.country} onChange={(e) => patch({ country: e.target.value })} /></div>
                <div className="space-y-2 sm:col-span-2"><Label htmlFor={`${prefix}-area-${i}-label`}>Label</Label><Input id={`${prefix}-area-${i}-label`} placeholder="e.g. Dhaka metro area" value={a.label} onChange={(e) => patch({ label: e.target.value })} /></div>
                <div className="space-y-2"><Label htmlFor={`${prefix}-area-${i}-lat`}>Latitude (optional)</Label><Input id={`${prefix}-area-${i}-lat`} inputMode="decimal" placeholder="e.g. 23.8103" value={a.latitude} onChange={(e) => patch({ latitude: e.target.value })} /></div>
                <div className="space-y-2"><Label htmlFor={`${prefix}-area-${i}-lng`}>Longitude (optional)</Label><Input id={`${prefix}-area-${i}-lng`} inputMode="decimal" placeholder="e.g. 90.4125" value={a.longitude} onChange={(e) => patch({ longitude: e.target.value })} /></div>
                <div className="space-y-2"><Label htmlFor={`${prefix}-area-${i}-radius`}>Radius km (optional)</Label><Input id={`${prefix}-area-${i}-radius`} inputMode="decimal" placeholder="e.g. 25" value={a.radiusKm} onChange={(e) => patch({ radiusKm: e.target.value })} /></div>
              </div>
            </div>
          );
        })}
        <Button type="button" variant="outline" disabled={form.areas.length >= 20} onClick={() => set({ areas: [...form.areas, { ...emptyAreaRow }] })}>Add service area</Button>
      </div>
      <div className="space-y-2 sm:col-span-2"><ImageUploadField id={`${prefix}-image`} label="Service image" value={form.imageUrl} onChange={(url) => set({ imageUrl: url })} /></div>
      <div className="space-y-2 sm:col-span-2">
        <Label htmlFor={`${prefix}-prep`}>Preparation notes</Label>
        <textarea id={`${prefix}-prep`} className={textareaClass} rows={3} value={form.preparationNotes} onChange={(e) => set({ preparationNotes: e.target.value })} />
      </div>
    </div>
  );
}

export default function ProviderAppointmentServices() {
  const { provider, refresh } = useDashboardCapabilities();
  const [items, setItems] = useState<S[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [reg, setReg] = useState({ displayName: "", timezone: "Asia/Dhaka" });
  const [f, setF] = useState<ServiceForm>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<ServiceForm>(emptyForm);
  const [savingEdit, setSavingEdit] = useState(false);

  const load = useCallback(async () => {
    if (provider.status !== "present") return;
    setLoading(true);
    try {
      const r = await fetch("/api/appointment-services/me", { cache: "no-store" });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error((d as { message?: string } | null)?.message ?? "Failed to load services");
      setItems(Array.isArray(d) ? (d as S[]) : []);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to load services");
    } finally {
      setLoading(false);
    }
  }, [provider.status]);

  useEffect(() => {
    if (provider.status === "present") {
      void load();
    } else {
      setItems([]);
      setLoading(false);
    }
  }, [provider.status, load]);

  const register = async () => {
    setErr(null);
    setMsg(null);
    try {
      const isUpdate = provider.status === "present";
      const r = isUpdate
        ? await fetch("/api/appointment-providers/me", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(reg) })
        : await fetch("/api/appointment-providers/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(reg) });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error((d as { message?: string } | null)?.message ?? "Failed");
      setMsg(isUpdate ? "Provider profile updated." : "Provider profile ready.");
      await refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed");
    }
  };

  const create = async () => {
    setErr(null);
    setMsg(null);
    const areaError = validateAreas(f.areas);
    if (areaError) { setErr(areaError); return; }
    try {
      const r = await fetch("/api/appointment-services/create", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(toPayload(f)),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error((d as { message?: string } | null)?.message ?? "Failed");
      setMsg("Service created.");
      setF(emptyForm);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed");
    }
  };

  const saveEdit = async (id: string) => {
    setErr(null);
    setMsg(null);
    const areaError = validateAreas(editForm.areas);
    if (areaError) { setErr(areaError); return; }
    setSavingEdit(true);
    try {
      const r = await fetch(`/api/appointment-services/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(toPayload(editForm)),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error((d as { message?: string } | null)?.message ?? "Failed to save changes");
      setMsg("Service updated. Existing booked appointments keep their original price and duration.");
      setEditingId(null);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save changes");
    } finally {
      setSavingEdit(false);
    }
  };

  const act = async (id: string, a: string) => {
    setErr(null);
    const r = await fetch(`/api/appointment-services/${id}/${a}`, { method: "POST" });
    if (!r.ok) {
      const d = await r.json().catch(() => null);
      setErr((d as { message?: string } | null)?.message ?? "Action failed");
      return;
    }
    await load();
  };

  const profileMissing = provider.status === "missing";
  const profileUnknown = provider.status === "unknown";
  const profileLoading = provider.status === "loading";
  const profileReady = provider.status === "present";

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-electric-blue">Provider</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Appointment services</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Register your provider profile and manage appointment services. Edits apply to new bookings; existing booked appointments keep their original price and duration.</p>
      </div>
      {err ? <Alert variant="destructive">{err}</Alert> : null}
      {msg ? <Alert>{msg}</Alert> : null}
      {profileUnknown ? <Alert variant="destructive">Could not confirm provider profile status. Please refresh and try again.</Alert> : null}
      {profileMissing ? <Alert>Complete your provider profile first. Service creation and management unlock after registration.</Alert> : null}

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Provider profile</CardTitle>
            <CardDescription>
              {profileReady
                ? "Your appointment provider profile is active."
                : "Register your appointment provider profile to manage services."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {profileLoading ? <div className="h-20 animate-pulse rounded-xl bg-muted" /> : null}
            {!profileLoading ? (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label>Display name</Label>
                    <Input value={reg.displayName} onChange={(e) => setReg({ ...reg, displayName: e.target.value })} placeholder="Your provider name" />
                  </div>
                  <div className="space-y-2">
                    <Label>Timezone (IANA)</Label>
                    <Input value={reg.timezone} onChange={(e) => setReg({ ...reg, timezone: e.target.value })} placeholder="Asia/Dhaka" />
                  </div>
                </div>
                <Button onClick={() => void register()} disabled={reg.displayName.trim().length < 2 || reg.timezone.trim().length < 2}>
                  {profileReady ? "Update provider profile" : "Save provider profile"}
                </Button>
              </>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Create appointment service</CardTitle>
            <CardDescription>
              {profileReady ? "Create a draft service, then activate it." : "Available after your provider profile is created."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {!profileReady ? (
              <p className="text-sm text-muted-foreground">Finish provider profile setup to create and manage appointment services.</p>
            ) : (
              <>
                <ServiceFields form={f} setForm={setF} prefix="new" />
                <Button onClick={() => void create()}>Create draft service</Button>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="space-y-3">
        <h2 className="text-xl font-semibold text-navy">Your services</h2>
        {!profileReady ? (
          <Card><CardContent className="py-10 text-center"><p className="font-semibold text-navy">Provider profile required</p><p className="mt-2 text-sm text-muted-foreground">Create your provider profile first to view and manage appointment services.</p></CardContent></Card>
        ) : null}
        {profileReady && loading ? <div className="space-y-3">{Array.from({ length: 2 }).map((_, i) => <div key={i} className="h-24 animate-pulse rounded-2xl border bg-card" />)}</div> : null}
        {profileReady && !loading && items.length === 0 ? <Card><CardContent className="py-14 text-center"><p className="font-semibold text-navy">No services yet</p><p className="mt-2 text-sm text-muted-foreground">Create a service to start accepting appointments.</p></CardContent></Card> : null}
        {profileReady ? items.map((s) => (
          <Card key={s.id}>
            <CardContent className="space-y-4 p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-navy">{s.title}</p>
                    <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${tone(s.status)}`}>{s.status}</span>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">{s.durationMin} min · {s.priceMinor} {s.currency} · {s.mode}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => { setEditingId(editingId === s.id ? null : s.id); setEditForm(toForm(s)); }}>Edit</Button>
                  <Button size="sm" variant="outline" onClick={() => void act(s.id, "activate")}>Activate</Button>
                  <Button size="sm" variant="outline" onClick={() => void act(s.id, "deactivate")}>Deactivate</Button>
                </div>
              </div>
              {editingId === s.id ? (
                <div className="space-y-4 border-t border-border pt-4">
                  <ServiceFields form={editForm} setForm={setEditForm} prefix={`edit-${s.id}`} />
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => void saveEdit(s.id)} disabled={savingEdit}>{savingEdit ? "Saving…" : "Save changes"}</Button>
                    <Button size="sm" variant="outline" onClick={() => setEditingId(null)}>Cancel</Button>
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>
        )) : null}
      </div>
    </div>
  );
}
