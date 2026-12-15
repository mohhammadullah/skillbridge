"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { RequireAuth } from "@/components/auth/require-auth";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";

type Booking = {
  id: string; status: string; startAt: string; endAt: string; customerNotes: string | null;
  service: { title: string; slug: string };
  customer?: { name: string | null } | null;
  freelancer?: { name: string | null } | null;
};

export default function CustomerBookingDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [booking, setBooking] = useState<Booking | null>(null);
  const [paid, setPaid] = useState(false);
  const [paidTest, setPaidTest] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const testMode = process.env.NEXT_PUBLIC_PAYMENT_TEST_MODE === "true";

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await fetch(`/api/booking/bookings/${encodeURIComponent(params.id)}`, { cache: "no-store" });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error((d as { message?: string } | null)?.message ?? "Failed to load booking");
      setBooking(d as Booking);
      try {
        const pr = await fetch("/api/payments/me", { cache: "no-store" });
        const pd = await pr.json().catch(() => null);
        const pays = (Array.isArray(pd) ? pd : ((pd as { items?: Array<{ bookingId?: string | null; status?: string; isTestMode?: boolean }> } | null)?.items) ?? []) as Array<{ bookingId?: string | null; status?: string; isTestMode?: boolean }>;
        const mine = pays.filter((x) => x.bookingId === params.id && x.status === "SUCCEEDED");
        setPaid(mine.length > 0);
        setPaidTest(mine.some((x) => x.isTestMode));
      } catch { /* payment state is best-effort */ }
      try {
        const rr = await fetch("/api/reviews/me", { cache: "no-store" });
        const rd = await rr.json().catch(() => null);
        const revs = ((rd as { items?: Array<{ bookingId?: string | null }> } | null)?.items) ?? [];
        setReviewed(revs.some((x) => x.bookingId === params.id));
      } catch { /* review state is best-effort */ }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load booking");
    } finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, [params.id]);

  const cancel = async () => {
    if (!booking) return;
    setBusyId("cancel");
    const r = await fetch(`/api/booking/bookings/${booking.id}/cancel`, { method: "PATCH" });
    if (!r.ok) { const d = await r.json().catch(() => null); setError((d as { message?: string } | null)?.message ?? "Cancel failed"); }
    await load();
    setBusyId(null);
  };

  const payNow = async () => {
    if (!booking) return;
    setBusyId("pay"); setError(null);
    try {
      const r = await fetch(`/api/payments/bookings/${booking.id}/initiate`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      const d = await r.json().catch(() => null) as { checkoutUrl?: string | null; message?: string } | null;
      if (!r.ok) throw new Error(d?.message ?? "Payment initiation failed");
      if (!d?.checkoutUrl) throw new Error("Checkout could not be started for this booking");
      window.location.href = d.checkoutUrl;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Payment initiation failed");
      setBusyId(null);
    }
  };

  const message = async () => {
    if (!booking) return;
    setBusyId("message"); setError(null);
    try {
      const r = await fetch(`/api/conversations/booking/${booking.id}`, { method: "POST" });
      const d = await r.json().catch(() => null) as { id?: string; message?: string } | null;
      if (!r.ok) throw new Error(d?.message ?? "Failed to open conversation");
      if (!d?.id) throw new Error("Failed to open conversation");
      router.push(`/dashboard/messages/${d.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to open conversation");
      setBusyId(null);
    }
  };

  return (
    <RequireAuth roles={["CUSTOMER", "ADMIN"]}>
      <div className="space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Customer</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Booking detail</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">View booking status, payment state, and available actions.</p>
        </div>
        {testMode ? <Alert><span className="font-bold">STRIPE TEST MODE — NO REAL MONEY.</span> Payments on this website currently run in Stripe test mode with test cards only.</Alert> : null}
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {loading ? <Skeleton className="h-40 rounded-2xl border border-border" /> : null}
        {booking ? (
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <CardTitle className="text-xl">{booking.service.title}</CardTitle>
                  <CardDescription className="mt-2">with {booking.freelancer?.name ?? "Freelancer"}</CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={booking.status} />
                  {paid ? <><StatusBadge status="PAID" />{paidTest ? <span className="inline-flex rounded-full border border-accent/60 bg-accent-soft px-2.5 py-1 text-xs font-bold text-foreground">TEST</span> : null}</> : null}
                  {booking.status === "COMPLETED" && reviewed ? <span className="inline-flex rounded-full border border-emerald-100 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">Reviewed</span> : null}
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 text-sm text-muted-foreground sm:grid-cols-2">
                <p><span className="font-medium text-foreground">Start:</span> {new Date(booking.startAt).toLocaleString()}</p>
                <p><span className="font-medium text-foreground">End:</span> {new Date(booking.endAt).toLocaleString()}</p>
                <p><span className="font-medium text-foreground">Service:</span> <Link className="text-primary hover:underline" href={`/services/${booking.service.slug}`}>{booking.service.title}</Link></p>
              </div>
              {booking.customerNotes ? <p className="text-sm leading-6 text-muted-foreground">{booking.customerNotes}</p> : null}
              <div className="flex flex-wrap gap-2 border-t border-border pt-4">
                <Button variant="outline" size="sm" disabled={busyId === "message"} onClick={() => void message()}>{busyId === "message" ? "Opening..." : "Message"}</Button>
                {(booking.status === "REQUESTED" || booking.status === "ACCEPTED") ? <Button variant="outline" size="sm" disabled={busyId === "cancel"} onClick={() => setConfirmCancel(true)}>{busyId === "cancel" ? "Cancelling..." : "Cancel booking"}</Button> : null}
                {booking.status === "COMPLETED" && !paid ? <Button size="sm" disabled={busyId === "pay"} onClick={() => void payNow()}>{busyId === "pay" ? "Starting checkout..." : "Pay Now"}</Button> : null}
                {booking.status === "COMPLETED" && !reviewed ? <Button variant="outline" size="sm" asChild><Link href={`/dashboard/customer/reviews?bookingId=${booking.id}`}>Review</Link></Button> : null}
                <Button variant="outline" size="sm" asChild><Link href="/dashboard/customer/bookings">Back to bookings</Link></Button>
              </div>
            </CardContent>
          </Card>
        ) : null}
        <Dialog open={confirmCancel} onClose={() => setConfirmCancel(false)} title="Cancel this booking?" description="You can book again later if you still need this service." confirmLabel="Cancel booking" confirmVariant="danger" onConfirm={() => { setConfirmCancel(false); void cancel(); }} />
      </div>
    </RequireAuth>
  );
}
