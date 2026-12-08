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
      const data = await res.json();
      if (!res.ok) throw new Error((data as { message?: string })?.message ?? "Failed to load notifications");
      const items = (data as { items?: Notification[] }).items;
      setItems(Array.isArray(items) ? items : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load notifications");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const markRead = async (id: string) => {
    await fetch(`/api/notifications/${id}/read`, { method: "PATCH" });
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, readAt: n.readAt ?? new Date().toISOString() } : n)));
  };
  const markAll = async () => {
    await fetch("/api/notifications/read-all", { method: "PATCH" });
    setItems((prev) => prev.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })));
  };
  const remove = async (id: string) => {
    await fetch(`/api/notifications/${id}`, { method: "DELETE" });
    setItems((prev) => prev.filter((n) => n.id !== id));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-electric-blue">Updates</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">Notifications</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">Booking, contract, order, and message updates.</p>
        </div>
        <Button variant="outline" onClick={() => void markAll()}>Mark all read</Button>
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {loading ? <p className="text-sm text-muted-foreground">Loading notifications...</p> : null}
      {!loading && items.length === 0 ? <Card><CardContent className="py-12 text-center text-sm text-muted-foreground">No notifications yet.</CardContent></Card> : null}
      <div className="space-y-3">
        {items.map((n) => {
          const href = resourceHref(n, user?.role);
          return (
            <Card key={n.id} className={n.readAt ? "opacity-80" : "border-electric-blue/30"}>
              <CardContent className="p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <p className="font-semibold text-navy">{n.title} {!n.readAt ? <span className="ml-2 inline-block h-2 w-2 rounded-full bg-electric-blue align-middle" /> : null}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{n.body}</p>
                    <p className="mt-2 text-xs text-muted-foreground">{new Date(n.createdAt).toLocaleString()} · {n.type}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {href ? <Button size="sm" variant="outline" asChild><Link href={href}>Open</Link></Button> : null}
                    {!n.readAt ? <Button size="sm" variant="outline" onClick={() => void markRead(n.id)}>Mark read</Button> : null}
                    <Button size="sm" variant="ghost" onClick={() => void remove(n.id)}>Delete</Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
