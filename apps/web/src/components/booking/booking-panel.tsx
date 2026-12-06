"use client";
import { useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Slot = { startAt: string; endAt: string; label: string };

function timeInTimezone(iso: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return `${get("hour")}:${get("minute")}`;
}

export function BookingPanel({ serviceId }: { serviceId: string }) {
  const { user } = useAuth();
  const [date, setDate] = useState("");
  const [slots, setSlots] = useState<Slot[]>([]);
  const [timezone, setTimezone] = useState("Asia/Dhaka");
  const [selected, setSelected] = useState<string>("");
  const [notes, setNotes] = useState("");
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadSlots = async () => {
    if (!date) return;
    setLoadingSlots(true); setError(null); setSuccess(null); setSelected("");
    try {
      const res = await fetch(`/api/booking/services/${encodeURIComponent(serviceId)}/slots?date=${encodeURIComponent(date)}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.message ?? "Failed to load slots");
      setSlots(Array.isArray(data.slots) ? data.slots : []);
      if (typeof data.timezone === "string" && data.timezone) setTimezone(data.timezone);
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to load slots"); setSlots([]); }
    finally { setLoadingSlots(false); }
  };

  const submit = async () => {
    if (!selected || !date) return;
    setSubmitting(true); setError(null); setSuccess(null);
    try {
      const startTime = timeInTimezone(selected, timezone);
      const res = await fetch("/api/booking/bookings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ serviceId, date, startTime, timezone, customerNotes: notes || undefined }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.message ?? "Booking failed");
      setSuccess("Booking request submitted. The freelancer will review it.");
      setSelected(""); setNotes(""); setSlots([]);
    } catch (e) { setError(e instanceof Error ? e.message : "Booking failed"); }
    finally { setSubmitting(false); }
  };

  if (!user) return <p className="text-muted-foreground text-sm">Sign in as a customer to request a booking.</p>;
  if (user.role !== "CUSTOMER") return <p className="text-muted-foreground text-sm">Booking requests are available to customer accounts.</p>;

  return (
    <Card><CardContent className="space-y-4 p-5">
      <div>
        <p className="text-navy font-semibold">Request a booking</p>
        <p className="text-muted-foreground text-sm">Choose a date, pick an available slot, and send your request.</p>
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {success ? <Alert variant="success">{success}</Alert> : null}
      <div className="space-y-2">
        <Label htmlFor="booking-date">Date</Label>
        <div className="flex gap-2">
          <Input id="booking-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <Button type="button" variant="outline" onClick={() => void loadSlots()} disabled={!date || loadingSlots}>{loadingSlots ? "Loading..." : "See slots"}</Button>
        </div>
        <p className="text-muted-foreground text-xs">Times shown in {timezone}.</p>
      </div>
      {slots.length > 0 ? (
        <div className="space-y-2">
          <Label>Available slots</Label>
          <div className="flex flex-wrap gap-2">
            {slots.map((s) => (
              <button key={s.startAt} type="button" onClick={() => setSelected(s.startAt)} className={`rounded-md border px-3 py-2 text-sm ${selected===s.startAt ? "bg-primary text-primary-foreground" : "bg-card hover:bg-muted"}`}>
                {new Date(s.startAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", timeZone: timezone })}
              </button>
            ))}
          </div>
        </div>
      ) : date && !loadingSlots ? <p className="text-muted-foreground text-sm">No available slots for this date.</p> : null}
      <div className="space-y-2">
        <Label htmlFor="notes">Notes (optional)</Label>
        <textarea id="notes" className="border-input bg-card w-full rounded-md border px-3 py-2 text-sm" rows={3} value={notes} onChange={(e)=>setNotes(e.target.value)} placeholder="Describe what you need..." />
      </div>
      <Button className="w-full" disabled={!selected || submitting} onClick={() => void submit()}>{submitting ? "Submitting..." : "Submit booking request"}</Button>
    </CardContent></Card>
  );
}