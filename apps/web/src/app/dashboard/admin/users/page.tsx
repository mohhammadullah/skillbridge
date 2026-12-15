"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Dialog } from "@/components/ui/dialog";
import { Select } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/status-badge";

type AdminUser = {
  id: string;
  email: string;
  name: string | null;
  role: string;
  status: string;
  createdAt: string;
  _count?: { services: number; customerBookings: number; freelancerBookings: number; paymentsMade: number; paymentsReceived: number };
};

export default function AdminUsersPage() {
  const { user } = useAuth();
  const [items, setItems] = useState<AdminUser[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingStatus, setPendingStatus] = useState<{ target: AdminUser; status: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ page: String(page), limit: "20" });
      if (q.trim()) qs.set("q", q.trim());
      if (roleFilter) qs.set("role", roleFilter);
      if (statusFilter) qs.set("status", statusFilter);
      const res = await fetch(`/api/admin/users?${qs.toString()}`, { cache: "no-store" });
      const d = await res.json().catch(() => null);
      if (!res.ok) throw new Error((d as { message?: string } | null)?.message ?? "Failed to load users");
      setItems(Array.isArray((d as { items?: unknown })?.items) ? ((d as { items: AdminUser[] }).items) : []);
      setTotal(typeof (d as { total?: number })?.total === "number" ? (d as { total: number }).total : 0);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load users");
    } finally {
      setLoading(false);
    }
  }, [page, q, roleFilter, statusFilter]);

  useEffect(() => { void load(); }, [load]);

  const setStatus = async (target: AdminUser, status: string) => {
    const verb = status === "SUSPENDED" ? "suspended" : "reactivated";
    setBusyId(target.id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(target.id)}/status`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status }) });
      const d = await res.json().catch(() => null);
      if (!res.ok) throw new Error((d as { message?: string } | null)?.message ?? "Failed to update user status");
      setItems((prev) => prev.map((u) => (u.id === target.id ? { ...u, status } : u)));
      setNotice(`User ${verb}: ${target.email}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to update user status");
    } finally {
      setBusyId(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / 20));

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Administration</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Users</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Inspect accounts and suspend/reactivate access. Suspensions are audited and take effect immediately; you cannot suspend your own account or the last active admin.</p>
      </div>

      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {notice ? <Alert variant="success">{notice}</Alert> : null}

      <div className="grid gap-3 sm:grid-cols-[1fr_180px_180px_auto]">
        <div className="space-y-1">
          <label className="text-xs font-medium text-muted-foreground" htmlFor="user-search">Search</label>
          <Input id="user-search" placeholder="Email or name" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        </div>
        <div className="space-y-1">
          <label className="text-xs font-medium text-muted-foreground" htmlFor="user-role">Role</label>
          <Select id="user-role" value={roleFilter} onChange={(e) => { setRoleFilter(e.target.value); setPage(1); }}>
            <option value="">All roles</option><option value="CUSTOMER">Customer</option><option value="FREELANCER">Freelancer</option><option value="ADMIN">Admin</option>
          </Select>
        </div>
        <div className="space-y-1">
          <label className="text-xs font-medium text-muted-foreground" htmlFor="user-status">Status</label>
          <Select id="user-status" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}>
            <option value="">All statuses</option><option value="ACTIVE">Active</option><option value="SUSPENDED">Suspended</option>
          </Select>
        </div>
        <div className="flex items-end"><Button variant="outline" onClick={() => void load()} disabled={loading}>{loading ? "Loading..." : "Retry"}</Button></div>
      </div>

      {loading ? (
        <div className="space-y-3">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-20 rounded-2xl border border-border" />)}</div>
      ) : items.length === 0 ? (
        <Card><CardContent className="py-14 text-center"><p className="font-semibold text-navy">No users found</p><p className="mt-1 text-sm text-muted-foreground">Try a different search or filter.</p></CardContent></Card>
      ) : (
        <div className="space-y-3">
          {items.map((u) => {
            const isSelf = user?.id === u.id;
            const suspended = u.status === "SUSPENDED";
            return (
              <Card key={u.id}><CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-navy">{u.name ?? "—"}</p>
                    <StatusBadge status={u.status}>{suspended ? "Suspended" : "Active"}</StatusBadge>
                    <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-medium text-muted-foreground">{u.role}</span>
                    {isSelf ? <span className="text-xs text-muted-foreground">(you)</span> : null}
                  </div>
                  <p className="mt-1 truncate text-sm text-muted-foreground">{u.email} · joined {new Date(u.createdAt).toLocaleString()}</p>
                  {u._count ? <p className="mt-1 text-xs text-muted-foreground">Services {u._count.services} · Bookings as customer {u._count.customerBookings} / freelancer {u._count.freelancerBookings} · Payments made {u._count.paymentsMade} / received {u._count.paymentsReceived}</p> : null}
                </div>
                <div className="shrink-0">
                  {suspended ? (
                    <Button size="sm" variant="outline" disabled={busyId === u.id} onClick={() => setPendingStatus({ target: u, status: "ACTIVE" })}>{busyId === u.id ? "Working..." : "Reactivate"}</Button>
                  ) : (
                    <Button size="sm" variant="outline" disabled={busyId === u.id || isSelf} title={isSelf ? "You cannot suspend your own account" : undefined} onClick={() => setPendingStatus({ target: u, status: "SUSPENDED" })}>{busyId === u.id ? "Working..." : "Suspend"}</Button>
                  )}
                </div>
              </CardContent></Card>
            );
          })}
          <div className="flex items-center justify-between pt-1">
            <p className="text-sm text-muted-foreground">{total} user{total === 1 ? "" : "s"} · Page {page} of {totalPages}</p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</Button>
              <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Next</Button>
            </div>
          </div>
        </div>
      )}
      <Dialog
        open={pendingStatus !== null}
        onClose={() => setPendingStatus(null)}
        title={pendingStatus && pendingStatus.status === "SUSPENDED" ? `Suspend ${pendingStatus.target.email}?` : pendingStatus ? `Reactivate ${pendingStatus.target.email}?` : "Confirm"}
        description={pendingStatus?.status === "SUSPENDED" ? "They will be signed out everywhere immediately." : "They will be able to sign in again."}
        confirmLabel={pendingStatus?.status === "SUSPENDED" ? "Suspend" : "Reactivate"}
        confirmVariant={pendingStatus?.status === "SUSPENDED" ? "danger" : "primary"}
        onConfirm={() => { const p = pendingStatus; setPendingStatus(null); if (p) void setStatus(p.target, p.status); }}
      />
    </div>
  );
}
