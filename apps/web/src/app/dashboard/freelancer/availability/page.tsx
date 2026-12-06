"use client";
import { useEffect, useState } from "react";
import { RequireAuth } from "@/components/auth/require-auth";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Rule = { dayOfWeek: number; startTime: string; endTime: string; isEnabled: boolean };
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
      const d = await r.json();
      if (r.ok && d.availability) {
        setTimezone(d.availability.timezone ?? "Asia/Dhaka");
        setSlotDurationMinutes(d.availability.slotDurationMinutes ?? 60);
        setBufferMinutes(d.availability.bufferMinutes ?? 0);
        if (Array.isArray(d.availability.weeklyRules) && d.availability.weeklyRules.length > 0) {
          const byDay = new Map(d.availability.weeklyRules.map((r: Rule) => [r.dayOfWeek, r]));
          setRules(DAYS.map((_,i)=> (byDay.get(i) as Rule) ?? { dayOfWeek:i, startTime:"09:00", endTime:"17:00", isEnabled:false }));
        }
        setExceptions((d.exceptions ?? []).map((e: { id: string; date: string; reason?: string | null }) => ({ id: e.id, date: String(e.date).slice(0, 10), reason: e.reason ?? null })));
      }
      const bd = await br.json().catch(() => ({}));
      if (br.ok && Array.isArray(bd.items)) {
        const now = Date.now();
        setUpcoming(bd.items.filter((b: { startAt: string; status: string }) => new Date(b.startAt).getTime() >= now && (b.status === "REQUESTED" || b.status === "ACCEPTED")).slice(0, 8));
      }
    } catch {
      // Keep form defaults when availability has not been configured yet.
    } finally {
      setLoading(false);
    }
  };
  useEffect(()=>{ void load(); },[]);

  const save = async () => {
    setErr(null); setMsg(null);
    const r = await fetch("/api/booking/availability/me", { method:"PUT", headers:{"content-type":"application/json"}, body: JSON.stringify({ timezone, slotDurationMinutes, bufferMinutes, weeklyRules: rules }) });
    const d = await r.json().catch(()=>({}));
    if (!r.ok) { setErr(d?.message ?? "Failed to save"); return; }
    setMsg("Availability saved.");
  };

  const addException = async () => {
    if (!exDate) return;
    setErr(null); setMsg(null);
    const r = await fetch("/api/booking/availability/exceptions", { method:"POST", headers:{"content-type":"application/json"}, body: JSON.stringify({ date: exDate, isAvailable:false, reason: exReason || undefined }) });
    const d = await r.json().catch(()=>({}));
    if (!r.ok) { setErr(d?.message ?? "Failed to add exception"); return; }
    setExDate(""); setExReason(""); await load(); setMsg("Date marked unavailable.");
  };

  return (
    <RequireAuth roles={["FREELANCER"]}>
      <div className="space-y-6">
        <div><p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Freelancer</p><h1 className="text-navy mt-2 text-3xl font-bold tracking-tight">Availability settings</h1><p className="text-muted-foreground mt-2 text-sm">Set your weekly schedule, booking duration, buffer time, and unavailable dates.</p></div>
        {err ? <Alert variant="destructive">{err}</Alert> : null}
        {msg ? <Alert variant="success">{msg}</Alert> : null}
        <Card><CardContent className="space-y-4 p-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2"><Label>Timezone</Label><Input value={timezone} onChange={(e)=>setTimezone(e.target.value)} placeholder="Asia/Dhaka" /></div>
            <div className="space-y-2"><Label>Slot duration (minutes)</Label><Input type="number" min={15} max={480} value={slotDurationMinutes} onChange={(e)=>setSlotDurationMinutes(Number(e.target.value))} /></div>
            <div className="space-y-2"><Label>Buffer (minutes)</Label><Input type="number" min={0} max={240} value={bufferMinutes} onChange={(e)=>setBufferMinutes(Number(e.target.value))} /></div>
          </div>
          <div className="space-y-3">
            <p className="text-navy text-sm font-semibold">Weekly working hours</p>
            {rules.map((r, idx) => (
              <div key={r.dayOfWeek} className="grid grid-cols-[120px_80px_1fr_1fr] items-center gap-3">
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={r.isEnabled} onChange={(e)=>{ const next=[...rules]; next[idx]={...r,isEnabled:e.target.checked}; setRules(next); }} />{DAYS[r.dayOfWeek]}</label>
                <span className="text-muted-foreground text-xs">{r.isEnabled ? "Open" : "Off"}</span>
                <Input type="time" value={r.startTime} disabled={!r.isEnabled} onChange={(e)=>{ const next=[...rules]; next[idx]={...r,startTime:e.target.value}; setRules(next); }} />
                <Input type="time" value={r.endTime} disabled={!r.isEnabled} onChange={(e)=>{ const next=[...rules]; next[idx]={...r,endTime:e.target.value}; setRules(next); }} />
              </div>
            ))}
          </div>
          <Button onClick={() => void save()} disabled={loading}>{loading ? "Loading..." : "Save availability"}</Button>
        </CardContent></Card>

        <Card><CardContent className="space-y-4 p-6">
          <p className="text-navy text-sm font-semibold">Unavailable dates / exceptions</p>
          <div className="flex flex-wrap gap-3">
            <Input type="date" value={exDate} onChange={(e)=>setExDate(e.target.value)} className="max-w-[220px]" />
            <Input value={exReason} onChange={(e)=>setExReason(e.target.value)} placeholder="Reason (optional)" className="max-w-[280px]" />
            <Button variant="outline" onClick={() => void addException()}>Mark unavailable</Button>
          </div>
          <div className="space-y-2">{exceptions.map((ex)=>(<div key={ex.id} className="text-sm text-muted-foreground">{ex.date}{ex.reason ? ` ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â ${ex.reason}` : ""}</div>))}{exceptions.length===0 ? <p className="text-muted-foreground text-sm">No upcoming exceptions.</p> : null}</div>
        </CardContent></Card>

        <Card><CardContent className="space-y-3 p-6">
          <p className="text-navy text-sm font-semibold">Upcoming bookings</p>
          {upcoming.length === 0 ? <p className="text-muted-foreground text-sm">No upcoming bookings.</p> : upcoming.map((b) => (
            <div key={b.id} className="flex items-center justify-between gap-3 text-sm">
              <div><p className="text-navy font-medium">{b.service.title}</p><p className="text-muted-foreground">{new Date(b.startAt).toLocaleString()} Â· {b.customer.name ?? "Customer"}</p></div>
              <span className="text-muted-foreground text-xs">{b.status}</span>
            </div>
          ))}
        </CardContent></Card>
      </div>
    </RequireAuth>
  );
}
