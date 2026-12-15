"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";

type Participant = { userId: string; user: { id: string; name: string | null; role: string } };
type Message = { id: string; content: string | null; createdAt: string; sender: { id: string; name: string | null } };
type SourceKind = "ORDER" | "BOOKING" | "APPOINTMENT";
type Conversation = {
  id: string;
  type: SourceKind;
  sourceKind?: SourceKind;
  orderId: string | null;
  bookingId: string | null;
  appointmentBookingId?: string | null;
  lastMessageAt: string | null;
  participants: Participant[];
  order?: { id: string; orderNumber: string; status: string } | null;
  booking?: { id: string; status: string } | null;
  appointmentBooking?: { id: string; bookingNumber: string; status: string; service?: { title: string } | null } | null;
  lastMessage: Message | null;
  unreadCount: number;
};

const SOURCE_LABELS: Record<SourceKind, string> = { ORDER: "Order", BOOKING: "Booking", APPOINTMENT: "Appointment" };
const FILTERS: Array<{ key: SourceKind | "ALL"; label: string }> = [
  { key: "ALL", label: "All" },
  { key: "ORDER", label: "Orders" },
  { key: "BOOKING", label: "Bookings" },
  { key: "APPOINTMENT", label: "Appointments" },
];

export default function MessagesPage() {
  const [items, setItems] = useState<Conversation[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<SourceKind | "ALL">("ALL");

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/conversations", { cache: "no-store" });
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error((data as { message?: string } | null)?.message ?? "Failed to load conversations");
        setItems(Array.isArray(data) ? (data as Conversation[]) : []);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load conversations");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Inbox</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Messages</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Order, booking, and appointment conversations. Open a conversation to reply or review context.</p>
        </div>
        <div className="rounded-xl border border-border bg-card px-4 py-3 text-sm">
          <p className="text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">Unread</p>
          <p className="mt-1 text-lg font-semibold text-navy">{items.reduce((n, c) => n + (c.unreadCount || 0), 0)}</p>
        </div>
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {!loading && items.length > 0 ? (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter conversations by source">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              aria-pressed={filter === f.key}
              className={`rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 ${filter === f.key ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-navy hover:bg-muted"}`}
            >
              {f.label}
            </button>
          ))}
        </div>
      ) : null}
      {loading ? <div className="space-y-3">{Array.from({length:4}).map((_,i)=><Skeleton key={i} className="h-24 rounded-2xl border border-border" />)}</div> : null}
      {!loading && items.length === 0 ? <Card><CardContent className="py-14 text-center"><p className="font-semibold text-navy">No conversations yet</p><p className="mt-2 text-sm text-muted-foreground">When you message about an order, booking, or appointment, conversations will appear here.</p><div className="mt-5"><Button asChild variant="outline"><Link href="/dashboard">Back to dashboard</Link></Button></div></CardContent></Card> : null}
      {!loading && items.length > 0 && items.filter((c) => filter === "ALL" || (c.sourceKind ?? c.type) === filter).length === 0 ? <Card><CardContent className="py-10 text-center"><p className="font-semibold text-navy">No {SOURCE_LABELS[filter as SourceKind].toLowerCase()} conversations</p><p className="mt-1 text-sm text-muted-foreground">Try another filter.</p></CardContent></Card> : null}
      {!loading && items.length > 0 ? <div className="space-y-3">
        {items.filter((c) => filter === "ALL" || (c.sourceKind ?? c.type) === filter).map((c) => {
          const other = c.participants.map((p) => p.user.name ?? p.user.role).join(", ");
          const kind = (c.sourceKind ?? c.type) as SourceKind;
          const title = c.order ? `Order ${c.order.orderNumber}` : c.appointmentBooking ? `Appointment ${c.appointmentBooking.bookingNumber}` : c.booking ? `Booking ${c.booking.id.slice(0, 8)}` : "Conversation";
          const sourceStatus = c.order?.status ?? c.booking?.status ?? c.appointmentBooking?.status;
          const lastText = c.lastMessage ? `${c.lastMessage.sender.name ?? "User"}: ${c.lastMessage.content?.trim() ? c.lastMessage.content : "Attachment"}` : "No messages yet.";
          return (
            <Link key={c.id} href={`/dashboard/messages/${c.id}`} className="block group">
              <Card className={`transition-[box-shadow,border-color,transform] group-hover:shadow-md ${c.unreadCount > 0 ? "border-primary/25 bg-accent-soft/20" : ""}`}>
                <CardContent className="p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-navy group-hover:text-primary">{title}</p>
                        <span className="rounded-full bg-accent-soft px-2.5 py-1 text-[11px] font-medium text-primary">{SOURCE_LABELS[kind]}</span>
                        {sourceStatus ? <StatusBadge status={sourceStatus} /> : null}
                        {c.unreadCount > 0 ? <span className="rounded-full bg-primary px-2.5 py-1 text-[11px] font-semibold text-white">{c.unreadCount} new</span> : null}
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">{other || "Participants unavailable"}{c.appointmentBooking?.service?.title ? ` · ${c.appointmentBooking.service.title}` : ""}</p>
                      <p className="mt-3 truncate text-sm text-muted-foreground">{lastText}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      {c.lastMessageAt ? <p className="text-xs text-muted-foreground">{new Date(c.lastMessageAt).toLocaleString()}</p> : <p className="text-xs text-muted-foreground">No activity</p>}
                      <p className="mt-3 text-xs font-medium text-primary opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">Open</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div> : null}
    </div>
  );
}
