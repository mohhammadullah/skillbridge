"use client";
import { useEffect, useState } from "react";
import { RequireAuth } from "@/components/auth/require-auth";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Rule = { dayOfWeek: number; startTime: string; endTime: string; isEnabled: boolean };
type AvailabilityResponse = { availability?: { timezone?: string; slotDurationMinutes?: number; bufferMinutes?: number; weeklyRules?: Rule[] }; exceptions?: Array<{ id: string; date: string; reason?: string | null }> };
type BookingItem = { id: string; status: string; startAt: string; service: { title: string }; customer: { name: string | null } };
type BookingsResponse = { items?: BookingItem[] };
const DAYS = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];

export default function AvailabilityPage() {
  const [timezone, setTimezone] = useState("Asia/Dhaka");
  const [slotDurationMinutes, setSlotDurationMinutes] = useState(60);
  const [bufferMinutes, setBufferMinutes] = useState(0);
  const [rules, setRules] = useState<Rule[]>(DAYS.map((_,i)=>({ dayOfWeek:i, startTime:"09:00", endTime:"17:00", isEnabled: i>=1 && i<=5 })));
  const [exceptions, setExceptions] = useState<Array<{id:string; date:string; reason:string|null}>>([]);
  const [upcoming, setUpcoming] = useState<Array<{id:string; status:string; startAt:string; service:{title:string}; customer:{name:string|null}}>>([]);
  const [exDate, setExDate] = useState(""); const [exReason, setExReason] = useState("");
  const [msg, setMsg] = useState<string|null>(null); const [err, setErr] = useState<string|null>(null); const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const [r, br] = await Promise.all([
        fetch("/api/booking/availability/me", { cache: "no-store" }),
        fetch("/api/booking/bookings/me?limit=20", { cache: "no-store" }),
      ]);
      const d = (await r.json().catch(()=>null)) as AvailabilityResponse | null;
      if (r.ok && d?.availability) {
        const av = d.availability;
        setTimezone(av.timezone ?? "Asia/Dhaka");
        setSlotDurationMinutes(av.slotDurationMinutes ?? 60);
        setBufferMinutes(av.bufferMinutes ?? 0);
        if (Array.isArray(av.weeklyRules) && av.weeklyRules.length > 0) {
          const byDay = new Map(av.weeklyRules.map((rule) => [rule.dayOfWeek, rule]));
          setRules(DAYS.map((_,i)=> byDay.get(i) ?? { dayOfWeek:i, startTime:"09:00", endTime:"17:00", isEnabled:false }));
        }
        setExceptions((d.exceptions ?? []).map((e) => ({ id: e.id, date: String(e.date).slice(0, 10), reason: e.reason ?? null })));
      }
      const bd = (await br.json().catch(() => null)) as BookingsResponse | null;
      if (br.ok && Array.isArray(bd?.items)) {
        const now = Date.now();
        setUpcoming(bd.items.filter((b) => new Date(b.startAt).getTime() >= now && (b.status === "REQUESTED" || b.status === "ACCEPTED")).slice(0, 8));
      }
    } catch {
      // Keep defaults when not configured.
    } finally {
      setLoading(false);
    }
  };
  useEffect(()=>{ void load(); },[]);

  const save = async () => {
    setErr(null); setMsg(null);
    const r = await fetch("/api/booking/availability/me", { method:"PUT", headers:{"content-type":"application/json"}, body: JSON.stringify({ timezone, slotDurationMinutes, bufferMinutes, weeklyRules: rules }) });
    const d = await r.json().catch(()=>null);
    if (!r.ok) { setErr((d as {message?:string}|null)?.message ?? "Failed to save"); return; }
    setMsg("Availability saved.");
  };

  const addException = async () => {
    if (!exDate) return;
    setErr(null); setMsg(null);
    const r = await fetch("/api/booking/availability/exceptions", { method:"POST", headers:{"content-type":"application/json"}, body: JSON.stringify({ date: exDate, isAvailable:false, reason: exReason || undefined }) });
    const d = await r.json().catch(()=>null);
    if (!r.ok) { setErr((d as {message?:string}|null)?.message ?? "Failed to add exception"); return; }
    setExDate(""); setExReason(""); await load(); setMsg("Date marked unavailable.");
  };

  const deleteException = async (id: string) => {
    setErr(null); setMsg(null);
    const r = await fetch(`/api/booking/availability/exceptions/${encodeURIComponent(id)}`, { method:"DELETE" });
    const d = await r.json().catch(()=>null);
    if (!r.ok) { setErr((d as {message?:string}|null)?.message ?? "Failed to remove exception"); return; }
    await load(); setMsg("Unavailable date removed.");
  };

  return (
    <RequireAuth roles={["FREELANCER"]}>
      <div className="space-y-6">
        <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-electric-blue">Freelancer</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Availability settings</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Set your weekly schedule, booking duration, buffer time, and unavailable dates.</p></div>
        {err ? <Alert variant="destructive">{err}</Alert> : null}
        {msg ? <Alert>{msg}</Alert> : null}
        <Card><CardHeader><CardTitle className="text-lg">Schedule</CardTitle><CardDescription>Define when customers can book you.</CardDescription></CardHeader><CardContent className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2"><Label>Timezone</Label><Input value={timezone} onChange={(e)=>setTimezone(e.target.value)} placeholder="Asia/Dhaka" /></div>
            <div className="space-y-2"><Label>Slot duration (minutes)</Label><Input type="number" min={15} max={480} value={slotDurationMinutes} onChange={(e)=>setSlotDurationMinutes(Number(e.target.value))} /></div>
            <div className="space-y-2"><Label>Buffer (minutes)</Label><Input type="number" min={0} max={240} value={bufferMinutes} onChange={(e)=>setBufferMinutes(Number(e.target.value))} /></div>
          </div>
          <div className="space-y-3">
            <p className="text-sm font-semibold text-navy">Weekly working hours</p>
            {rules.map((r, idx) => (
              <div key={r.dayOfWeek} className="grid gap-3 rounded-xl border border-border p-3 sm:grid-cols-[160px_80px_1fr_1fr] sm:items-center">
                <label className="flex items-center gap-2 text-sm font-medium text-navy"><input type="checkbox" checked={r.isEnabled} onChange={(e)=>{ const next=[...rules]; next[idx]={...r,isEnabled:e.target.checked}; setRules(next); }} />{DAYS[r.dayOfWeek]}</label>
                <span className="text-xs text-muted-foreground">{r.isEnabled ? "Open" : "Off"}</span>
                <Input type="time" value={r.startTime} disabled={!r.isEnabled} onChange={(e)=>{ const next=[...rules]; next[idx]={...r,startTime:e.target.value}; setRules(next); }} />
                <Input type="time" value={r.endTime} disabled={!r.isEnabled} onChange={(e)=>{ const next=[...rules]; next[idx]={...r,endTime:e.target.value}; setRules(next); }} />
              </div>
            ))}
          </div>
          <Button onClick={() => void save()} disabled={loading}>{loading ? "Loading..." : "Save availability"}</Button>
        </CardContent></Card>

        <Card><CardHeader><CardTitle className="text-lg">Unavailable dates</CardTitle><CardDescription>Block specific dates when you are not available.</CardDescription></CardHeader><CardContent className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <Input type="date" value={exDate} onChange={(e)=>setExDate(e.target.value)} className="sm:max-w-[220px]" />
            <Input value={exReason} onChange={(e)=>setExReason(e.target.value)} placeholder="Reason (optional)" className="sm:max-w-[280px]" />
            <Button variant="outline" onClick={() => void addException()}>Mark unavailable</Button>
          </div>
          <div className="space-y-2">{exceptions.map((ex)=>(<div key={ex.id} className="flex items-center justify-between gap-3 rounded-lg border border-border bg-slate-50 px-3 py-2 text-sm text-muted-foreground"><span>{ex.date}{ex.reason ? ` — ${ex.reason}` : ""}</span><Button size="sm" variant="outline" onClick={() => void deleteException(ex.id)}>Remove</Button></div>))}{exceptions.length===0 ? <p className="text-sm text-muted-foreground">No upcoming exceptions.</p> : null}</div>
        </CardContent></Card>

        <Card><CardHeader><CardTitle className="text-lg">Upcoming bookings</CardTitle><CardDescription>Quick view of upcoming requested/accepted bookings.</CardDescription></CardHeader><CardContent className="space-y-3">
          {upcoming.length === 0 ? <p className="text-sm text-muted-foreground">No upcoming bookings.</p> : upcoming.map((b) => (
            <div key={b.id} className="flex flex-col gap-2 rounded-xl border border-border p-4 sm:flex-row sm:items-center sm:justify-between text-sm">
              <div><p className="font-medium text-navy">{b.service.title}</p><p className="text-muted-foreground">{new Date(b.startAt).toLocaleString()} · {b.customer.name ?? "Customer"}</p></div>
              <span className="inline-flex w-fit rounded-full border border-border bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">{b.status.replaceAll("_"," ")}</span>
            </div>
          ))}
        </CardContent></Card>
      </div>
    </RequireAuth>
  );
}
