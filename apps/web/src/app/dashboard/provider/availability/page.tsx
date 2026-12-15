"use client";

import { useCallback, useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";

type Rule = { dayOfWeek: number; startTime: string; endTime: string; isActive: boolean };
type Override = { id: string; date: string; isAvailable: boolean; startTime: string | null; endTime: string | null; reason: string | null };
type Blocked = { id: string; startAt: string; endAt: string; reason: string | null };
type Profile = { timezone?: string };

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
function pad(n: number) {
  return String(n).padStart(2, "0");
}

function partsInTz(date: Date, tz: string) {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const obj = Object.fromEntries(fmt.formatToParts(date).filter((p) => p.type !== "literal").map((p) => [p.type, p.value]));
  return { year: Number(obj.year), month: Number(obj.month), day: Number(obj.day), hour: Number(obj.hour), minute: Number(obj.minute) };
}

/** Convert a provider-timezone wall-clock time (from a datetime-local input) to a UTC Date. */
function zonedLocalToUtc(value: string, tz: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const [, y, mo, d, h, mi] = match.map(Number);
  const want = Date.UTC(y, mo - 1, d, h, mi, 0, 0);
  let guess = want;
  try {
    for (let i = 0; i < 3; i++) {
      const p = partsInTz(new Date(guess), tz);
      const got = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, 0, 0);
      const diff = want - got;
      if (diff === 0) break;
      guess += diff;
    }
  } catch {
    return new Date(value);
  }
  return new Date(guess);
}

export default function ProviderAvailability() {
  const [rules, setRules] = useState<Rule[]>([{ dayOfWeek: 1, startTime: "09:00", endTime: "17:00", isActive: true }]);
  const [overrides, setOverrides] = useState<Override[]>([]);
  const [blockedPeriods, setBlockedPeriods] = useState<Blocked[]>([]);
  const [timezone, setTimezone] = useState("Asia/Dhaka");
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [overrideForm, setOverrideForm] = useState({ date: "", isAvailable: "false", startTime: "09:00", endTime: "17:00", reason: "" });
  const [blockedForm, setBlockedForm] = useState({ startAt: "", endAt: "", reason: "" });

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/appointment-providers/me/availability", { cache: "no-store" });
      const d = (await r.json().catch(() => null)) as { rules?: Rule[]; overrides?: Override[]; blockedPeriods?: Blocked[]; profile?: Profile } | null;
      if (!r.ok) throw new Error((d as { message?: string } | null)?.message ?? "Failed to load availability");
      if (d?.rules) setRules(d.rules.length ? d.rules : [{ dayOfWeek: 1, startTime: "09:00", endTime: "17:00", isActive: true }]);
      setOverrides(d?.overrides ?? []);
      setBlockedPeriods(d?.blockedPeriods ?? []);
      if (d?.profile?.timezone) setTimezone(d.profile.timezone);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to load availability");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    setErr(null);
    setMsg(null);
    try {
      const r = await fetch("/api/appointment-providers/me/availability", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ rules: rules.map((x) => ({ ...x, dayOfWeek: Number(x.dayOfWeek) })) }) });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error((d as { message?: string } | null)?.message ?? "Failed to save availability");
      setMsg("Weekly availability saved.");
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save availability");
    }
  };

  const addOverride = async () => {
    setErr(null);
    setMsg(null);
    try {
      const isAvailable = overrideForm.isAvailable === "true";
      const r = await fetch("/api/appointment-providers/me/availability/overrides", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          date: overrideForm.date,
          isAvailable,
          startTime: isAvailable ? overrideForm.startTime : undefined,
          endTime: isAvailable ? overrideForm.endTime : undefined,
          reason: overrideForm.reason.trim() || undefined,
        }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error((d as { message?: string } | null)?.message ?? "Failed to add override");
      setMsg("Date override saved. It replaces your weekly rules for that date; re-adding a date replaces the previous override.");
      setOverrideForm({ date: "", isAvailable: "false", startTime: "09:00", endTime: "17:00", reason: "" });
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to add override");
    }
  };

  const removeOverride = async (id: string) => {
    setErr(null);
    const r = await fetch(`/api/appointment-providers/me/availability/overrides/${id}`, { method: "DELETE" });
    if (!r.ok) {
      const d = await r.json().catch(() => null);
      setErr((d as { message?: string } | null)?.message ?? "Failed to remove override");
      return;
    }
    await load();
  };

  const addBlocked = async () => {
    setErr(null);
    setMsg(null);
    const start = zonedLocalToUtc(blockedForm.startAt, timezone);
    const end = zonedLocalToUtc(blockedForm.endAt, timezone);
    if (!start || !end || !(start < end)) {
      setErr("Blocked period end must be after start.");
      return;
    }
    try {
      const r = await fetch("/api/appointment-providers/me/blocked-periods", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ startAt: start.toISOString(), endAt: end.toISOString(), reason: blockedForm.reason.trim() || undefined }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error((d as { message?: string } | null)?.message ?? "Failed to add blocked period");
      setMsg("Blocked period saved. Bookable slots inside it are removed.");
      setBlockedForm({ startAt: "", endAt: "", reason: "" });
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to add blocked period");
    }
  };

  const removeBlocked = async (id: string) => {
    setErr(null);
    const r = await fetch(`/api/appointment-providers/me/blocked-periods/${id}`, { method: "DELETE" });
    if (!r.ok) {
      const d = await r.json().catch(() => null);
      setErr((d as { message?: string } | null)?.message ?? "Failed to remove blocked period");
      return;
    }
    await load();
  };

  const formatBlocked = (iso: string) => {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso;
    const p = partsInTz(date, timezone);
    return `${p.year}-${pad(p.month)}-${pad(p.day)} ${pad(p.hour)}:${pad(p.minute)}`;
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Provider</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Availability</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Set weekly rules (0=Sun..6=Sat), one-off date overrides, and blocked periods. All times use your provider timezone: <span className="font-medium text-navy">{timezone}</span>.</p>
      </div>
      {err ? <Alert variant="destructive">{err}</Alert> : null}
      {msg ? <Alert>{msg}</Alert> : null}

      <Card>
        <CardHeader>
          <CardTitle as="h2" className="text-lg">Weekly rules</CardTitle>
          <CardDescription>Add or adjust the recurring time windows when you accept appointments.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {loading ? <div className="h-20 animate-pulse motion-reduce:animate-none rounded-xl bg-muted" /> : null}
          {rules.map((r, i) => (
            <div key={i} className="grid gap-3 rounded-xl border border-border p-4 sm:grid-cols-[180px_1fr_1fr_auto] sm:items-end">
              <div className="space-y-1">
                <Label htmlFor={`rule-day-${i}`}>Day</Label>
                <Select id={`rule-day-${i}`} value={String(r.dayOfWeek)} onChange={(e) => { const n = [...rules]; n[i] = { ...n[i], dayOfWeek: Number(e.target.value) }; setRules(n); }}>
                  {DAY_NAMES.map((name, day) => <option key={day} value={day}>{name} ({day})</option>)}
                </Select>
              </div>
              <div className="space-y-1"><Label htmlFor={`rule-start-${i}`}>Start (HH:MM)</Label><Input id={`rule-start-${i}`} value={r.startTime} onChange={(e) => { const n = [...rules]; n[i] = { ...n[i], startTime: e.target.value }; setRules(n); }} /></div>
              <div className="space-y-1"><Label htmlFor={`rule-end-${i}`}>End (HH:MM)</Label><Input id={`rule-end-${i}`} value={r.endTime} onChange={(e) => { const n = [...rules]; n[i] = { ...n[i], endTime: e.target.value }; setRules(n); }} /></div>
              <Button variant="outline" onClick={() => setRules(rules.filter((_, idx) => idx !== i))}>Remove</Button>
            </div>
          ))}
          <div className="flex flex-wrap gap-2 border-t border-border pt-4">
            <Button variant="outline" onClick={() => setRules([...rules, { dayOfWeek: 1, startTime: "09:00", endTime: "17:00", isActive: true }])}>Add rule</Button>
            <Button onClick={() => void save()}>Save weekly availability</Button>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle as="h2" className="text-lg">Date overrides</CardTitle>
            <CardDescription>One-off exceptions that replace your weekly rules for a single date. Adding a date again replaces its previous override.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {overrides.length === 0 ? <p className="text-sm text-muted-foreground">No overrides yet.</p> : null}
            {overrides.map((o) => (
              <div key={o.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-4">
                <div className="text-sm">
                  <p className="font-medium text-navy">{o.date.slice(0, 10)}</p>
                  <p className="text-muted-foreground">{o.isAvailable ? `Available ${o.startTime}–${o.endTime}` : "Unavailable"}{o.reason ? ` · ${o.reason}` : ""}</p>
                </div>
                <Button size="sm" variant="outline" onClick={() => void removeOverride(o.id)}>Remove</Button>
              </div>
            ))}
            <div className="grid gap-3 border-t border-border pt-4 sm:grid-cols-2">
              <div className="space-y-1"><Label htmlFor="override-date">Date</Label><Input id="override-date" type="date" value={overrideForm.date} onChange={(e) => setOverrideForm({ ...overrideForm, date: e.target.value })} /></div>
              <div className="space-y-1">
                <Label htmlFor="override-availability">Availability</Label>
                <Select id="override-availability" value={overrideForm.isAvailable} onChange={(e) => setOverrideForm({ ...overrideForm, isAvailable: e.target.value })}>
                  <option value="false">Unavailable (closed)</option>
                  <option value="true">Available (custom hours)</option>
                </Select>
              </div>
              {overrideForm.isAvailable === "true" ? (
                <>
                  <div className="space-y-1"><Label htmlFor="override-start">Start (HH:MM)</Label><Input id="override-start" value={overrideForm.startTime} onChange={(e) => setOverrideForm({ ...overrideForm, startTime: e.target.value })} /></div>
                  <div className="space-y-1"><Label htmlFor="override-end">End (HH:MM)</Label><Input id="override-end" value={overrideForm.endTime} onChange={(e) => setOverrideForm({ ...overrideForm, endTime: e.target.value })} /></div>
                </>
              ) : null}
              <div className="space-y-1 sm:col-span-2"><Label htmlFor="override-reason">Reason (optional)</Label><Input id="override-reason" value={overrideForm.reason} onChange={(e) => setOverrideForm({ ...overrideForm, reason: e.target.value })} placeholder="Holiday, training…" /></div>
            </div>
            <Button onClick={() => void addOverride()} disabled={!overrideForm.date}>Add override</Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle as="h2" className="text-lg">Blocked periods</CardTitle>
            <CardDescription>Vacations or busy windows. Slots overlapping a blocked period cannot be booked. Times are in {timezone}.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {blockedPeriods.length === 0 ? <p className="text-sm text-muted-foreground">No blocked periods yet.</p> : null}
            {blockedPeriods.map((b) => (
              <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-4">
                <div className="text-sm">
                  <p className="font-medium text-navy">{formatBlocked(b.startAt)} → {formatBlocked(b.endAt)}</p>
                  {b.reason ? <p className="text-muted-foreground">{b.reason}</p> : null}
                </div>
                <Button size="sm" variant="outline" onClick={() => void removeBlocked(b.id)}>Remove</Button>
              </div>
            ))}
            <div className="grid gap-3 border-t border-border pt-4 sm:grid-cols-2">
              <div className="space-y-1"><Label htmlFor="blocked-start">Starts ({timezone})</Label><Input id="blocked-start" type="datetime-local" value={blockedForm.startAt} onChange={(e) => setBlockedForm({ ...blockedForm, startAt: e.target.value })} /></div>
              <div className="space-y-1"><Label htmlFor="blocked-end">Ends ({timezone})</Label><Input id="blocked-end" type="datetime-local" value={blockedForm.endAt} onChange={(e) => setBlockedForm({ ...blockedForm, endAt: e.target.value })} /></div>
              <div className="space-y-1 sm:col-span-2"><Label htmlFor="blocked-reason">Reason (optional)</Label><Input id="blocked-reason" value={blockedForm.reason} onChange={(e) => setBlockedForm({ ...blockedForm, reason: e.target.value })} placeholder="Vacation…" /></div>
            </div>
            <Button onClick={() => void addBlocked()} disabled={!blockedForm.startAt || !blockedForm.endAt}>Add blocked period</Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
