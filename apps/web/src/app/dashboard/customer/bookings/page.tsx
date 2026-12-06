"use client";
import { useEffect, useState } from "react";
import { RequireAuth } from "@/components/auth/require-auth";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type Booking = { id: string; status: string; startAt: string; endAt: string; customerNotes: string | null; service: { title: string; slug: string }; freelancer: { name: string | null } };

export default function CustomerBookingsPage() {
  const [items, setItems] = useState<Booking[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const load = async () => { setLoading(true); setError(null); try { const r = await fetch("/api/booking/bookings/me", { cache: "no-store" }); const d = await r.json(); if (!r.ok) throw new Error(d?.message ?? "Failed"); setItems(d.items ?? []); } catch (e) { setError(e instanceof Error ? e.message : "Failed to load bookings"); } finally { setLoading(false); } };
  useEffect(() => { void load(); }, []);
  const cancel = async (id: string) => { const r = await fetch(`/api/booking/bookings/${id}/cancel`, { method: "PATCH" }); if (!r.ok) { const d = await r.json().catch(()=>({})); setError(d?.message ?? "Cancel failed"); } await load(); };
  return (
    <RequireAuth roles={["CUSTOMER", "ADMIN"]}>
      <div className="space-y-6">
        <div><p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Customer</p><h1 className="text-navy mt-2 text-3xl font-bold tracking-tight">My bookings</h1><p className="text-muted-foreground mt-2 text-sm">Track requests, upcoming sessions, and history.</p></div>
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {loading ? <p className="text-muted-foreground text-sm">Loading...</p> : null}
        {!loading && items.length === 0 ? <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">No bookings yet.</CardContent></Card> : null}
        <div className="space-y-3">{items.map((b) => (
          <Card key={b.id}><CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div><p className="text-navy font-semibold">{b.service.title}</p><p className="text-muted-foreground text-sm">{new Date(b.startAt).toLocaleString()} · {b.status} · {b.freelancer.name ?? "Freelancer"}</p>{b.customerNotes ? <p className="text-muted-foreground mt-1 text-sm">{b.customerNotes}</p> : null}</div>
            <div>{(b.status === "REQUESTED" || b.status === "ACCEPTED") ? <Button variant="outline" size="sm" onClick={() => void cancel(b.id)}>Cancel</Button> : null}</div>
          </CardContent></Card>
        ))}</div>
      </div>
    </RequireAuth>
  );
}
