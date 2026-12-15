"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type Notification = {
  id: string;
  type: string;
  title: string;
  body: string;
  resourceType: string;
  resourceId: string;
  readAt: string | null;
  createdAt: string;
};

const PREF_TYPES: string[] = [
  "NEW_MESSAGE",
  "BOOKING_ACCEPTED", "BOOKING_REJECTED", "BOOKING_CANCELLED", "BOOKING_COMPLETED",
  "CONTRACT_SENT", "CONTRACT_ACCEPTED", "CONTRACT_REJECTED", "CONTRACT_CANCELLED", "CONTRACT_ACTIVATED",
  "ORDER_STARTED", "WORK_SUBMITTED", "REVISION_REQUESTED", "ORDER_COMPLETED", "ORDER_CANCELLED",
  "REVIEW_PUBLISHED",
  "REPORT_RESOLVED", "REPORT_DISMISSED", "DISPUTE_OPENED", "DISPUTE_STATUS_CHANGED",
  "VERIFICATION_SUBMITTED", "VERIFICATION_UNDER_REVIEW", "VERIFICATION_NEEDS_INFORMATION", "VERIFICATION_APPROVED", "VERIFICATION_REJECTED",
  "PRODUCT_ORDER_PLACED", "PRODUCT_ORDER_STATUS_CHANGED",
  "APPOINTMENT_BOOKED", "APPOINTMENT_CONFIRMED", "APPOINTMENT_REJECTED", "APPOINTMENT_CANCELLED", "APPOINTMENT_RESCHEDULE_REQUESTED", "APPOINTMENT_RESCHEDULE_ACCEPTED", "APPOINTMENT_COMPLETED", "APPOINTMENT_NO_SHOW",
  "LOCAL_BUSINESS_INQUIRY_CREATED", "LOCAL_BUSINESS_APPROVED", "LOCAL_BUSINESS_REJECTED", "LOCAL_BUSINESS_SUSPENDED",
];
function prefLabel(t: string): string {
  return t.toLowerCase().replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function resourceHref(n: Notification, role?: string): string | null {
  const prefix = role === "FREELANCER" ? "/dashboard/freelancer" : "/dashboard/customer";
  if (n.resourceType === "ORDER") return `${prefix}/orders/${n.resourceId}`;
  if (n.resourceType === "BOOKING") return `${prefix}/bookings`;
  if (n.resourceType === "CONVERSATION") return `/dashboard/messages/${n.resourceId}`;
  return null;
}

export default function NotificationsPage() {
  const { user } = useAuth();
  const [items, setItems] = useState<Notification[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [emailEnabled, setEmailEnabled] = useState(true);
  const [disabledTypes, setDisabledTypes] = useState<string[]>([]);
  const [prefsSaving, setPrefsSaving] = useState(false);
  const [prefsMsg, setPrefsMsg] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error((data as { message?: string } | null)?.message ?? "Failed to load notifications");
      const items = (data as { items?: Notification[] } | null)?.items;
      setItems(Array.isArray(items) ? items : []);
      try {
        const pr = await fetch("/api/notifications/preferences", { cache: "no-store" });
        const pd = (await pr.json().catch(() => null)) as { emailEnabled?: boolean; disabledEmailTypes?: string[] } | null;
        if (pr.ok && pd) {
          setEmailEnabled(pd.emailEnabled ?? true);
          setDisabledTypes(Array.isArray(pd.disabledEmailTypes) ? pd.disabledEmailTypes : []);
        }
      } catch { /* preferences are best-effort */ }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load notifications");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const markRead = async (id: string) => {
    await fetch(`/api/notifications/${id}/read`, { method: "PATCH" }).catch(() => null);
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, readAt: n.readAt ?? new Date().toISOString() } : n)));
  };
  const markAll = async () => {
    await fetch("/api/notifications/read-all", { method: "PATCH" }).catch(() => null);
    setItems((prev) => prev.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })));
  };
  const remove = async (id: string) => {
    await fetch(`/api/notifications/${id}`, { method: "DELETE" }).catch(() => null);
    setItems((prev) => prev.filter((n) => n.id !== id));
  };

  const savePrefs = async () => {
    setPrefsSaving(true);
    setPrefsMsg(null);
    setError(null);
    try {
      const r = await fetch("/api/notifications/preferences", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ emailEnabled, disabledEmailTypes: disabledTypes }) });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error((d as { message?: string } | null)?.message ?? "Failed to save email preferences");
      const saved = d as { emailEnabled?: boolean; disabledEmailTypes?: string[] };
      setEmailEnabled(saved.emailEnabled ?? emailEnabled);
      setDisabledTypes(Array.isArray(saved.disabledEmailTypes) ? saved.disabledEmailTypes : disabledTypes);
      setPrefsMsg("Email preferences saved. In-app notifications are unaffected.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save email preferences");
    } finally {
      setPrefsSaving(false);
    }
  };

  const toggleType = (t: string, enabled: boolean) => {
    setDisabledTypes((prev) => (enabled ? prev.filter((x) => x !== t) : prev.includes(t) ? prev : [...prev, t]));
  };

  const unread = items.filter((n) => !n.readAt).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Updates</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Notifications</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Booking, order, message, and account updates. Mark items read when you’re done.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-xl border border-border bg-card px-4 py-2 text-sm"><span className="text-muted-foreground">Unread: </span><span className="font-semibold text-navy">{unread}</span></div>
          <Button variant="outline" onClick={() => void markAll()} disabled={unread === 0}>Mark all read</Button>
        </div>
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {prefsMsg ? <Alert variant="success">{prefsMsg}</Alert> : null}
      <Card>
        <CardContent className="space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-semibold text-navy">Email notifications</p>
              <p className="mt-1 text-sm text-muted-foreground">Email copies of selected updates. In-app notifications always appear here regardless of these settings.</p>
            </div>
            <label className="flex items-center gap-2 text-sm font-medium text-navy">
              <input type="checkbox" checked={emailEnabled} onChange={(e) => setEmailEnabled(e.target.checked)} className="h-4 w-4" />
              Email me
            </label>
          </div>
          <fieldset disabled={!emailEnabled} className="grid gap-x-4 gap-y-2 sm:grid-cols-2 lg:grid-cols-3 disabled:opacity-50">
            <legend className="sr-only">Email notification types</legend>
            {PREF_TYPES.map((t) => (
              <label key={t} className="flex items-center gap-2 text-sm text-foreground">
                <input type="checkbox" checked={!disabledTypes.includes(t)} onChange={(e) => toggleType(t, e.target.checked)} className="h-4 w-4 shrink-0" />
                {prefLabel(t)}
              </label>
            ))}
          </fieldset>
          <Button size="sm" onClick={() => void savePrefs()} disabled={prefsSaving}>{prefsSaving ? "Saving..." : "Save email preferences"}</Button>
        </CardContent>
      </Card>
      {loading ? <div className="space-y-3">{Array.from({length:4}).map((_,i)=><Skeleton key={i} className="h-24 rounded-2xl border border-border" />)}</div> : null}
      {!loading && items.length === 0 ? <Card><CardContent className="py-14 text-center"><p className="font-semibold text-navy">No notifications yet</p><p className="mt-2 text-sm text-muted-foreground">You’ll see updates here when there’s activity on your account.</p></CardContent></Card> : null}
      {!loading && items.length > 0 ? <div className="space-y-3">
        {items.map((n) => {
          const href = resourceHref(n, user?.role);
          return (
            <Card key={n.id} className={n.readAt ? "opacity-90" : "border-primary/25 bg-accent-soft/10"}>
              <CardContent className="p-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-navy">{n.title}</p>
                      {!n.readAt ? <span className="inline-flex rounded-full bg-electric-blue px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">New</span> : null}
                    </div>
                    <p className="mt-2 text-sm leading-6 text-muted-foreground">{n.body}</p>
                    <p className="mt-3 text-xs text-muted-foreground">{new Date(n.createdAt).toLocaleString()} · {n.type.replaceAll("_", " ")}</p>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    {href ? <Button size="sm" variant="outline" asChild><Link href={href}>Open</Link></Button> : null}
                    {!n.readAt ? <Button size="sm" variant="outline" onClick={() => void markRead(n.id)}>Mark read</Button> : null}
                    <Button size="sm" variant="ghost" onClick={() => void remove(n.id)}>Delete</Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div> : null}
    </div>
  );
}
