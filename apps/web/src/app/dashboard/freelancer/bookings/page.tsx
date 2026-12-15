"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { RequireAuth } from "@/components/auth/require-auth";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";

type Booking = { id: string; status: string; startAt: string; endAt: string; customerNotes: string | null; service: { title: string }; customer: { name: string | null } };


export default function FreelancerBookingsPage() {
  const router = useRouter();
  const [items, setItems] = useState<Booking[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy,setBusy]=useState<string|null>(null);
  const load = async () => { setLoading(true); setError(null); try { const r = await fetch("/api/booking/bookings/me", { cache: "no-store" }); const d = await r.json().catch(()=>null); if (!r.ok) throw new Error((d as {message?:string}|null)?.message ?? "Failed to load bookings"); setItems(((d as {items?:Booking[]}|null)?.items) ?? []); } catch (e) { setError(e instanceof Error ? e.message : "Failed to load bookings"); } finally { setLoading(false); } };
  useEffect(() => { void load(); }, []);
  const act = async (id: string, action: "accept"|"reject"|"cancel"|"complete") => { setBusy(id+action); const r = await fetch(`/api/booking/bookings/${id}/${action}`, { method: "PATCH" }); if (!r.ok) { const d = await r.json().catch(()=>null); setError((d as {message?:string}|null)?.message ?? "Action failed"); } await load(); setBusy(null); };
  const openConversation = async (id: string) => { setBusy(`msg-${id}`); setError(null); try { const r = await fetch(`/api/conversations/booking/${id}`, { method: "POST" }); const d = await r.json().catch(()=>null) as {id?:string;message?:string}|null; if (!r.ok) throw new Error(d?.message ?? "Failed to open conversation"); if (!d?.id) throw new Error("Failed to open conversation"); router.push(`/dashboard/messages/${d.id}`); } catch (e) { setError(e instanceof Error ? e.message : "Failed to open conversation"); } setBusy(null); };
  return (
    <RequireAuth roles={["FREELANCER", "ADMIN"]}>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Freelancer</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Booking requests</h1><p className="mt-2 text-sm leading-6 text-muted-foreground">Review requests, manage upcoming bookings, and track history.</p></div><div className="rounded-xl border border-border bg-card px-4 py-3 text-sm"><span className="text-muted-foreground">Total: </span><span className="font-semibold text-navy">{items.length}</span></div></div>
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {loading ? <div className="space-y-3">{Array.from({length:3}).map((_,i)=><Skeleton key={i} className="h-28 rounded-2xl border border-border" />)}</div> : null}
        {!loading && items.length === 0 ? <Card><CardContent className="py-14 text-center"><p className="font-semibold text-navy">No bookings yet</p><p className="mt-2 text-sm text-muted-foreground">Booking requests from customers will appear here.</p></CardContent></Card> : null}
        {!loading ? <div className="space-y-3">{items.map((b) => (
          <Card key={b.id}><CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-navy">{b.service.title}</p><StatusBadge status={b.status} /></div><p className="mt-1 text-sm text-muted-foreground">{b.customer.name ?? "Customer"} · {new Date(b.startAt).toLocaleString()}</p>{b.customerNotes ? <p className="mt-2 text-sm leading-6 text-muted-foreground">{b.customerNotes}</p> : null}</div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <Button size="sm" variant="outline" disabled={busy===`msg-${b.id}`} onClick={() => void openConversation(b.id)}>{busy===`msg-${b.id}`?"Opening...":"Message"}</Button>
              {b.status === "REQUESTED" ? <><Button size="sm" disabled={busy===b.id+"accept"} onClick={() => void act(b.id, "accept")}>Accept</Button><Button size="sm" variant="outline" disabled={busy===b.id+"reject"} onClick={() => void act(b.id, "reject")}>Reject</Button></> : null}
              {b.status === "ACCEPTED" ? <><Button size="sm" disabled={busy===b.id+"complete"} onClick={() => void act(b.id, "complete")}>Complete</Button><Button size="sm" variant="outline" disabled={busy===b.id+"cancel"} onClick={() => void act(b.id, "cancel")}>Cancel</Button><Button size="sm" variant="outline" asChild><Link href={`/dashboard/freelancer/contracts/new?bookingId=${b.id}`}>Create contract</Link></Button></> : null}
            </div>
          </CardContent></Card>
        ))}</div> : null}
      </div>
    </RequireAuth>
  );
}
