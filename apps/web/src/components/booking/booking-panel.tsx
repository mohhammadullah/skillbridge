"use client";
import { useMemo, useState } from "react";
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

function todayIsoDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function BookingPanel({ serviceId, deliveryMode, hasCoverageAreas = false, legacyCity }: { serviceId: string; deliveryMode?: string; hasCoverageAreas?: boolean; legacyCity?: string | null }) {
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
  const [hasLoaded, setHasLoaded] = useState(false);
  const [customerCity, setCustomerCity] = useState("");
  const [customerDistrict, setCustomerDistrict] = useState("");
  const [customerCoords, setCustomerCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [geoBusy, setGeoBusy] = useState(false);
  const isOnsite = deliveryMode === "ONSITE";
  const needsCustomerLocation = isOnsite && (hasCoverageAreas || Boolean(legacyCity?.trim()));

  const useMyLocation = () => {
    setError(null);
    if (!("geolocation" in navigator)) { setError("Location is not available in this browser. Enter your city or district instead."); return; }
    setGeoBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => { setCustomerCoords({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }); setGeoBusy(false); },
      () => { setError("Could not get your location. Enter your city or district instead."); setGeoBusy(false); },
      { enableHighAccuracy: false, timeout: 10000 },
    );
  };

  const minDate = useMemo(() => todayIsoDate(), []);

  const loadSlots = async () => {
    if (!date) return;
    setLoadingSlots(true); setError(null); setSuccess(null); setSelected(""); setHasLoaded(false);
    try {
      const res = await fetch(`/api/booking/services/${encodeURIComponent(serviceId)}/slots?date=${encodeURIComponent(date)}`, { cache: "no-store" });
      const data = (await res.json().catch(() => null)) as { slots?: Slot[]; timezone?: string; message?: string } | null;
      if (!res.ok) throw new Error(data?.message ?? "Failed to load available slots");
      setSlots(Array.isArray(data?.slots) ? data.slots : []);
      if (typeof data?.timezone === "string" && data.timezone) setTimezone(data.timezone);
      setHasLoaded(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load available slots");
      setSlots([]);
      setHasLoaded(true);
    } finally {
      setLoadingSlots(false);
    }
  };

  const submit = async () => {
    if (!selected || !date) return;
    const hasCustomerLocation = Boolean(customerCity.trim() || customerDistrict.trim() || customerCoords);
    if (needsCustomerLocation && !hasCustomerLocation) {
      setError("For this on-site service, add your city or district (or use your location) so we can check coverage.");
      return;
    }
    setSubmitting(true); setError(null); setSuccess(null);
    try {
      const startTime = timeInTimezone(selected, timezone);
      const res = await fetch("/api/booking/bookings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ serviceId, date, startTime, timezone, customerNotes: notes || undefined, customerCity: customerCity.trim() || undefined, customerDistrict: customerDistrict.trim() || undefined, customerLatitude: customerCoords?.latitude, customerLongitude: customerCoords?.longitude }) });
      const data = (await res.json().catch(() => null)) as { message?: string } | null;
      if (!res.ok) throw new Error(data?.message ?? "Booking request could not be submitted");
      setSuccess("Booking request submitted. The provider will review it.");
      setSelected(""); setNotes(""); setSlots([]); setHasLoaded(false); setCustomerCoords(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Booking request could not be submitted");
    } finally {
      setSubmitting(false);
    }
  };

  if (!user) {
    return (
      <div className="rounded-xl border border-border bg-slate-50 p-4">
        <p className="text-sm font-medium text-navy">Sign in to request a booking</p>
        <p className="mt-1 text-sm text-muted-foreground">Use a customer account to check availability and submit a booking request.</p>
      </div>
    );
  }
  if (user.role !== "CUSTOMER") {
    return (
      <div className="rounded-xl border border-border bg-slate-50 p-4">
        <p className="text-sm font-medium text-navy">Customer account required</p>
        <p className="mt-1 text-sm text-muted-foreground">Booking requests are available to customer accounts.</p>
      </div>
    );
  }

  const selectedLabel = selected
    ? new Date(selected).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", timeZone: timezone })
    : null;

  return (
    <Card className="border-slate-200/80">
      <CardContent className="space-y-5 p-5 sm:p-6">
        <div>
          <p className="text-base font-semibold text-navy">Request a booking</p>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">Choose a date, load available slots, and send your request.</p>
        </div>

        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {success ? <Alert variant="success">{success}</Alert> : null}

        <div className="space-y-2">
          <Label htmlFor="booking-date">Date</Label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input id="booking-date" type="date" min={minDate} value={date} onChange={(e) => { setDate(e.target.value); setSelected(""); setHasLoaded(false); setSlots([]); }} />
            <Button type="button" variant="outline" onClick={() => void loadSlots()} disabled={!date || loadingSlots} className="sm:w-auto">
              {loadingSlots ? "Loading..." : "Check availability"}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">Times shown in {timezone}.</p>
        </div>

        {loadingSlots ? (
          <div className="space-y-2">
            <div className="h-4 w-28 animate-pulse rounded bg-slate-100" />
            <div className="flex flex-wrap gap-2">
              {Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-10 w-24 animate-pulse rounded-lg bg-slate-100" />)}
            </div>
          </div>
        ) : null}

        {!loadingSlots && slots.length > 0 ? (
          <div className="space-y-2">
            <Label>Available slots</Label>
            <div className="flex flex-wrap gap-2">
              {slots.map((s) => (
                <button
                  key={s.startAt}
                  type="button"
                  onClick={() => setSelected(s.startAt)}
                  className={`rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${selected === s.startAt ? "border-primary bg-primary text-primary-foreground" : "border-border bg-white text-navy hover:bg-muted"}`}
                >
                  {new Date(s.startAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", timeZone: timezone })}
                </button>
              ))}
            </div>
            {selectedLabel ? <p className="text-xs text-muted-foreground">Selected: {selectedLabel} ({timezone})</p> : null}
          </div>
        ) : null}

        {!loadingSlots && hasLoaded && date && slots.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-slate-50 p-4">
            <p className="text-sm font-medium text-navy">No available slots for this date</p>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">The provider may not have availability set for this day, or all slots may already be booked. Try another date.</p>
          </div>
        ) : null}

        {isOnsite ? (
          <div className="space-y-3 rounded-xl border border-border bg-slate-50 p-4">
            <div>
              <p className="text-sm font-medium text-navy">Your location</p>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">{needsCustomerLocation ? "This on-site service is only available in its coverage areas. Add your city or district so we can check before sending the request." : "Add your city or district if you know it — it helps the provider confirm on-site coverage."} Coordinates, if used, are matched only and not stored.</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="customer-city">City</Label>
                <Input id="customer-city" placeholder="e.g. Dhaka" value={customerCity} onChange={(e) => setCustomerCity(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="customer-district">District</Label>
                <Input id="customer-district" placeholder="e.g. Mirpur" value={customerDistrict} onChange={(e) => setCustomerDistrict(e.target.value)} />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" size="sm" disabled={geoBusy} onClick={useMyLocation}>{geoBusy ? "Locating…" : "Use my location"}</Button>
              {customerCoords ? <span className="text-xs text-muted-foreground">Location set for coverage check. <button type="button" className="underline" onClick={() => setCustomerCoords(null)}>Clear</button></span> : null}
            </div>
          </div>
        ) : null}

        <div className="space-y-2">
          <Label htmlFor="notes">Notes (optional)</Label>
          <textarea id="notes" className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Describe what you need..." />
        </div>

        <Button className="w-full" disabled={!selected || submitting} onClick={() => void submit()}>
          {submitting ? "Submitting..." : "Submit booking request"}
        </Button>
        <p className="text-xs leading-5 text-muted-foreground">Submitting a request does not guarantee confirmation. The provider will review your request.</p>
      </CardContent>
    </Card>
  );
}
