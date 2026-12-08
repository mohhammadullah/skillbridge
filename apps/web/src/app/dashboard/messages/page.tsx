"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type Participant = { userId: string; user: { id: string; name: string | null; role: string } };
type Message = { id: string; content: string; createdAt: string; sender: { id: string; name: string | null } };
type Conversation = {
  id: string;
  type: "ORDER" | "BOOKING";
  orderId: string | null;
  bookingId: string | null;
  lastMessageAt: string | null;
  participants: Participant[];
  order?: { id: string; orderNumber: string; status: string } | null;
  booking?: { id: string; status: string } | null;
  lastMessage: Message | null;
  unreadCount: number;
};

export default function MessagesPage() {
  const [items, setItems] = useState<Conversation[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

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
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-electric-blue">Inbox</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Messages</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Order and booking conversations. Open a conversation to reply or review context.</p>
        </div>
        <div className="rounded-xl border border-border bg-white px-4 py-3 text-sm">
          <p className="text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">Unread</p>
          <p className="mt-1 text-lg font-semibold text-navy">{items.reduce((n, c) => n + (c.unreadCount || 0), 0)}</p>
        </div>
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {loading ? <div className="space-y-3">{Array.from({length:4}).map((_,i)=><div key={i} className="h-24 animate-pulse rounded-2xl border bg-card" />)}</div> : null}
      {!loading && items.length === 0 ? <Card><CardContent className="py-14 text-center"><p className="font-semibold text-navy">No conversations yet</p><p className="mt-2 text-sm text-muted-foreground">When you message about an order or booking, conversations will appear here.</p><div className="mt-5"><Button asChild variant="outline"><Link href="/dashboard">Back to dashboard</Link></Button></div></CardContent></Card> : null}
      {!loading && items.length > 0 ? <div className="space-y-3">
        {items.map((c) => {
          const other = c.participants.map((p) => p.user.name ?? p.user.role).join(", ");
          const title = c.order ? `Order ${c.order.orderNumber}` : c.booking ? `Booking ${c.booking.id.slice(0, 8)}` : "Conversation";
          return (
            <Link key={c.id} href={`/dashboard/messages/${c.id}`} className="block group">
              <Card className={`transition-all group-hover:shadow-md ${c.unreadCount > 0 ? "border-electric-blue/25 bg-blue-50/20" : ""}`}>
                <CardContent className="p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-navy group-hover:text-electric-blue">{title}</p>
                        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600">{c.type}</span>
                        {c.order ? <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-medium text-muted-foreground">{c.order.status}</span> : null}
                        {c.unreadCount > 0 ? <span className="rounded-full bg-electric-blue px-2.5 py-1 text-[11px] font-semibold text-white">{c.unreadCount} new</span> : null}
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">{other || "Participants unavailable"}</p>
                      <p className="mt-3 truncate text-sm text-muted-foreground">{c.lastMessage ? `${c.lastMessage.sender.name ?? "User"}: ${c.lastMessage.content}` : "No messages yet."}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      {c.lastMessageAt ? <p className="text-xs text-muted-foreground">{new Date(c.lastMessageAt).toLocaleString()}</p> : <p className="text-xs text-muted-foreground">No activity</p>}
                      <p className="mt-3 text-xs font-medium text-electric-blue opacity-0 transition-opacity group-hover:opacity-100">Open</p>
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
