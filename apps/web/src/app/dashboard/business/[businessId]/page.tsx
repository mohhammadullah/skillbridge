"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type HourRule = { dayOfWeek: number; openTime: string; closeTime: string; isClosed: boolean };
type HourOverride = { id: string; date: string; isClosed: boolean; openTime: string | null; closeTime: string | null; reason: string | null };
type Inquiry = {
  id: string;
  subject: string;
  message: string;
  contactPhone: string | null;
  status: "OPEN" | "RESPONDED" | "CLOSED" | "SPAM";
  ownerNote: string | null;
  createdAt: string;
  sender: { id: string; name: string | null };
};

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const selectClass = "flex h-10 w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-foreground hover:border-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50";

const TRANSITIONS: Record<Inquiry["status"], Array<{ to: Inquiry["status"]; label: string }>> = {
  OPEN: [
    { to: "RESPONDED", label: "Mark responded" },
    { to: "CLOSED", label: "Close" },
    { to: "SPAM", label: "Mark spam" },
  ],
  RESPONDED: [
    { to: "OPEN", label: "Reopen" },
    { to: "CLOSED", label: "Close" },
    { to: "SPAM", label: "Mark spam" },
  ],
  CLOSED: [{ to: "OPEN", label: "Reopen" }],
  SPAM: [],
};

function tone(s: string) {
  if (s === "OPEN") return "bg-amber-50 text-amber-700 border-amber-100";
  if (s === "RESPONDED") return "bg-emerald-50 text-emerald-700 border-emerald-100";
  if (s === "SPAM") return "bg-red-50 text-red-700 border-red-100";
  return "bg-slate-100 text-slate-600 border-slate-200";
}

export default function BusinessManagePage() {
  const params = useParams<{ businessId: string }>();
  const businessId = params.businessId;
  const [rules, setRules] = useState<HourRule[]>([]);
  const [overrides, setOverrides] = useState<HourOverride[]>([]);
  const [inquiries, setInquiries] = useState<Inquiry[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [hoursErr, setHoursErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [overrideForm, setOverrideForm] = useState({ date: "", isClosed: "false", openTime: "09:00", closeTime: "17:00", reason: "" });

  const loadHours = useCallback(async () => {
    try {
      const r = await fetch(`/api/local-businesses/${businessId}/hours`, { cache: "no-store" });
      const d = (await r.json().catch(() => null)) as { hours?: HourRule[]; overrides?: HourOverride[]; message?: string } | null;
      if (!r.ok) throw new Error(d?.message ?? "Failed to load hours");
      setRules(d?.hours ?? []);
      setOverrides(d?.overrides ?? []);
      setHoursErr(null);
    } catch (e) {
      setHoursErr(e instanceof Error ? e.message : "Failed to load hours");
    }
  }, [businessId]);

  const loadInquiries = useCallback(async () => {
    try {
      const r = await fetch(`/api/local-businesses/${businessId}/inquiries`, { cache: "no-store" });
      const d = (await r.json().catch(() => null)) as Inquiry[] | { message?: string } | null;
      if (!r.ok) throw new Error((d as { message?: string } | null)?.message ?? "Failed to load inquiries");
      setInquiries(Array.isArray(d) ? d : []);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to load inquiries");
    }
  }, [businessId]);

  useEffect(() => {
    void (async () => {
      await Promise.all([loadHours(), loadInquiries()]);
      setLoading(false);
    })();
  }, [loadHours, loadInquiries]);

  const saveHours = async () => {
    setErr(null);
    setMsg(null);
    const seen = new Set<number>();
    for (const r of rules) {
      if (seen.has(r.dayOfWeek)) return setErr("Only one rule per day is allowed.");
      seen.add(r.dayOfWeek);
      if (!r.isClosed && (!r.openTime || !r.closeTime)) return setErr("Open and close times are required for open days.");
      if (!r.isClosed && r.openTime >= r.closeTime) return setErr("Open time must be before close time.");
    }
    try {
      const r = await fetch(`/api/local-businesses/${businessId}/hours`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ rules }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error((d as { message?: string } | null)?.message ?? "Failed to save hours");
      setMsg("Business hours saved.");
      await loadHours();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save hours");
    }
  };

  const addOverride = async () => {
    setErr(null);
    setMsg(null);
    try {
      const isClosed = overrideForm.isClosed === "true";
      const r = await fetch(`/api/local-businesses/${businessId}/hours/overrides`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          date: overrideForm.date,
          isClosed,
          openTime: isClosed ? undefined : overrideForm.openTime,
          closeTime: isClosed ? undefined : overrideForm.closeTime,
          reason: overrideForm.reason.trim() || undefined,
        }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error((d as { message?: string } | null)?.message ?? "Failed to add override");
      setMsg("Date override saved.");
      setOverrideForm({ date: "", isClosed: "false", openTime: "09:00", closeTime: "17:00", reason: "" });
      await loadHours();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to add override");
    }
  };

  const removeOverride = async (id: string) => {
    setErr(null);
    const r = await fetch(`/api/local-businesses/${businessId}/hours/overrides/${id}`, { method: "DELETE" });
    if (!r.ok) {
      const d = await r.json().catch(() => null);
      setErr((d as { message?: string } | null)?.message ?? "Failed to remove override");
      return;
    }
    await loadHours();
  };

  const setStatus = async (inquiry: Inquiry, status: Inquiry["status"]) => {
    setErr(null);
    setMsg(null);
    try {
      const r = await fetch(`/api/local-business-inquiries/${inquiry.id}/status`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status, ownerNote: notes[inquiry.id]?.trim() || undefined }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error((d as { message?: string } | null)?.message ?? "Failed to update inquiry");
      setMsg(`Inquiry marked ${status}.`);
      await loadInquiries();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to update inquiry");
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-electric-blue">Business</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Business hours & inquiries</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
          Manage opening hours and work customer inquiries for this business. <Link className="text-electric-blue hover:underline" href="/dashboard/business/profile">Back to business profile</Link>
        </p>
      </div>
      {err ? <Alert variant="destructive">{err}</Alert> : null}
      {msg ? <Alert>{msg}</Alert> : null}
      {loading ? <div className="h-24 animate-pulse rounded-2xl border bg-card" /> : null}

      {!loading ? (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Weekly hours</CardTitle>
              <CardDescription>Shown on your public business page. Hours editing is owner-only.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {hoursErr ? <Alert variant="destructive">{hoursErr}</Alert> : null}
              {!hoursErr ? (
                <>
                  {rules.length === 0 ? <p className="text-sm text-muted-foreground">No hours set yet — add a rule for each open day.</p> : null}
                  {rules.map((r, i) => (
                    <div key={i} className="grid gap-3 rounded-xl border border-border p-4 sm:grid-cols-[180px_1fr_1fr_auto_auto] sm:items-end">
                      <div className="space-y-1">
                        <Label>Day</Label>
                        <select className={selectClass} value={String(r.dayOfWeek)} onChange={(e) => { const n = [...rules]; n[i] = { ...n[i], dayOfWeek: Number(e.target.value) }; setRules(n); }}>
                          {DAY_NAMES.map((name, day) => <option key={day} value={day}>{name}</option>)}
                        </select>
                      </div>
                      <div className="space-y-1"><Label>Opens (HH:MM)</Label><Input value={r.openTime} disabled={r.isClosed} onChange={(e) => { const n = [...rules]; n[i] = { ...n[i], openTime: e.target.value }; setRules(n); }} /></div>
                      <div className="space-y-1"><Label>Closes (HH:MM)</Label><Input value={r.closeTime} disabled={r.isClosed} onChange={(e) => { const n = [...rules]; n[i] = { ...n[i], closeTime: e.target.value }; setRules(n); }} /></div>
                      <label className="flex items-center gap-2 pb-2 text-sm text-navy">
                        <input type="checkbox" checked={r.isClosed} onChange={(e) => { const n = [...rules]; n[i] = { ...n[i], isClosed: e.target.checked }; setRules(n); }} /> Closed
                      </label>
                      <Button variant="outline" onClick={() => setRules(rules.filter((_, idx) => idx !== i))}>Remove</Button>
                    </div>
                  ))}
                  <div className="flex flex-wrap gap-2 border-t border-border pt-4">
                    <Button variant="outline" onClick={() => setRules([...rules, { dayOfWeek: 1, openTime: "09:00", closeTime: "17:00", isClosed: false }])}>Add day rule</Button>
                    <Button onClick={() => void saveHours()}>Save hours</Button>
                  </div>
                </>
              ) : null}
            </CardContent>
          </Card>

          {!hoursErr ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Date overrides</CardTitle>
                <CardDescription>Closed days or special hours for a single date. Adding a date again replaces its previous override.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {overrides.length === 0 ? <p className="text-sm text-muted-foreground">No overrides yet.</p> : null}
                {overrides.map((o) => (
                  <div key={o.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-4">
                    <div className="text-sm">
                      <p className="font-medium text-navy">{DAY_NAMES[new Date(`${o.date.slice(0, 10)}T00:00:00`).getDay()]} {o.date.slice(0, 10)}</p>
                      <p className="text-muted-foreground">{o.isClosed ? "Closed" : `Open ${o.openTime}–${o.closeTime}`}{o.reason ? ` · ${o.reason}` : ""}</p>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => void removeOverride(o.id)}>Remove</Button>
                  </div>
                ))}
                <div className="grid gap-3 border-t border-border pt-4 sm:grid-cols-2">
                  <div className="space-y-1"><Label>Date</Label><Input type="date" value={overrideForm.date} onChange={(e) => setOverrideForm({ ...overrideForm, date: e.target.value })} /></div>
                  <div className="space-y-1">
                    <Label>Type</Label>
                    <select className={selectClass} value={overrideForm.isClosed} onChange={(e) => setOverrideForm({ ...overrideForm, isClosed: e.target.value })}>
                      <option value="true">Closed that day</option>
                      <option value="false">Special hours</option>
                    </select>
                  </div>
                  {overrideForm.isClosed === "false" ? (
                    <>
                      <div className="space-y-1"><Label>Opens (HH:MM)</Label><Input value={overrideForm.openTime} onChange={(e) => setOverrideForm({ ...overrideForm, openTime: e.target.value })} /></div>
                      <div className="space-y-1"><Label>Closes (HH:MM)</Label><Input value={overrideForm.closeTime} onChange={(e) => setOverrideForm({ ...overrideForm, closeTime: e.target.value })} /></div>
                    </>
                  ) : null}
                  <div className="space-y-1 sm:col-span-2"><Label>Reason (optional)</Label><Input value={overrideForm.reason} onChange={(e) => setOverrideForm({ ...overrideForm, reason: e.target.value })} placeholder="Holiday…" /></div>
                </div>
                <Button onClick={() => void addOverride()} disabled={!overrideForm.date}>Add override</Button>
              </CardContent>
            </Card>
          ) : null}

          <div className="space-y-3">
            <h2 className="text-xl font-semibold text-navy">Customer inquiries</h2>
            {inquiries.length === 0 ? (
              <Card><CardContent className="py-10 text-center"><p className="font-semibold text-navy">No inquiries yet</p><p className="mt-2 text-sm text-muted-foreground">Inquiries sent from your public business page will appear here.</p></CardContent></Card>
            ) : null}
            {inquiries.map((inq) => (
              <Card key={inq.id}>
                <CardContent className="space-y-3 p-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-navy">{inq.subject}</p>
                    <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${tone(inq.status)}`}>{inq.status}</span>
                  </div>
                  <p className="text-sm leading-6 text-muted-foreground whitespace-pre-line">{inq.message}</p>
                  <p className="text-xs text-muted-foreground">From {inq.sender.name ?? "Customer"} · {new Date(inq.createdAt).toLocaleString()}{inq.contactPhone ? ` · ${inq.contactPhone}` : ""}</p>
                  {inq.ownerNote ? <p className="text-sm text-muted-foreground"><span className="font-medium text-navy">Team note:</span> {inq.ownerNote}</p> : null}
                  <div className="flex flex-wrap items-end gap-3 border-t border-border pt-3">
                    <div className="min-w-56 flex-1 space-y-1">
                      <Label>Team note (optional)</Label>
                      <Input value={notes[inq.id] ?? ""} onChange={(e) => setNotes({ ...notes, [inq.id]: e.target.value })} placeholder="Internal note saved with the status change" />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {TRANSITIONS[inq.status].map((t) => (
                        <Button key={t.to} size="sm" variant="outline" onClick={() => void setStatus(inq, t.to)}>{t.label}</Button>
                      ))}
                      {TRANSITIONS[inq.status].length === 0 ? <span className="text-xs text-muted-foreground">Spam is terminal.</span> : null}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
