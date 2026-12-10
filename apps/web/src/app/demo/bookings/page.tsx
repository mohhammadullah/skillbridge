"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import type { AuthUser } from "@/lib/auth/types";

type Booking = {
  id: string;
  status: string;
  startAt: string;
  endAt: string;
  customerNotes: string | null;
  service: { title: string; slug: string };
  customer?: { name: string | null; email?: string } | null;
  freelancer?: { name: string | null } | null;
};

function parseList(payload: unknown): Booking[] {
  if (Array.isArray(payload)) return payload as Booking[];
  const items = (payload as { items?: Booking[] } | null)?.items;
  return Array.isArray(items) ? items : [];
}

function DemoBookingsInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const paymentStatus = searchParams.get("payment");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [items, setItems] = useState<Booking[]>([]);
  const [paidBookingIds, setPaidBookingIds] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const pollsRef = useRef(0);

  const load = useCallback(async () => {
    setError(null);
    try {
      const meRes = await fetch("/api/demo/auth/me", { cache: "no-store" });
      if (meRes.status === 401) { router.push("/demo/login?next=/demo/bookings"); return; }
      const me = await meRes.json().catch(() => null) as AuthUser | null;
      if (!meRes.ok || !me) throw new Error("Could not load demo session");
      setUser(me);

      const [bRes, pRes] = await Promise.all([
        fetch("/api/demo/bookings/me", { cache: "no-store" }),
        fetch("/api/demo/payments/me", { cache: "no-store" }),
      ]);
      const bData = await bRes.json().catch(() => null);
      if (!bRes.ok) throw new Error((bData as { message?: string } | null)?.message ?? "Could not load demo bookings");
      setItems(parseList(bData));

      const pData = await pRes.json().catch(() => null);
      const pays = (Array.isArray(pData) ? pData : ((pData as { items?: Array<{ bookingId?: string | null; status?: string }> } | null)?.items) ?? []) as Array<{ bookingId?: string | null; status?: string }>;
      setPaidBookingIds(new Set(pays.filter((x) => x.status === "SUCCEEDED").map((x) => x.bookingId).filter((x): x is string => typeof x === "string")));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load demo bookings");
    } finally { setLoading(false); }
  }, [router]);

  useEffect(() => { void load(); }, [load]);

  // After Stripe returns (?payment=success), the signed webhook may lag the
  // browser redirect by a few seconds. Poll briefly until PAID appears.
  useEffect(() => {
    if (paymentStatus !== "success") return;
    setNotice("Payment received — confirming with the signed webhook...");
    pollsRef.current = 0;
    const timer = setInterval(() => {
      pollsRef.current += 1;
      if (pollsRef.current > 10) {
        clearInterval(timer);
        setNotice("Still confirming — refresh in a moment, or check back shortly.");
        return;
      }
      void load().then(() => {
        // Stop polling once the returned booking shows PAID.
        const bookingId = searchParams.get("bookingId");
        if (bookingId && paidBookingIdsRef.current.has(bookingId)) {
          clearInterval(timer);
          setNotice("Payment confirmed — this booking is PAID.");
        }
      });
    }, 3000);
    return () => clearInterval(timer);
  }, [paymentStatus]);

  const paidBookingIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => { paidBookingIdsRef.current = paidBookingIds; }, [paidBookingIds]);

  const act = async (id: string, action: string) => {
    setBusyId(`${action}-${id}`); setError(null);
    try {
      const r = await fetch(`/api/demo/bookings/${id}/${action}`, { method: "PATCH" });
      const d = await r.json().catch(() => null) as { message?: string } | null;
      if (!r.ok) throw new Error(d?.message ?? `${action} failed`);
    } catch (e) { setError(e instanceof Error ? e.message : `${action} failed`); }
    await load();
    setBusyId(null);
  };

  const payNow = async (id: string) => {
    setBusyId(`pay-${id}`); setError(null);
    try {
      const r = await fetch(`/api/demo/payments/bookings/${id}/initiate`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      const d = await r.json().catch(() => null) as { checkoutUrl?: string | null; message?: string } | null;
      if (!r.ok) throw new Error(d?.message ?? "Payment initiation failed");
      if (!d?.checkoutUrl) throw new Error("Checkout could not be started for this booking");
      window.location.href = d.checkoutUrl;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Payment initiation failed");
      setBusyId(null);
    }
  };

  const isFreelancer = user?.role === "FREELANCER";

  return (
    <div className="container-page space-y-6 py-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-electric-blue">Stripe test mode demo</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">Demo bookings</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          STRIPE TEST MODE — NO REAL MONEY. These bookings live in the isolated test database.
          {isFreelancer ? " Accept and complete a booking, then sign in as the demo customer to pay it." : " Completed bookings can be paid with a Stripe test card."}
        </p>
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {notice ? <Alert>{notice}</Alert> : null}
      {paymentStatus === "cancelled" ? <Alert variant="destructive">Checkout was cancelled — no payment was taken and the booking is not PAID.</Alert> : null}
      {loading ? <p className="text-sm text-muted-foreground">Loading demo bookings...</p> : null}
      {!loading && items.length === 0 ? <p className="text-sm text-muted-foreground">No demo bookings yet for this account.</p> : null}
      <div className="space-y-4">
        {items.map((b) => (
          <Card key={b.id}>
            <CardContent className="flex flex-wrap items-start justify-between gap-4 p-5">
              <div className="min-w-0">
                <p className="font-semibold text-navy">{b.service.title}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {isFreelancer ? (b.customer?.name ?? "Customer") : (b.freelancer?.name ?? "Freelancer")} · {new Date(b.startAt).toLocaleString()} — {new Date(b.endAt).toLocaleString()}
                </p>
                <div className="mt-2"><StatusBadge status={b.status} /></div>
                {b.customerNotes ? <p className="mt-2 text-sm text-muted-foreground">{b.customerNotes}</p> : null}
              </div>
              <div className="flex flex-wrap gap-2">
                {!isFreelancer && b.status === "COMPLETED" && paidBookingIds.has(b.id) ? <StatusBadge status="PAID" /> : null}
                {!isFreelancer && b.status === "COMPLETED" && !paidBookingIds.has(b.id) ? (
                  <Button size="sm" disabled={busyId === `pay-${b.id}`} onClick={() => void payNow(b.id)}>
                    {busyId === `pay-${b.id}` ? "Starting checkout..." : "Pay Now"}
                  </Button>
                ) : null}
                {isFreelancer && b.status === "REQUESTED" ? (
                  <>
                    <Button size="sm" disabled={busyId === `accept-${b.id}`} onClick={() => void act(b.id, "accept")}>Accept</Button>
                    <Button size="sm" variant="outline" disabled={busyId === `reject-${b.id}`} onClick={() => void act(b.id, "reject")}>Reject</Button>
                  </>
                ) : null}
                {isFreelancer && b.status === "ACCEPTED" ? (
                  <Button size="sm" disabled={busyId === `complete-${b.id}`} onClick={() => void act(b.id, "complete")}>Complete</Button>
                ) : null}
                {isFreelancer && (b.status === "REQUESTED" || b.status === "ACCEPTED") ? (
                  <Button size="sm" variant="outline" disabled={busyId === `cancel-${b.id}`} onClick={() => void act(b.id, "cancel")}>Cancel</Button>
                ) : null}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

export default function DemoBookingsPage() {
  return <Suspense><DemoBookingsInner /></Suspense>;
}
