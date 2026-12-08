"use client";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
type Earning = { id: string; grossAmountCents: number; platformFeeCents: number; netAmountCents: number; currency: string; createdAt: string; order: { id: string; orderNumber: string }; reversedCents?: number; reversalStatus?: "NONE"|"PARTIAL"|"FULL"; reversalCount?: number };
type Summary = { items: Earning[]; totals: { count: number; grossAmountCents: number; platformFeeCents: number; netAmountCents: number }; platformFeeBps: number };
type Balance = { recipientType: string; currency: string; totalEarnedCents: number; reversedCents?: number; reservedCents: number; availableCents: number };
type Payout = { id: string; amountCents: number; currency: string; status: string; createdAt: string; reference: string | null; failureReason: string | null };
const money=(c:number,cur:string)=>`${cur} ${(c/100).toFixed(2)}`;
export default function FreelancerEarningsPage(){
  const [data,setData]=useState<Summary|null>(null); const [bal,setBal]=useState<Balance|null>(null); const [payouts,setPayouts]=useState<Payout[]>([]);
  const [amount,setAmount]=useState(""); const [idem,setIdem]=useState(""); const [error,setError]=useState<string|null>(null); const [busy,setBusy]=useState(false);
  async function load(){ try{
    const [eRes,bRes,pRes]=await Promise.all([fetch("/api/payments/earnings/me",{cache:"no-store"}),fetch("/api/payouts/balance?recipientType=FREELANCER&currency=BDT",{cache:"no-store"}),fetch("/api/payouts/me",{cache:"no-store"})]);
    const e=await eRes.json(); const b=await bRes.json(); const p=await pRes.json();
    if(!eRes.ok) throw new Error((e as {message?:string}).message||"Failed to load earnings");
    if(!bRes.ok) throw new Error((b as {message?:string}).message||"Failed to load balance");
    if(!pRes.ok) throw new Error((p as {message?:string}).message||"Failed to load payouts");
    setData(e as Summary); setBal(b as Balance); setPayouts(Array.isArray(p)?p as Payout[]:[]);
  }catch(e){setError(e instanceof Error?e.message:"Failed to load");}}
  useEffect(()=>{void load();},[]);
  async function requestPayout(){ const cents=Number(amount); if(!Number.isInteger(cents)||cents<=0){setError("Enter amount in minor units"); return;} if(!idem.trim()){setError("Idempotency key required"); return;} setBusy(true); setError(null); try{ const r=await fetch("/api/payouts/request",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({recipientType:"FREELANCER",amountCents:cents,currency:"BDT",idempotencyKey:idem.trim()})}); const d=await r.json().catch(()=>null) as {message?:string}|null; if(!r.ok) throw new Error(d?.message||"Payout request failed"); setAmount(""); setIdem(""); await load(); }catch(e){setError(e instanceof Error?e.message:"Failed");} finally{setBusy(false);} }
  async function cancel(id:string){ setBusy(true); setError(null); try{ const r=await fetch(`/api/payouts/${encodeURIComponent(id)}/cancel`,{method:"POST"}); const d=await r.json().catch(()=>null) as {message?:string}|null; if(!r.ok) throw new Error(d?.message||"Cancel failed"); await load(); }catch(e){setError(e instanceof Error?e.message:"Failed");} finally{setBusy(false);} }
  const cur=data?.items[0]?.currency ?? bal?.currency ?? "BDT";
  return <div className="space-y-6"><div><p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Finance</p><h1 className="text-navy mt-2 text-3xl font-bold tracking-tight">Earnings</h1><p className="text-muted-foreground mt-2 text-sm">Backend-calculated earnings and payout balance.</p></div>
  {error?<Alert variant="destructive">{error}</Alert>:null}
  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
    <Card><CardContent className="p-5"><p className="text-xs text-muted-foreground">Gross</p><p className="text-navy mt-1 text-2xl font-bold">{money(data?.totals.grossAmountCents ?? 0,cur)}</p></CardContent></Card>
    <Card><CardContent className="p-5"><p className="text-xs text-muted-foreground">Net earned</p><p className="text-navy mt-1 text-2xl font-bold">{money(data?.totals.netAmountCents ?? 0,cur)}</p></CardContent></Card>
    <Card><CardContent className="p-5"><p className="text-xs text-muted-foreground">Available</p><p className="text-navy mt-1 text-2xl font-bold">{money(bal?.availableCents ?? 0,cur)}</p></CardContent></Card>
    <Card><CardContent className="p-5"><p className="text-xs text-muted-foreground">Reserved/paid payouts</p><p className="text-navy mt-1 text-2xl font-bold">{money(bal?.reservedCents ?? 0,cur)}</p></CardContent></Card>
  </div>
  <Card><CardContent className="p-5 space-y-3"><h2 className="font-semibold text-navy">Request payout (FREELANCER)</h2><div className="flex flex-wrap gap-2 items-end"><div><label className="text-xs text-muted-foreground">Amount (minor units)</label><Input value={amount} onChange={e=>setAmount(e.target.value)} className="w-40" /></div><div><label className="text-xs text-muted-foreground">Idempotency key</label><Input value={idem} onChange={e=>setIdem(e.target.value)} className="w-56" /></div><Button disabled={busy} onClick={()=>void requestPayout()}>Request payout</Button></div><p className="text-xs text-muted-foreground">Available: {money(bal?.availableCents ?? 0,cur)}. No automatic bank transfer.</p></CardContent></Card>
  <div className="space-y-3"><h2 className="text-navy text-xl font-semibold">Payout history</h2>{payouts.map(p=><Card key={p.id}><CardContent className="p-4 flex items-center justify-between gap-4"><div><p className="text-sm font-medium text-navy">{money(p.amountCents,p.currency)} · {p.status}</p><p className="text-xs text-muted-foreground">{new Date(p.createdAt).toLocaleString()} {p.reference?`· Ref ${p.reference}`:""} {p.failureReason?`· ${p.failureReason}`:""}</p></div>{p.status==="REQUESTED"?<Button size="sm" variant="outline" disabled={busy} onClick={()=>void cancel(p.id)}>Cancel</Button>:null}</CardContent></Card>)}{payouts.length===0?<p className="text-sm text-muted-foreground">No payouts.</p>:null}</div>
  <div className="space-y-3"><h2 className="text-navy text-xl font-semibold">Earnings history</h2>{data?.items.map(it=>{ const rev=it.reversedCents ?? 0; const remaining=it.netAmountCents - rev; return <Card key={it.id}><CardContent className="p-4 flex items-center justify-between gap-4"><div><p className="text-sm font-medium text-navy">Order {it.order.orderNumber}</p><p className="text-xs text-muted-foreground">{new Date(it.createdAt).toLocaleString()}</p><p className="text-xs text-muted-foreground">Reversal: {it.reversalStatus ?? "NONE"} {rev>0?`· ${money(rev,it.currency)} (${it.reversalCount ?? 0})` : ""} · Remaining net {money(remaining,it.currency)}</p></div><div className="text-right text-sm"><p className="font-semibold text-navy">{money(it.netAmountCents,it.currency)}</p><p className="text-xs text-muted-foreground">Gross {money(it.grossAmountCents,it.currency)} · Fee {money(it.platformFeeCents,it.currency)}</p></div></CardContent></Card>;})}{(!data||data.items.length===0)?<p className="text-sm text-muted-foreground">No earnings.</p>:null}</div>
  </div>;
}