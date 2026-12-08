"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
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
        const data = await res.json();
        if (!res.ok) throw new Error((data as { message?: string })?.message ?? "Failed to load conversations");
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
      <div>
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-electric-blue">Inbox</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">Messages</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">Order and booking conversations with participants.</p>
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {loading ? <p className="text-sm text-muted-foreground">Loading conversations...</p> : null}
      {!loading && items.length === 0 ? <Card><CardContent className="py-12 text-center text-sm text-muted-foreground">No conversations yet. Open an order to start messaging.</CardContent></Card> : null}
      <div className="space-y-3">
        {items.map((c) => {
          const other = c.participants.map((p) => p.user.name ?? p.user.role).join(", ");
          const title = c.order ? `Order ${c.order.orderNumber}` : c.booking ? `Booking ${c.booking.id.slice(0, 8)}` : "Conversation";
          return (
            <Link key={c.id} href={`/dashboard/messages/${c.id}`} className="block group">
              <Card className="transition-shadow group-hover:shadow-md">
                <CardContent className="p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-navy group-hover:text-electric-blue">{title}</p>{c.order ? <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{c.order.status}</span> : null}</div>
                      <p className="mt-1 text-xs text-muted-foreground">{other}</p>
                      <p className="mt-2 truncate text-sm text-muted-foreground">{c.lastMessage ? `${c.lastMessage.sender.name ?? "User"}: ${c.lastMessage.content}` : "No messages yet."}</p>
                    </div>
                    <div className="text-right shrink-0">
                      {c.lastMessageAt ? <p className="text-xs text-muted-foreground">{new Date(c.lastMessageAt).toLocaleString()}</p> : null}
                      {c.unreadCount > 0 ? <span className="mt-2 inline-flex rounded-full bg-electric-blue px-2 py-0.5 text-xs font-semibold text-white">{c.unreadCount}</span> : null}
                    </div>
                  </div>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
