"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { FavoriteButton } from "@/components/favorite-button";

type Area={id?:string;city?:string|null;district?:string|null;division?:string|null;country?:string|null;label?:string|null;latitude?:number|null;longitude?:number|null;radiusKm?:number|null};
type S={id:string;title:string;description:string;durationMin:number;priceMinor:number;currency:string;mode:string;locationLabel?:string|null;areas?:Area[];providerProfile:{displayName:string;timezone:string;locationLabel?:string|null}};
type Slot={startAt:string;endAt:string;label:string};
function money(minor:number,currency:string){ try{return new Intl.NumberFormat("en-BD",{style:"currency",currency,maximumFractionDigits:2}).format(minor/100);}catch{return `${currency} ${(minor/100).toFixed(2)}`;} }

export default function AppointmentDetail(){
  const params=useParams<{serviceId:string}>();
  const [svc,setSvc]=useState<S|null>(null); const [date,setDate]=useState(''); const [slots,setSlots]=useState<Slot[]>([]); const [msg,setMsg]=useState<string|null>(null); const [err,setErr]=useState<string|null>(null); const [loading,setLoading]=useState(true); const [slotsLoading,setSlotsLoading]=useState(false);
  const [chosenMode,setChosenMode]=useState<string>(''); const [customerCity,setCustomerCity]=useState(''); const [customerDistrict,setCustomerDistrict]=useState(''); const [customerCoords,setCustomerCoords]=useState<{latitude:number;longitude:number}|null>(null); const [geoBusy,setGeoBusy]=useState(false);
  const effectiveMode = svc ? (chosenMode || (svc.mode==='BOTH' ? 'ONLINE' : svc.mode)) : '';
  const isInPerson = effectiveMode==='IN_PERSON';
  const legacyLabel = svc?.locationLabel ?? svc?.providerProfile.locationLabel ?? null;
  const needsCustomerLocation = isInPerson && Boolean((svc?.areas && svc.areas.length>0) || legacyLabel?.trim());
  const useMyLocation=()=>{ setErr(null); if(!('geolocation' in navigator)){setErr('Location is not available in this browser. Enter your city or district instead.');return;} setGeoBusy(true); navigator.geolocation.getCurrentPosition((pos)=>{setCustomerCoords({latitude:pos.coords.latitude,longitude:pos.coords.longitude}); setGeoBusy(false);},()=>{setErr('Could not get your location. Enter your city or district instead.'); setGeoBusy(false);},{enableHighAccuracy:false,timeout:10000}); };
  useEffect(()=>{let cancelled=false;(async()=>{ setLoading(true); setErr(null); try{const r=await fetch(`/api/appointment-services/${params.serviceId}`,{cache:'no-store'}); const d=await r.json().catch(()=>null); if(!r.ok){ if(r.status===404) throw new Error("Appointment service not found."); if(r.status===400) throw new Error("This appointment service link is invalid."); throw new Error((d as {message?:string}|null)?.message ?? 'Could not load this appointment service.'); } if(!cancelled) setSvc(d as S);}catch(e){ if(!cancelled) setErr(e instanceof Error?e.message:'Could not load this appointment service.');} finally{ if(!cancelled) setLoading(false);} })(); return ()=>{cancelled=true};},[params.serviceId]);
  const loadSlots=async()=>{ setErr(null); setSlotsLoading(true); try{ const r=await fetch(`/api/appointment-services/${params.serviceId}/availability?date=${encodeURIComponent(date)}`,{cache:'no-store'}); const d=await r.json().catch(()=>null); if(!r.ok) throw new Error((d as {message?:string}|null)?.message ?? 'Could not load slots.'); setSlots(((d as {slots?:Slot[]}|null)?.slots) ?? []);}catch(e){setErr(e instanceof Error?e.message:'Could not load slots.'); setSlots([]);} finally{setSlotsLoading(false);} };
  const book=async(startAt:string)=>{ setErr(null); setMsg(null); const hasLocation=Boolean(customerCity.trim()||customerDistrict.trim()||customerCoords); if(needsCustomerLocation && !hasLocation){ setErr('For this in-person appointment, add your city or district (or use your location) so we can check coverage.'); return; } try{ const r=await fetch('/api/appointments',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({serviceId:params.serviceId,startAt,mode:effectiveMode||undefined,customerCity:customerCity.trim()||undefined,customerDistrict:customerDistrict.trim()||undefined,customerLatitude:customerCoords?.latitude,customerLongitude:customerCoords?.longitude})}); const d=await r.json().catch(()=>null); if(!r.ok) throw new Error((d as {message?:string}|null)?.message ?? 'Could not request appointment.'); setMsg('Appointment requested.'); setCustomerCoords(null); await loadSlots(); }catch(e){setErr(e instanceof Error?e.message:'Could not request appointment.');}};

  return <main className="min-h-screen bg-background"><SiteHeader />
    <div className="container-page py-8 sm:py-10 space-y-6">
      <div className="flex items-center gap-2 text-sm text-muted-foreground"><Link href="/appointments" className="hover:text-navy">Appointments</Link><span>/</span><span className="text-foreground">{svc?.title ?? "Service"}</span></div>
      {msg?<Alert variant="success">{msg}</Alert>:null}
      {loading ? <div className="animate-pulse rounded-2xl border bg-card p-8"><div className="h-8 w-2/3 rounded bg-muted" /><div className="mt-4 h-4 w-full rounded bg-muted" /><div className="mt-2 h-4 w-5/6 rounded bg-muted" /></div> : null}
      {!loading && err && !svc ? <Card><CardContent className="space-y-4 py-12 text-center"><p className="text-lg font-semibold text-navy">Appointment service unavailable</p><p className="text-sm text-muted-foreground">{err}</p><div><Button variant="outline" asChild><Link href="/appointments">Back to appointments</Link></Button></div></CardContent></Card> : null}
      {!loading && svc ? <>
      {err ? <Alert variant="destructive">{err}</Alert> : null}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card><CardContent className="p-6 sm:p-8 space-y-4">
          <div>
            <p className="section-kicker">Appointment service</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">{svc.title}</h1>
            <div className="mt-4 flex flex-wrap gap-2 text-xs">
              <span className="rounded-full bg-slate-100 px-3 py-1 font-medium text-slate-700">{svc.durationMin} min</span>
              <span className="rounded-full bg-slate-100 px-3 py-1 font-medium text-slate-700">{money(svc.priceMinor,svc.currency)}</span>
              <span className="rounded-full bg-blue-50 px-3 py-1 font-medium text-electric-blue">{svc.providerProfile.timezone}</span>
            </div>
          </div>
          <p className="text-sm leading-7 text-muted-foreground whitespace-pre-line">{svc.description}</p>
          <div className="flex items-start justify-between gap-3 rounded-xl border border-border bg-slate-50 p-4">
            <div>
              <p className="text-sm font-medium text-navy">Provider</p>
              <p className="mt-1 text-sm text-muted-foreground">{svc.providerProfile.displayName}</p>
            </div>
            <FavoriteButton targetType="APPOINTMENT_SERVICE" targetId={svc.id} label={svc.title} variant="labeled" />
          </div>
          {svc.areas && svc.areas.length>0 && svc.mode!=='ONLINE' ? <div className="rounded-xl border border-border bg-slate-50 p-4"><p className="text-sm font-medium text-navy">Service coverage</p><p className="mt-1 text-sm text-muted-foreground">In-person appointments must be inside one of these areas.</p><ul className="mt-2 space-y-1">{svc.areas.map((a,i)=>(<li key={a.id??i} className="text-sm text-muted-foreground"><span className="font-medium text-navy">{[a.label,a.city,a.district,a.division,a.country].filter(Boolean).join(' · ')||'Service area'}</span>{a.latitude!=null&&a.longitude!=null?<span className="ml-2 rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-electric-blue">{a.radiusKm?`${a.radiusKm} km radius`:'Coordinates on file'}</span>:null}</li>))}</ul></div> : legacyLabel && svc.mode!=='ONLINE' ? <div className="rounded-xl border border-border bg-slate-50 p-4"><p className="text-sm font-medium text-navy">Location</p><p className="mt-1 text-sm text-muted-foreground">{legacyLabel}</p></div> : null}
        </CardContent></Card>

        <Card><CardContent className="p-6 space-y-4">
          <div><h2 className="text-lg font-semibold text-navy">Check availability</h2><p className="mt-1 text-sm text-muted-foreground">Select a date to load available times. Booking is subject to backend validation.</p></div>
          {svc.mode==='BOTH' ? <div className="space-y-2"><label className="text-sm font-medium text-navy" htmlFor="appt-mode">Meeting mode</label><select id="appt-mode" value={effectiveMode} onChange={e=>setChosenMode(e.target.value)} className="flex h-10 w-full rounded-lg border border-border bg-white px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><option value="ONLINE">Online</option><option value="IN_PERSON">In person</option></select></div> : <p className="text-sm text-muted-foreground">Meeting mode: <span className="font-medium text-navy">{svc.mode==='IN_PERSON'?'In person':svc.mode==='ONLINE'?'Online':svc.mode}</span></p>}
          {isInPerson ? <div className="space-y-3 rounded-xl border border-border bg-slate-50 p-4"><p className="text-sm font-medium text-navy">Your location</p><p className="text-xs leading-5 text-muted-foreground">{needsCustomerLocation?'This in-person appointment is only available in the provider coverage areas. Add your city or district so we can check before booking.':'Add your city or district if you know it.'} Coordinates are matched only and not stored.</p><div className="grid gap-3 sm:grid-cols-2"><div className="space-y-2"><label className="text-sm font-medium text-navy" htmlFor="appt-city">City</label><Input id="appt-city" placeholder="e.g. Dhaka" value={customerCity} onChange={e=>setCustomerCity(e.target.value)} /></div><div className="space-y-2"><label className="text-sm font-medium text-navy" htmlFor="appt-district">District</label><Input id="appt-district" placeholder="e.g. Mirpur" value={customerDistrict} onChange={e=>setCustomerDistrict(e.target.value)} /></div></div><div className="flex flex-wrap items-center gap-2"><Button type="button" variant="outline" size="sm" disabled={geoBusy} onClick={useMyLocation}>{geoBusy?'Locating…':'Use my location'}</Button>{customerCoords?<span className="text-xs text-muted-foreground">Location set for coverage check. <button type="button" className="underline" onClick={()=>setCustomerCoords(null)}>Clear</button></span>:null}</div></div> : null}
          <div className="space-y-2"><label className="text-sm font-medium text-navy">Date</label><Input type="date" value={date} onChange={e=>{setDate(e.target.value); setSlots([]);}} /></div>
          <Button onClick={()=>void loadSlots()} disabled={!date || slotsLoading} className="w-full sm:w-auto">{slotsLoading ? "Loading..." : "Load slots"}</Button>
          {slotsLoading ? <div className="flex flex-wrap gap-2">{Array.from({length:4}).map((_,i)=><div key={i} className="h-9 w-24 animate-pulse rounded-lg bg-slate-100" />)}</div> : null}
          {!slotsLoading && slots.length > 0 ? <div className="space-y-2"><p className="text-sm font-medium text-navy">Available times</p><div className="flex flex-wrap gap-2">{slots.map(s=><Button key={s.startAt} variant="outline" size="sm" onClick={()=>void book(s.startAt)}>{s.label}</Button>)}</div></div> : null}
          {!slotsLoading && date && slots.length===0 ? <div className="rounded-xl border border-dashed border-border bg-slate-50 p-4"><p className="text-sm font-medium text-navy">No slots available for this date</p><p className="mt-1 text-sm text-muted-foreground">The provider may not have availability configured for this date, or all slots may be booked.</p></div> : null}
        </CardContent></Card>
      </div>
      </> : null}
    </div>
    <SiteFooter />
  </main>;
}
