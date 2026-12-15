"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { RequireAuth } from "@/components/auth/require-auth";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";

type Booking = { id: string; status: string; startAt: string; endAt: string; customerNotes: string | null; service: { title: string; slug: string }; freelancer: { name: string | null } };

export default function CustomerBookingsPage() {
  const router = useRouter();
  const [items, setItems] = useState<Booking[]>([]);
  const [reviewedBookingIds, setReviewedBookingIds] = useState<Set<string>>(new Set());
  const [paidBookingIds, setPaidBookingIds] = useState<Set<string>>(new Set());
  const [testPaidBookingIds, setTestPaidBookingIds] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState<string | null>(null);
  const [paymentParam, setPaymentParam] = useState<string | null>(null);
  const paidRef = useRef<Set<string>>(new Set());
  const testMode = process.env.NEXT_PUBLIC_PAYMENT_TEST_MODE === "true";
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const load = async () => { setLoading(true); setError(null); try { const r = await fetch("/api/booking/bookings/me", { cache: "no-store" }); const d = await r.json().catch(()=>null); if (!r.ok) throw new Error((d as {message?:string}|null)?.message ?? "Failed to load bookings"); setItems(((d as {items?:Booking[]}|null)?.items) ?? []); try { const rr = await fetch("/api/reviews/me", { cache: "no-store" }); const rd = await rr.json().catch(()=>null); const revs = ((rd as {items?: Array<{bookingId?: string | null}>}|null)?.items) ?? []; setReviewedBookingIds(new Set(revs.map((x) => x.bookingId).filter((x): x is string => typeof x === "string"))); } catch { /* review state is best-effort; bookings list still renders */ } try { const pr = await fetch("/api/payments/me", { cache: "no-store" }); const pd = await pr.json().catch(()=>null); const pays = (Array.isArray(pd) ? pd : ((pd as {items?: Array<{bookingId?: string | null; status?: string; isTestMode?: boolean}>}|null)?.items) ?? []) as Array<{bookingId?: string | null; status?: string; isTestMode?: boolean}>; const paidSet = new Set(pays.filter((x) => x.status === "SUCCEEDED").map((x) => x.bookingId).filter((x): x is string => typeof x === "string")); paidRef.current = paidSet; setPaidBookingIds(paidSet); setTestPaidBookingIds(new Set(pays.filter((x) => x.status === "SUCCEEDED" && x.isTestMode).map((x) => x.bookingId).filter((x): x is string => typeof x === "string"))); } catch { /* payment state is best-effort */ } } catch (e) { setError(e instanceof Error ? e.message : "Failed to load bookings"); } finally { setLoading(false); } };
  useEffect(() => { void load(); }, []);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const payment = params.get("payment");
    setPaymentParam(payment);
    if (payment !== "success") return;
    const targetId = params.get("bookingId");
    setNotice("Payment received — confirming with the signed webhook...");
    let polls = 0;
    const timer = setInterval(() => {
      polls += 1;
      if (polls > 10) { clearInterval(timer); setNotice("Still confirming — refresh in a moment."); return; }
      void load().then(() => {
        if (targetId && paidRef.current.has(targetId)) { clearInterval(timer); setNotice("Payment confirmed — this booking is PAID."); }
      });
    }, 3000);
    return () => clearInterval(timer);
  }, []);
  const cancel = async (id: string) => { setBusyId(id); const r = await fetch(`/api/booking/bookings/${id}/cancel`, { method: "PATCH" }); if (!r.ok) { const d = await r.json().catch(()=>null); setError((d as {message?:string}|null)?.message ?? "Cancel failed"); } await load(); setBusyId(null); };
  const payNow = async (id: string) => { const key = `pay-${id}`; setBusyId(key); setError(null); try { const r = await fetch(`/api/payments/bookings/${id}/initiate`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }); const d = await r.json().catch(()=>null) as { checkoutUrl?: string | null; message?: string } | null; if (!r.ok) throw new Error(d?.message ?? "Payment initiation failed"); if (!d?.checkoutUrl) throw new Error("Checkout could not be started for this booking"); window.location.href = d.checkoutUrl; } catch (e) { setError(e instanceof Error ? e.message : "Payment initiation failed"); setBusyId(null); } };
  const openConversation = async (id: string) => { setBusyId(`msg-${id}`); setError(null); try { const r = await fetch(`/api/conversations/booking/${id}`, { method: "POST" }); const d = await r.json().catch(()=>null) as {id?:string;message?:string}|null; if (!r.ok) throw new Error(d?.message ?? "Failed to open conversation"); if (!d?.id) throw new Error("Failed to open conversation"); router.push(`/dashboard/messages/${d.id}`); } catch (e) { setError(e instanceof Error ? e.message : "Failed to open conversation"); } setBusyId(null); };
  return (
    <RequireAuth roles={["CUSTOMER", "ADMIN"]}>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Customer</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">My bookings</h1>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">Track requests, upcoming sessions, and booking history.</p>
          </div>
          <div className="rounded-xl border border-border bg-card px-4 py-3 text-sm"><span className="text-muted-foreground">Total: </span><span className="font-semibold text-navy">{items.length}</span></div>
        </div>
        {testMode ? <Alert><span className="font-bold">STRIPE TEST MODE — NO REAL MONEY.</span> Payments on this website currently run in Stripe test mode with test cards only. No real card is charged and test settlements never enter real balances.</Alert> : null}
        {notice ? <Alert>{notice}</Alert> : null}
        {paymentParam === "cancelled" ? <Alert variant="destructive">Checkout was cancelled — no payment was taken and the booking is not PAID.</Alert> : null}
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {loading ? <div className="space-y-3">{Array.from({length:3}).map((_,i)=><Skeleton key={i} className="h-28 rounded-2xl border border-border" />)}</div> : null}
        {!loading && items.length === 0 ? <Card><CardContent className="py-14 text-center"><p className="font-semibold text-navy">No bookings yet</p><p className="mt-2 text-sm text-muted-foreground">When you book a service, it will appear here.</p></CardContent></Card> : null}
        {!loading ? <div className="space-y-3">{items.map((b) => (
          <Card key={b.id}><CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Link href={`/dashboard/customer/bookings/${b.id}`} className="font-semibold text-navy hover:text-primary hover:underline">{b.service.title}</Link>
                <StatusBadge status={b.status} />
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{b.freelancer.name ?? "Freelancer"}</p>
              <p className="mt-2 text-sm text-muted-foreground">{new Date(b.startAt).toLocaleString()} — {new Date(b.endAt).toLocaleString()}</p>
              {b.customerNotes ? <p className="mt-3 text-sm leading-6 text-muted-foreground">{b.customerNotes}</p> : null}
            </div>
            <div className="shrink-0 flex flex-col items-end gap-2">
              <Button variant="outline" size="sm" disabled={busyId===`msg-${b.id}`} onClick={() => void openConversation(b.id)}>{busyId===`msg-${b.id}`?"Opening...":"Message"}</Button>
              {(b.status === "REQUESTED" || b.status === "ACCEPTED") ? <Button variant="outline" size="sm" disabled={busyId===b.id} onClick={() => setConfirmCancelId(b.id)}>{busyId===b.id?"Cancelling...":"Cancel booking"}</Button> : null}
              {b.status === "COMPLETED" && reviewedBookingIds.has(b.id) ? <span className="inline-flex rounded-full border border-emerald-100 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">Reviewed</span> : null}
              {b.status === "COMPLETED" && paidBookingIds.has(b.id) ? <><StatusBadge status="PAID" />{testPaidBookingIds.has(b.id) ? <span className="inline-flex rounded-full border border-accent/60 bg-accent-soft px-2.5 py-1 text-xs font-bold text-foreground">TEST</span> : null}</> : null}
              {b.status === "COMPLETED" && !paidBookingIds.has(b.id) ? <Button size="sm" disabled={busyId===`pay-${b.id}`} onClick={() => void payNow(b.id)}>{busyId===`pay-${b.id}`?"Starting checkout...":"Pay Now"}</Button> : null}
              {b.status === "COMPLETED" && !reviewedBookingIds.has(b.id) ? <Button variant="outline" size="sm" asChild><Link href={`/dashboard/customer/reviews?bookingId=${b.id}`}>Review</Link></Button> : null}
            </div>
          </CardContent></Card>
        ))}</div> : null}
        <Dialog open={confirmCancelId !== null} onClose={() => setConfirmCancelId(null)} title="Cancel this booking?" description="You can book again later if you still need this service." confirmLabel="Cancel booking" confirmVariant="danger" onConfirm={() => { const id = confirmCancelId; setConfirmCancelId(null); if (id) void cancel(id); }} />
      </div>
    </RequireAuth>
  );
}
