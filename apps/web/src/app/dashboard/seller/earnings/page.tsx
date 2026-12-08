"use client";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
type Balance = { recipientType: string; currency: string; totalEarnedCents: number; reversedCents?: number; reservedCents: number; availableCents: number };
type Payout = { id: string; amountCents: number; currency: string; status: string; createdAt: string; reference: string | null; failureReason: string | null; recipientType: string };
type Earning = { id: string; grossAmountCents: number; platformFeeCents: number; netAmountCents: number; currency: string; createdAt: string; productOrder: { id: string; orderNumber: string; status: string } };
const money=(c:number,cur:string)=>`${cur} ${(c/100).toFixed(2)}`;
export default function SellerEarningsPage(){
  const recipientType = "SELLER" as const;
  const [bal,setBal]=useState<Balance|null>(null); const [payouts,setPayouts]=useState<Payout[]>([]); const [earnings,setEarnings]=useState<Earning[]>([]);
  const [amount,setAmount]=useState(""); const [idem,setIdem]=useState(""); const [error,setError]=useState<string|null>(null); const [busy,setBusy]=useState(false);
  async function load(){ try{
    const [bRes,pRes,eRes]=await Promise.all([fetch(`/api/payouts/balance?recipientType=${recipientType}&currency=BDT`,{cache:"no-store"}),fetch("/api/payouts/me",{cache:"no-store"}),fetch("/api/payments/seller-earnings/me?page=1&pageSize=20",{cache:"no-store"})]);
    const b=await bRes.json(); const p=await pRes.json(); const e=await eRes.json();
    if(!bRes.ok) throw new Error((b as {message?:string}).message||"Failed to load balance");
    if(!pRes.ok) throw new Error((p as {message?:string}).message||"Failed to load payouts");
    setBal(b as Balance); setPayouts((Array.isArray(p)?p as Payout[]:[]).filter(x=>x.recipientType===recipientType));
    if(eRes.ok) setEarnings(((e as {items?:Earning[]}).items) ?? []);
  }catch(e){setError(e instanceof Error?e.message:"Failed to load");}}
  useEffect(()=>{void load();},[]);
  async function requestPayout(){ const cents=Number(amount); if(!Number.isInteger(cents)||cents<=0){setError("Enter amount in minor units"); return;} if(!idem.trim()){setError("Idempotency key required"); return;} setBusy(true); setError(null); try{ const r=await fetch("/api/payouts/request",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({recipientType,amountCents:cents,currency:"BDT",idempotencyKey:idem.trim()})}); const d=await r.json().catch(()=>null) as {message?:string}|null; if(!r.ok) throw new Error(d?.message||"Payout request failed"); setAmount(""); setIdem(""); await load(); }catch(e){setError(e instanceof Error?e.message:"Failed");} finally{setBusy(false);} }
  async function cancel(id:string){ setBusy(true); setError(null); try{ const r=await fetch(`/api/payouts/${encodeURIComponent(id)}/cancel`,{method:"POST"}); const d=await r.json().catch(()=>null) as {message?:string}|null; if(!r.ok) throw new Error(d?.message||"Cancel failed"); await load(); }catch(e){setError(e instanceof Error?e.message:"Failed");} finally{setBusy(false);} }
  const cur=bal?.currency ?? "BDT";
  return <div className="space-y-6"><div><p className="text-sm font-semibold uppercase tracking-[0.18em] text-electric-blue">Finance</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">Seller Earnings</h1><p className="mt-2 text-sm leading-6 text-muted-foreground">Backend-calculated earnings/balance and manual payout requests. No automatic bank transfer.</p></div>
  {error?<Alert variant="destructive">{error}</Alert>:null}
  <div className="grid gap-4 sm:grid-cols-3"><Card><CardContent className="p-5"><p className="text-xs text-muted-foreground">Total earned (net)</p><p className="mt-1 text-2xl font-bold text-navy">{money(bal?.totalEarnedCents ?? 0,cur)}</p></CardContent></Card><Card><CardContent className="p-5"><p className="text-xs text-muted-foreground">Available</p><p className="mt-1 text-2xl font-bold text-navy">{money(bal?.availableCents ?? 0,cur)}</p></CardContent></Card><Card><CardContent className="p-5"><p className="text-xs text-muted-foreground">Reserved/paid</p><p className="mt-1 text-2xl font-bold text-navy">{money(bal?.reservedCents ?? 0,cur)}</p></CardContent></Card></div>
  <Card><CardContent className="p-6 space-y-4"><div><h2 className="text-lg font-semibold text-navy">Request payout (SELLER)</h2><p className="mt-1 text-sm text-muted-foreground">Available: {money(bal?.availableCents ?? 0,cur)}</p></div><div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end"><div className="space-y-1"><label className="text-xs text-muted-foreground">Amount (minor units)</label><Input value={amount} onChange={e=>setAmount(e.target.value)} className="sm:w-40" /></div><div className="space-y-1"><label className="text-xs text-muted-foreground">Idempotency key</label><Input value={idem} onChange={e=>setIdem(e.target.value)} className="sm:w-56" /></div><Button disabled={busy} onClick={()=>void requestPayout()}>Request payout</Button></div></CardContent></Card>
  <div className="space-y-3"><h2 className="text-xl font-semibold text-navy">Earnings history</h2>{earnings.map(it=><Card key={it.id}><CardContent className="p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-sm font-medium text-navy">{`Product order ${it.productOrder.orderNumber}`}</p><p className="mt-1 text-xs text-muted-foreground">{new Date(it.createdAt).toLocaleString()}</p></div><div className="sm:text-right text-sm"><p className="font-semibold text-navy">{money(it.netAmountCents,it.currency)}</p><p className="text-xs text-muted-foreground">Gross {money(it.grossAmountCents,it.currency)} · Fee {money(it.platformFeeCents,it.currency)}</p></div></CardContent></Card>)}{earnings.length===0?<p className="text-sm text-muted-foreground">No earnings.</p>:null}</div>
  <div className="space-y-3"><h2 className="text-xl font-semibold text-navy">Payout history</h2>{payouts.map(p=><Card key={p.id}><CardContent className="p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-sm font-medium text-navy">{money(p.amountCents,p.currency)} · {p.status}</p><p className="mt-1 text-xs text-muted-foreground">{new Date(p.createdAt).toLocaleString()} {p.reference?`· Ref ${p.reference}`:""} {p.failureReason?`· ${p.failureReason}`:""}</p></div>{p.status==="REQUESTED"?<Button size="sm" variant="outline" disabled={busy} onClick={()=>void cancel(p.id)}>Cancel</Button>:null}</CardContent></Card>)}{payouts.length===0?<p className="text-sm text-muted-foreground">No payouts.</p>:null}</div>
  </div>;
}
