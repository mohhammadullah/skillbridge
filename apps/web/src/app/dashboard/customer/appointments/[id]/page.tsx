"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { RequireAuth } from "@/components/auth/require-auth";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Appointment = {
  id: string; bookingNumber: string; status: string; startAt: string; endAt: string; timezoneSnapshot?: string;
  rescheduleRequestedStartAt?: string | null; rescheduleRequestedEndAt?: string | null; rescheduleRequestedByUserId?: string | null; rescheduleNote?: string | null;
  service: { id: string; title: string; durationMin?: number; mode?: string };
  providerUser?: { name: string | null } | null;
  customer?: { name: string | null } | null;
};
type Slot = { startAt: string; endAt: string; label: string };

export default function CustomerAppointmentDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [appt, setAppt] = useState<Appointment | null>(null);
  const [meId, setMeId] = useState<string | null>(null);
  const [paid, setPaid] = useState(false);
  const [paidTest, setPaidTest] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [showReschedule, setShowReschedule] = useState(false);
  const [date, setDate] = useState("");
  const [slots, setSlots] = useState<Slot[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [selectedStartAt, setSelectedStartAt] = useState("");
  const [note, setNote] = useState("");
  const testMode = process.env.NEXT_PUBLIC_PAYMENT_TEST_MODE === "true";

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [r, meRes] = await Promise.all([
        fetch(`/api/appointments/${encodeURIComponent(params.id)}`, { cache: "no-store" }),
        fetch("/api/auth/me", { cache: "no-store" }),
      ]);
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error((d as { message?: string } | null)?.message ?? "Failed to load appointment");
      setAppt(d as Appointment);
      const meData = await meRes.json().catch(() => null) as { user?: { id?: string } } | null;
      setMeId(meData?.user?.id ?? null);
      try {
        const pr = await fetch("/api/payments/me", { cache: "no-store" });
        const pd = await pr.json().catch(() => null);
        const pays = (Array.isArray(pd) ? pd : ((pd as { items?: Array<{ appointmentBookingId?: string | null; status?: string; isTestMode?: boolean }> } | null)?.items) ?? []) as Array<{ appointmentBookingId?: string | null; status?: string; isTestMode?: boolean }>;
        const mine = pays.filter((x) => x.appointmentBookingId === params.id && x.status === "SUCCEEDED");
        setPaid(mine.length > 0);
        setPaidTest(mine.some((x) => x.isTestMode));
      } catch { /* payment state is best-effort */ }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load appointment");
    } finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, [params.id]);

  const cancel = async () => {
    if (!appt) return;
    setBusyId("cancel"); setError(null); setNotice(null);
    try {
      const r = await fetch(`/api/appointments/${appt.id}/cancel`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error((d as { message?: string } | null)?.message ?? "Cancel failed");
      setNotice("Appointment cancelled.");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Cancel failed"); } finally { setBusyId(null); }
  };

  const payNow = async () => {
    if (!appt) return;
    setBusyId("pay"); setError(null);
    try {
      const r = await fetch(`/api/payments/appointments/${appt.id}/initiate`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      const d = await r.json().catch(() => null) as { checkoutUrl?: string | null; message?: string } | null;
      if (!r.ok) throw new Error(d?.message ?? "Payment initiation failed");
      if (!d?.checkoutUrl) throw new Error("Checkout could not be started for this appointment");
      window.location.href = d.checkoutUrl;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Payment initiation failed");
      setBusyId(null);
    }
  };

  const loadSlots = async () => {
    if (!appt || !date) return;
    setSlotsLoading(true); setError(null);
    try {
      const r = await fetch(`/api/appointment-services/${encodeURIComponent(appt.service.id)}/availability?date=${encodeURIComponent(date)}`, { cache: "no-store" });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error((d as { message?: string } | null)?.message ?? "Could not load slots.");
      setSlots(((d as { slots?: Slot[] } | null)?.slots) ?? []);
      setSelectedStartAt("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load slots.");
      setSlots([]);
    } finally { setSlotsLoading(false); }
  };

  const submitReschedule = async () => {
    if (!appt || !selectedStartAt) return;
    setBusyId("reschedule"); setError(null); setNotice(null);
    try {
      const r = await fetch(`/api/appointments/${appt.id}/reschedule`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ startAt: selectedStartAt, note: note.trim() || undefined }) });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error((d as { message?: string } | null)?.message ?? "Reschedule request failed");
      setShowReschedule(false);
      setNotice("Reschedule requested. The other party must accept the new time.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Reschedule request failed");
    } finally { setBusyId(null); }
  };

  const acceptReschedule = async () => {
    if (!appt) return;
    setBusyId("accept-reschedule"); setError(null); setNotice(null);
    try {
      const r = await fetch(`/api/appointments/${appt.id}/reschedule/accept`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error((d as { message?: string } | null)?.message ?? "Failed to accept reschedule");
      setNotice("Reschedule accepted. The appointment now uses the new time.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to accept reschedule");
    } finally { setBusyId(null); }
  };

  const canReschedule = Boolean(appt && (appt.status === "PENDING" || appt.status === "CONFIRMED"));
  const pendingOtherReschedule = Boolean(appt && appt.status === "RESCHEDULE_REQUESTED" && meId && appt.rescheduleRequestedByUserId && appt.rescheduleRequestedByUserId !== meId);

  return (
    <RequireAuth roles={["CUSTOMER", "ADMIN"]}>
      <div className="space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Customer</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Appointment detail</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">View appointment status, payment state, and scheduling actions.</p>
        </div>
        {testMode ? <Alert><span className="font-bold">STRIPE TEST MODE — NO REAL MONEY.</span> Payments on this website currently run in Stripe test mode with test cards only.</Alert> : null}
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {notice ? <Alert>{notice}</Alert> : null}
        {loading ? <Skeleton className="h-40 rounded-2xl border border-border" /> : null}
        {appt ? (
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <CardTitle className="text-xl">{appt.service.title}</CardTitle>
                  <CardDescription className="mt-2">{appt.bookingNumber} · with {appt.providerUser?.name ?? "Provider"}</CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={appt.status} />
                  {paid ? <><StatusBadge status="PAID" />{paidTest ? <span className="inline-flex rounded-full border border-accent/60 bg-accent-soft px-2.5 py-1 text-xs font-bold text-foreground">TEST</span> : null}</> : null}
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 text-sm text-muted-foreground sm:grid-cols-2">
                <p><span className="font-medium text-foreground">Start:</span> {new Date(appt.startAt).toLocaleString()}</p>
                <p><span className="font-medium text-foreground">End:</span> {new Date(appt.endAt).toLocaleString()}</p>
              </div>
              {appt.status === "RESCHEDULE_REQUESTED" && appt.rescheduleRequestedStartAt ? (
                <div className="rounded-xl border border-accent/40 bg-accent-soft px-4 py-3 text-sm text-foreground">
                  <p className="font-medium">Reschedule requested</p>
                  <p className="mt-1">Requested new time: {new Date(appt.rescheduleRequestedStartAt).toLocaleString()}{appt.rescheduleNote ? ` — ${appt.rescheduleNote}` : ""}</p>
                </div>
              ) : null}
              <div className="flex flex-wrap gap-2 border-t border-border pt-4">
                {appt.status === "CONFIRMED" && !paid && new Date(appt.startAt).getTime() > Date.now() ? <Button size="sm" disabled={busyId === "pay"} onClick={() => void payNow()}>{busyId === "pay" ? "Starting checkout..." : "Pay now"}</Button> : null}
                {pendingOtherReschedule ? <Button size="sm" disabled={busyId === "accept-reschedule"} onClick={() => void acceptReschedule()}>{busyId === "accept-reschedule" ? "Accepting..." : "Accept reschedule"}</Button> : null}
                {canReschedule ? <Button variant="outline" size="sm" onClick={() => setShowReschedule((v) => !v)}>Reschedule</Button> : null}
                {(appt.status === "PENDING" || appt.status === "CONFIRMED" || appt.status === "RESCHEDULE_REQUESTED") ? <Button variant="outline" size="sm" disabled={busyId === "cancel"} onClick={() => setConfirmCancel(true)}>{busyId === "cancel" ? "Cancelling..." : "Cancel appointment"}</Button> : null}
                <Button variant="outline" size="sm" disabled={busyId === "message"} onClick={() => void (async () => { setBusyId("message"); setError(null); try { const r = await fetch(`/api/conversations/appointment/${params.id}`, { method: "POST" }); const d = await r.json().catch(() => null) as { id?: string; message?: string } | null; if (!r.ok) throw new Error(d?.message ?? "Failed to open conversation"); if (!d?.id) throw new Error("Failed to open conversation"); router.push(`/dashboard/messages/${d.id}`); } catch (e) { setError(e instanceof Error ? e.message : "Failed to open conversation"); } finally { setBusyId(null); } })()}>{busyId === "message" ? "Opening..." : "Message provider"}</Button>
                <Button variant="outline" size="sm" asChild><Link href="/dashboard/customer/appointments">Back to appointments</Link></Button>
              </div>
              {showReschedule && canReschedule ? (
                <div className="space-y-3 border-t border-border pt-4">
                  <p className="text-sm font-medium text-navy">Request a new time</p>
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="space-y-2"><Label htmlFor="appt-resched-date">New date</Label><Input id="appt-resched-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
                    <Button variant="outline" onClick={() => void loadSlots()} disabled={!date || slotsLoading}>{slotsLoading ? "Loading..." : "Load slots"}</Button>
                  </div>
                  {slots.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {slots.map((s) => (
                        <Button key={s.startAt} size="sm" variant={selectedStartAt === s.startAt ? "primary" : "outline"} onClick={() => setSelectedStartAt(s.startAt)}>{s.label}</Button>
                      ))}
                    </div>
                  ) : null}
                  {date && !slotsLoading && slots.length === 0 ? <p className="text-sm text-muted-foreground">No slots available for this date.</p> : null}
                  <div className="space-y-2"><Label htmlFor="appt-resched-note">Note (optional)</Label><Input id="appt-resched-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reason for rescheduling" /></div>
                  <Button size="sm" disabled={!selectedStartAt || busyId === "reschedule"} onClick={() => void submitReschedule()}>{busyId === "reschedule" ? "Sending..." : "Send reschedule request"}</Button>
                </div>
              ) : null}
            </CardContent>
          </Card>
        ) : null}
        <Dialog open={confirmCancel} onClose={() => setConfirmCancel(false)} title="Cancel this appointment?" description="You can book again later if you still need this session." confirmLabel="Cancel appointment" confirmVariant="danger" onConfirm={() => { setConfirmCancel(false); void cancel(); }} />
      </div>
    </RequireAuth>
  );
}
