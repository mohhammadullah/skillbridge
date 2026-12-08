"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { Alert } from "@/components/ui/alert";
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

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error((data as { message?: string } | null)?.message ?? "Failed to load notifications");
      const items = (data as { items?: Notification[] } | null)?.items;
      setItems(Array.isArray(items) ? items : []);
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

  const unread = items.filter((n) => !n.readAt).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-electric-blue">Updates</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Notifications</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Booking, order, message, and account updates. Mark items read when you’re done.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-xl border border-border bg-white px-4 py-2 text-sm"><span className="text-muted-foreground">Unread: </span><span className="font-semibold text-navy">{unread}</span></div>
          <Button variant="outline" onClick={() => void markAll()} disabled={unread === 0}>Mark all read</Button>
        </div>
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {loading ? <div className="space-y-3">{Array.from({length:4}).map((_,i)=><div key={i} className="h-24 animate-pulse rounded-2xl border bg-card" />)}</div> : null}
      {!loading && items.length === 0 ? <Card><CardContent className="py-14 text-center"><p className="font-semibold text-navy">No notifications yet</p><p className="mt-2 text-sm text-muted-foreground">You’ll see updates here when there’s activity on your account.</p></CardContent></Card> : null}
      {!loading && items.length > 0 ? <div className="space-y-3">
        {items.map((n) => {
          const href = resourceHref(n, user?.role);
          return (
            <Card key={n.id} className={n.readAt ? "opacity-90" : "border-electric-blue/25 bg-blue-50/10"}>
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
