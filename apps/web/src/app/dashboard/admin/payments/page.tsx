"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type Summary = { provider: { provider: string; configured: boolean; testMode?: boolean; platformFeeBps: number }; payments: Array<{ status: string; _count: { _all: number }; _sum: { amountCents: number | null } }>; refunds: Array<{ status: string; _count: { _all: number }; _sum: { amountCents: number | null } }>; earnings: { _count: number; _sum: { grossAmountCents: number | null; platformFeeCents: number | null; netAmountCents: number | null } }; sellerEarnings?: { _sum: { netAmountCents: number | null } }; providerEarnings?: { _sum: { netAmountCents: number | null } }; testPayments?: Array<{ status: string; _count: { _all: number }; _sum: { amountCents: number | null } }>; testEarnings?: { _count: number; _sum: { grossAmountCents: number | null; platformFeeCents: number | null; netAmountCents: number | null } }; earningReversals?: { freelancerReversedCents: number; sellerReversedCents: number; appointmentProviderReversedCents: number }; payoutLiabilities?: { outstandingCents: number; requestedCents: number; approvedCents: number; processingCents: number; paidCents: number } };
type Refund = { id: string; paymentId: string; amountCents: number; currency: string; status: string; reason: string | null; createdAt: string; requestedBy?: { name: string | null; email: string } };
type Payout = { id: string; freelancerId: string; recipientType: string; amountCents: number; currency: string; status: string; createdAt: string; reference: string | null; evidenceNote: string | null; failureReason: string | null; freelancer?: { name: string | null; email: string } };
type AdminPayment = { id: string; status: string; amountCents: number; currency: string; createdAt: string; provider: string; order?: {orderNumber:string}|null; productOrder?: {orderNumber:string}|null; appointmentBooking?: {bookingNumber:string}|null; refunds: Array<{id:string;amountCents:number;status:string}> };
type RefundDetail = { id:string; paymentId:string; amountCents:number; currency:string; status:string; reason:string|null; manualReference:string|null; evidenceNote:string|null; createdAt:string; reviewedAt:string|null; processedAt:string|null };
type AnalyticsDay = { date:string; realCount:number; realGrossCents:number; realSucceeded:number; realFailed:number; realExpired:number; testCount:number; testGrossCents:number; testSucceeded:number; testFailed:number; testExpired:number; feeCentsReal:number; feeCentsTest:number };
type Analytics = { days:number; series: AnalyticsDay[]; totals:{ real:{count:number;grossCents:number;feeCents:number;succeeded:number;failed:number;expired:number;declineRate:number|null;expiryRate:number|null}; test:{count:number;grossCents:number;feeCents:number;succeeded:number;failed:number;expired:number;declineRate:number|null;expiryRate:number|null} }; payoutAging:{ under1d:{count:number;cents:number}; d1to3:{count:number;cents:number}; d3to7:{count:number;cents:number}; over7d:{count:number;cents:number} }; stuckProcessing:{ real:{count:number;amountCents:number}; test:{count:number;amountCents:number} } };
const money=(c:number|null|undefined,cur="BDT")=>`${cur} ${(((c ?? 0))/100).toFixed(2)}`;

function StatusPill({status}:{status:string}) {
  const tone = status.includes("SUCCEEDED") || status==="PAID" || status==="COMPLETED" ? "bg-emerald-50 text-emerald-700 border-emerald-100"
    : status.includes("FAILED") || status==="REJECTED" || status==="CANCELLED" ? "bg-red-50 text-red-700 border-red-100"
    : status.includes("REFUND") || status==="PROCESSING" || status==="REQUESTED" ? "bg-amber-50 text-amber-700 border-amber-100"
    : "bg-slate-100 text-slate-600 border-slate-200";
  return <span className={`inline-flex rounded-full border px-2.5 py-1 text-[11px] font-semibold ${tone}`}>{status.replaceAll("_"," ")}</span>;
}

export default function AdminPaymentsPage() {
  const [data,setData]=useState<Summary|null>(null); const [refunds,setRefunds]=useState<Refund[]>([]); const [payouts,setPayouts]=useState<Payout[]>([]); const [payments,setPayments]=useState<AdminPayment[]>([]); const [payTotal,setPayTotal]=useState(0); const [payPage,setPayPage]=useState(1); const [payStatusFilter,setPayStatusFilter]=useState(""); const [paySourceFilter,setPaySourceFilter]=useState(""); const [paySearch,setPaySearch]=useState(""); const [payProvider,setPayProvider]=useState(""); const [payFrom,setPayFrom]=useState(""); const [payTo,setPayTo]=useState(""); const [paymentDetail,setPaymentDetail]=useState<AdminPayment|null>(null);
  const [error,setError]=useState<string|null>(null); const [busy,setBusy]=useState<string|null>(null);
  const [reason,setReason]=useState<Record<string,string>>({}); const [ref,setRef]=useState<Record<string,string>>({}); const [evidence,setEvidence]=useState<Record<string,string>>({}); const [approved,setApproved]=useState<Record<string,string>>({});
  const [chargebacks,setChargebacks]=useState<Array<{id:string;paymentId:string;provider:string;providerEventId:string|null;amountCents:number;currency:string;status:string;reason:string|null;createdAt:string;payment?:{amountCents:number;currency:string;status:string}|null}>>([]);
  const [cbForm,setCbForm]=useState({paymentId:"",amountCents:"",providerEventId:"",evidenceNote:""}); const [cbNote,setCbNote]=useState<Record<string,string>>({});
  const [refundDetail,setRefundDetail]=useState<RefundDetail|null>(null);

  async function load(){ try{
    const qs = new URLSearchParams({ page: String(payPage), pageSize: "10" });
    if(payStatusFilter) qs.set("status", payStatusFilter); if(paySourceFilter) qs.set("source", paySourceFilter); if(paySearch.trim()) qs.set("search", paySearch.trim()); if(payProvider.trim()) qs.set("provider", payProvider.trim()); if(payFrom) qs.set("from", payFrom); if(payTo) qs.set("to", payTo);
    const [sRes,rRes,pRes,payRes,cbRes]=await Promise.all([fetch("/api/payments/admin/summary",{cache:"no-store"}),fetch("/api/payments/admin/refunds",{cache:"no-store"}),fetch("/api/payouts/admin",{cache:"no-store"}),fetch(`/api/payments/admin/payments?${qs.toString()}`,{cache:"no-store"}),fetch("/api/payments/admin/chargebacks",{cache:"no-store"})]);
    const s=await sRes.json().catch(()=>null); const r=await rRes.json().catch(()=>null); const p=await pRes.json().catch(()=>null); const pay=await payRes.json().catch(()=>null); const cb=await cbRes.json().catch(()=>null);
    setChargebacks(Array.isArray(cb)?cb:[]);
    if(!sRes.ok) throw new Error((s as {message?:string}|null)?.message||"Failed to load finance summary");
    setData(s as Summary);
    setRefunds(Array.isArray(r)?r as Refund[]:[]);
    setPayouts(Array.isArray(p)?p as Payout[]:[]);
    const payObj = (pay && typeof pay === "object") ? pay as { items?: unknown; total?: number } : null;
    setPayments(Array.isArray(payObj?.items) ? (payObj!.items as AdminPayment[]) : []);
    setPayTotal(typeof payObj?.total === "number" ? payObj.total : 0);
  }catch(e){setError(e instanceof Error?e.message:"Failed to load");}}
  useEffect(()=>{void load();},[payPage]);

  async function act(key:string, url:string, body:unknown, confirmMsg?:string){ if(confirmMsg && !window.confirm(confirmMsg)) return; setBusy(key); setError(null); try{ const r=await fetch(url,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)}); const d=await r.json().catch(()=>null) as {message?:string}|null; if(!r.ok) throw new Error(d?.message||"Action failed"); await load(); if(refundDetail?.id) await viewRefund(refundDetail.id); }catch(e){setError(e instanceof Error?e.message:"Action failed");} finally{setBusy(null);} }
  const [analytics,setAnalytics]=useState<Analytics|null>(null); const [analyticsDays,setAnalyticsDays]=useState(30); const [analyticsLoading,setAnalyticsLoading]=useState(false); const [sweepMsg,setSweepMsg]=useState<string|null>(null);
  async function loadAnalytics(days:number){ setAnalyticsLoading(true); try{ const r=await fetch(`/api/payments/admin/analytics?days=${days}`,{cache:"no-store"}); const d=await r.json().catch(()=>null); if(!r.ok) throw new Error((d as {message?:string}|null)?.message||"Failed to load analytics"); setAnalytics(d as Analytics); }catch(e){ setError(e instanceof Error?e.message:"Failed to load analytics"); } finally{ setAnalyticsLoading(false); } }
  useEffect(()=>{ void loadAnalytics(analyticsDays); },[analyticsDays]);
  async function runSweep(){ if(!window.confirm("Run the expiry sweep now? Stale pending/processing checkouts older than 30 minutes will be expired (idempotent).")) return; setBusy("sweep"); setError(null); setSweepMsg(null); try{ const r=await fetch("/api/payments/admin/expire-stale",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({limit:100})}); const d=await r.json().catch(()=>null) as {expiredCount?:number;stockRestoredOrderCount?:number;scanned?:number;message?:string}|null; if(!r.ok) throw new Error(d?.message||"Expiry sweep failed"); setSweepMsg(`Sweep complete: ${d?.expiredCount ?? 0} payment(s) expired, ${d?.stockRestoredOrderCount ?? 0} order(s) cancelled with stock restored (scanned ${d?.scanned ?? 0}).`); await load(); await loadAnalytics(analyticsDays); }catch(e){ setError(e instanceof Error?e.message:"Expiry sweep failed"); } finally{ setBusy(null); } }
  async function viewRefund(id:string){ setBusy("view-"+id); setError(null); try{ const r=await fetch(`/api/payments/admin/refunds/${encodeURIComponent(id)}`,{cache:"no-store"}); const d=await r.json().catch(()=>null) as (RefundDetail & {message?:string}) | null; if(!r.ok) throw new Error(d?.message||"Failed to load refund"); setRefundDetail(d as RefundDetail); }catch(e){setError(e instanceof Error?e.message:"Failed to load refund");} finally{setBusy(null);} }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-electric-blue">Admin finance</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Payments & finance</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Backend records only. Manual payout/refund actions require evidence/reference. No fake provider/bank success.</p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 max-w-md">
          <p className="font-medium">Sensitive actions</p>
          <p className="mt-1 text-xs leading-5">Manual completions are irreversible. Confirm evidence and references before submitting.</p>
        </div>
      </div>

      {error ? <Alert variant="destructive">{error}</Alert> : null}

      {data ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Card><CardContent className="p-5"><p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Provider</p><p className="mt-2 font-semibold text-navy">{data.provider.provider}</p><p className="mt-1 text-xs text-muted-foreground">{data.provider.configured ? "Configured" : "Not configured"} · fee {data.provider.platformFeeBps} bps{data.provider.testMode ? " · STRIPE TEST MODE" : ""}</p></CardContent></Card>
          <Card><CardContent className="p-5"><p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Gross captured</p><p className="mt-2 text-2xl font-bold text-navy">{money(data.earnings._sum.grossAmountCents)}</p></CardContent></Card>
          <Card className="border-amber-300 bg-amber-50"><CardContent className="p-5"><p className="text-xs font-bold uppercase tracking-[0.14em] text-amber-800">Test-mode earnings (excluded above)</p><p className="mt-2 text-sm font-bold text-amber-900">{money(data.testEarnings?._sum.grossAmountCents)} gross · {money(data.testEarnings?._sum.platformFeeCents)} fees · {money(data.testEarnings?._sum.netAmountCents)} net</p><p className="mt-1 text-xs text-amber-800">Stripe test payments only — never in payout liabilities or real reporting totals.</p></CardContent></Card>
          <Card><CardContent className="p-5"><p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Platform fees</p><p className="mt-2 text-2xl font-bold text-navy">{money(data.earnings._sum.platformFeeCents)}</p></CardContent></Card>
          <Card><CardContent className="p-5"><p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Net earnings (freelancer)</p><p className="mt-2 text-2xl font-bold text-navy">{money(data.earnings._sum.netAmountCents)}</p></CardContent></Card>
          <Card><CardContent className="p-5"><p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Seller / provider net</p><p className="mt-2 text-lg font-bold text-navy">{money(data.sellerEarnings?._sum.netAmountCents)} / {money(data.providerEarnings?._sum.netAmountCents)}</p></CardContent></Card>
          <Card><CardContent className="p-5"><p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Earning reversals (F/S/P)</p><p className="mt-2 text-sm font-bold text-navy">{money(data.earningReversals?.freelancerReversedCents)} / {money(data.earningReversals?.sellerReversedCents)} / {money(data.earningReversals?.appointmentProviderReversedCents)}</p></CardContent></Card>
          <Card className="sm:col-span-2"><CardContent className="p-5"><p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Payout liability (outstanding)</p><p className="mt-2 text-2xl font-bold text-navy">{money(data.payoutLiabilities?.outstandingCents)}</p><p className="mt-1 text-xs text-muted-foreground">Paid: {money(data.payoutLiabilities?.paidCents)} · Requested/Approved/Processing: {money(data.payoutLiabilities?.requestedCents)} / {money(data.payoutLiabilities?.approvedCents)} / {money(data.payoutLiabilities?.processingCents)}</p></CardContent></Card>
        </div>
      ) : <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{Array.from({length:4}).map((_,i)=><div key={i} className="h-28 animate-pulse rounded-2xl border bg-card" />)}</div>}

      <Card>
        <CardHeader><div className="flex flex-wrap items-start justify-between gap-3"><div><CardTitle as="h2" className="text-lg">Financial analytics</CardTitle><CardDescription>Daily real vs test-mode series, payout aging and stuck-checkout visibility. Test money is always reported separately. Rates: decline = FAILED ÷ (SUCCEEDED + FAILED); expiry = EXPIRED ÷ (SUCCEEDED + EXPIRED).</CardDescription></div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1"><label className="text-xs font-medium text-muted-foreground" htmlFor="analytics-days">Window</label><select id="analytics-days" className="h-10 rounded-lg border border-border bg-white px-3 text-sm" value={analyticsDays} onChange={e=>setAnalyticsDays(Number(e.target.value))}><option value={7}>7 days</option><option value={30}>30 days</option><option value={90}>90 days</option></select></div>
          <Button size="sm" variant="outline" disabled={busy==="sweep"} onClick={()=>void runSweep()}>{busy==="sweep"?"Sweeping...":"Run expiry sweep"}</Button>
        </div></div></CardHeader>
        <CardContent className="space-y-4">
          {sweepMsg ? <Alert variant="success">{sweepMsg}</Alert> : null}
          {analyticsLoading ? <div className="h-24 animate-pulse rounded-2xl border bg-card motion-reduce:animate-none" /> : analytics ? <>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-xl border border-border p-4"><p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Real gross ({analytics.days}d)</p><p className="mt-2 text-lg font-bold text-navy">{money(analytics.totals.real.grossCents)}</p><p className="mt-1 text-xs text-muted-foreground">{analytics.totals.real.count} payments · fees {money(analytics.totals.real.feeCents)}</p></div>
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-4"><p className="text-xs font-bold uppercase tracking-[0.14em] text-amber-800">Test gross ({analytics.days}d)</p><p className="mt-2 text-lg font-bold text-amber-900">{money(analytics.totals.test.grossCents)}</p><p className="mt-1 text-xs text-amber-800">{analytics.totals.test.count} payments · fees {money(analytics.totals.test.feeCents)} · excluded from real totals</p></div>
              <div className="rounded-xl border border-border p-4"><p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Decline / expiry rates (real)</p><p className="mt-2 text-lg font-bold text-navy">{analytics.totals.real.declineRate===null?"—":`${(analytics.totals.real.declineRate*100).toFixed(1)}%`} / {analytics.totals.real.expiryRate===null?"—":`${(analytics.totals.real.expiryRate*100).toFixed(1)}%`}</p><p className="mt-1 text-xs text-muted-foreground">Test: {analytics.totals.test.declineRate===null?"—":`${(analytics.totals.test.declineRate*100).toFixed(1)}%`} / {analytics.totals.test.expiryRate===null?"—":`${(analytics.totals.test.expiryRate*100).toFixed(1)}%`}</p></div>
              <div className="rounded-xl border border-border p-4"><p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Stuck PROCESSING (&gt;30m)</p><p className="mt-2 text-lg font-bold text-navy">{analytics.stuckProcessing.real.count} real</p><p className="mt-1 text-xs text-muted-foreground">{money(analytics.stuckProcessing.real.amountCents)} real · {analytics.stuckProcessing.test.count} test — run the sweep to expire</p></div>
            </div>
            <div className="rounded-xl border border-border p-4">
              <p className="text-sm font-semibold text-navy">Outstanding payout aging</p>
              <p className="mt-1 text-xs text-muted-foreground">&lt;1d: {analytics.payoutAging.under1d.count} ({money(analytics.payoutAging.under1d.cents)}) · 1–3d: {analytics.payoutAging.d1to3.count} ({money(analytics.payoutAging.d1to3.cents)}) · 3–7d: {analytics.payoutAging.d3to7.count} ({money(analytics.payoutAging.d3to7.cents)}) · &gt;7d: {analytics.payoutAging.over7d.count} ({money(analytics.payoutAging.over7d.cents)})</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead><tr className="border-b border-border text-left text-xs uppercase tracking-[0.12em] text-muted-foreground"><th className="py-2 pr-4 font-semibold">Day (UTC)</th><th className="py-2 pr-4 font-semibold">Real gross</th><th className="py-2 pr-4 font-semibold">Real fees</th><th className="py-2 pr-4 font-semibold">Test gross</th><th className="py-2 pr-4 font-semibold">Test fees</th><th className="py-2 font-semibold">Real payments</th></tr></thead>
                <tbody>{[...analytics.series].reverse().map(d=>(
                  <tr key={d.date} className="border-b border-border/70 last:border-0"><td className="py-2 pr-4 font-mono text-xs">{d.date}</td><td className="py-2 pr-4">{money(d.realGrossCents)}</td><td className="py-2 pr-4">{money(d.feeCentsReal)}</td><td className="py-2 pr-4">{money(d.testGrossCents)}</td><td className="py-2 pr-4">{money(d.feeCentsTest)}</td><td className="py-2">{d.realCount}</td></tr>
                ))}</tbody>
              </table>
            </div>
          </> : <p className="text-sm text-muted-foreground">Analytics unavailable.</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle as="h2" className="text-lg">Refund queue</CardTitle><CardDescription>Manual completion is irreversible and requires reference + evidence.</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          {refunds.length===0?<div className="rounded-xl border border-dashed border-border bg-slate-50 p-8 text-center text-sm text-muted-foreground">No refunds.</div>:refunds.map(r=>(
            <div key={r.id} className="rounded-xl border border-border p-4 space-y-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div><div className="flex flex-wrap items-center gap-2"><p className="text-sm font-semibold text-navy">{money(r.amountCents,r.currency)}</p><StatusPill status={r.status} /></div><p className="mt-1 text-xs text-muted-foreground">Refund {r.id.slice(0,8)} · Payment {r.paymentId.slice(0,8)} · {r.reason ?? "No reason"}</p></div>
                <Button size="sm" variant="outline" disabled={busy==="view-"+r.id} onClick={()=>void viewRefund(r.id)}>View</Button>
              </div>
              {(r.status==="REQUESTED"||r.status==="PROCESSING") ? <div className="grid gap-3 border-t border-border pt-3 lg:grid-cols-[1fr_1fr_1fr_1fr_auto_auto] lg:items-end">
                <div className="space-y-1"><label htmlFor={`refund-reason-${r.id}`} className="text-xs font-medium text-muted-foreground">Reason / note</label><Input id={`refund-reason-${r.id}`} placeholder="Reason / note" value={reason[r.id]??""} onChange={e=>setReason(s=>({...s,[r.id]:e.target.value}))} /></div>
                <div className="space-y-1"><label htmlFor={`refund-reference-${r.id}`} className="text-xs font-medium text-muted-foreground">Manual reference</label><Input id={`refund-reference-${r.id}`} placeholder="Manual reference" value={ref[r.id]??""} onChange={e=>setRef(s=>({...s,[r.id]:e.target.value}))} /></div>
                <div className="space-y-1"><label htmlFor={`refund-evidence-${r.id}`} className="text-xs font-medium text-muted-foreground">Evidence note</label><Input id={`refund-evidence-${r.id}`} placeholder="Evidence note" value={evidence[r.id]??""} onChange={e=>setEvidence(s=>({...s,[r.id]:e.target.value}))} /></div>
                <div className="space-y-1"><label htmlFor={`refund-approved-amount-${r.id}`} className="text-xs font-medium text-muted-foreground">Approved amount (minor units, after-start refunds)</label><Input id={`refund-approved-amount-${r.id}`} placeholder={String(r.amountCents)} value={approved[r.id]??""} onChange={e=>setApproved(s=>({...s,[r.id]:e.target.value}))} /></div>
                <Button size="sm" variant="outline" disabled={busy===r.id+"rej"} onClick={()=>void act(r.id+"rej",`/api/payments/admin/refunds/${encodeURIComponent(r.id)}/reject`,{reason:reason[r.id]||"Rejected"},"Reject this refund?")}>Reject</Button>
                <Button size="sm" disabled={busy===r.id+"ok"} onClick={()=>void act(r.id+"ok",`/api/payments/admin/refunds/${encodeURIComponent(r.id)}/complete-manual`,{manualReference:ref[r.id]||"",evidenceNote:evidence[r.id]||"",reason:reason[r.id]||undefined,approvedAmountCents:approved[r.id]?Number(approved[r.id]):undefined},"Mark this refund as manually completed? This is irreversible.")}>Mark manual complete</Button>
              </div> : null}
            </div>
          ))}
          {refundDetail ? <div className="rounded-xl border border-border bg-slate-50 p-4 space-y-2"><div className="flex items-center justify-between gap-3"><h3 className="font-semibold text-navy">Refund detail</h3><Button size="sm" variant="outline" onClick={()=>setRefundDetail(null)}>Close</Button></div>
            <p className="text-sm text-muted-foreground">ID: <span className="font-mono text-xs text-foreground">{refundDetail.id}</span> · Status: <span className="font-medium text-foreground">{refundDetail.status}</span></p>
            <p className="text-sm text-muted-foreground">Payment: <span className="font-mono text-xs text-foreground">{refundDetail.paymentId}</span> · Amount: <span className="font-medium text-foreground">{money(refundDetail.amountCents, refundDetail.currency)}</span></p>
            <p className="text-xs text-muted-foreground">Requested: {new Date(refundDetail.createdAt).toLocaleString()}{refundDetail.reviewedAt ? ` · Reviewed: ${new Date(refundDetail.reviewedAt).toLocaleString()}` : ""}{refundDetail.processedAt ? ` · Processed: ${new Date(refundDetail.processedAt).toLocaleString()}` : ""}</p>
            <p className="text-xs text-muted-foreground">Evidence/reference: {refundDetail.manualReference ? "reference present" : "no reference"} · {refundDetail.evidenceNote ? "evidence present" : "no evidence"}</p>
          </div> : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle as="h2" className="text-lg">Chargebacks</CardTitle><CardDescription>Record provider chargebacks manually (no gateway API is called). Open cases freeze the affected earning until resolved. Payee-lost resolutions debit + reverse the earning once, capped by any completed refunds.</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-3 lg:grid-cols-[1fr_1fr_1fr_1fr_auto] lg:items-end">
            <div className="space-y-1"><label htmlFor="cb-payment-id" className="text-xs font-medium text-muted-foreground">Payment ID</label><Input id="cb-payment-id" placeholder="Payment UUID" value={cbForm.paymentId} onChange={e=>setCbForm({...cbForm,paymentId:e.target.value})} /></div>
            <div className="space-y-1"><label htmlFor="cb-amount" className="text-xs font-medium text-muted-foreground">Amount (minor units)</label><Input id="cb-amount" placeholder="e.g. 50000" value={cbForm.amountCents} onChange={e=>setCbForm({...cbForm,amountCents:e.target.value})} /></div>
            <div className="space-y-1"><label htmlFor="cb-provider-event" className="text-xs font-medium text-muted-foreground">Provider event ID (optional)</label><Input id="cb-provider-event" placeholder="Provider event" value={cbForm.providerEventId} onChange={e=>setCbForm({...cbForm,providerEventId:e.target.value})} /></div>
            <div className="space-y-1"><label htmlFor="cb-evidence-note" className="text-xs font-medium text-muted-foreground">Evidence note</label><Input id="cb-evidence-note" placeholder="Evidence note" value={cbForm.evidenceNote} onChange={e=>setCbForm({...cbForm,evidenceNote:e.target.value})} /></div>
            <Button size="sm" disabled={busy==="cb-create" || !cbForm.paymentId.trim() || !cbForm.amountCents} onClick={()=>void act("cb-create","/api/payments/admin/chargebacks",{paymentId:cbForm.paymentId.trim(),amountCents:Number(cbForm.amountCents),providerEventId:cbForm.providerEventId.trim()||undefined,evidenceNote:cbForm.evidenceNote||undefined},"Record this chargeback? The affected earning will be frozen while it is unresolved.")}>Record chargeback</Button>
          </div>
          {chargebacks.length===0?<div className="rounded-xl border border-dashed border-border bg-slate-50 p-8 text-center text-sm text-muted-foreground">No chargebacks.</div>:chargebacks.map(c=>(
            <div key={c.id} className="rounded-xl border border-border p-4 space-y-3">
              <div><div className="flex flex-wrap items-center gap-2"><p className="text-sm font-semibold text-navy">{money(c.amountCents,c.currency)}</p><StatusPill status={c.status} /></div><p className="mt-1 text-xs text-muted-foreground">Chargeback {c.id.slice(0,8)} · Payment {c.paymentId.slice(0,8)} · {c.provider}{c.providerEventId?` · Event ${c.providerEventId}`:""}{c.reason?` · ${c.reason}`:""}</p></div>
              {(c.status==="OPEN"||c.status==="UNDER_REVIEW") ? <div className="flex flex-wrap items-end gap-2 border-t border-border pt-3">
                <div className="space-y-1 flex-1 min-w-52"><label htmlFor={`cb-resolution-note-${c.id}`} className="text-xs font-medium text-muted-foreground">Resolution note / evidence</label><Input id={`cb-resolution-note-${c.id}`} placeholder="Resolution note (required)" value={cbNote[c.id]??""} onChange={e=>setCbNote(s=>({...s,[c.id]:e.target.value}))} /></div>
                <Button size="sm" variant="outline" disabled={busy===c.id+"review"} onClick={()=>void act(c.id+"review",`/api/payments/admin/chargebacks/${encodeURIComponent(c.id)}/resolve`,{outcome:"UNDER_REVIEW",resolutionNote:cbNote[c.id]||undefined})}>Under review</Button>
                <Button size="sm" disabled={busy===c.id+"won"} onClick={()=>void act(c.id+"won",`/api/payments/admin/chargebacks/${encodeURIComponent(c.id)}/resolve`,{outcome:"PAYEE_WON",resolutionNote:cbNote[c.id]||undefined},"Resolve in favor of the payee? The freeze will lift with no accounting effect.")}>Payee won</Button>
                <Button size="sm" variant="outline" disabled={busy===c.id+"lost"} onClick={()=>void act(c.id+"lost",`/api/payments/admin/chargebacks/${encodeURIComponent(c.id)}/resolve`,{outcome:"PAYEE_LOST",resolutionNote:cbNote[c.id]||undefined},"Resolve against the payee? This records a debit and earning reversal and is irreversible.")}>Payee lost</Button>
                <Button size="sm" variant="outline" disabled={busy===c.id+"dup"} onClick={()=>void act(c.id+"dup",`/api/payments/admin/chargebacks/${encodeURIComponent(c.id)}/resolve`,{outcome:"DUPLICATE",resolutionNote:cbNote[c.id]||undefined},"Close as duplicate?")}>Duplicate</Button>
                <Button size="sm" variant="outline" disabled={busy===c.id+"inv"} onClick={()=>void act(c.id+"inv",`/api/payments/admin/chargebacks/${encodeURIComponent(c.id)}/resolve`,{outcome:"INVALID",resolutionNote:cbNote[c.id]||undefined},"Close as invalid?")}>Invalid</Button>
              </div> : null}
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle as="h2" className="text-lg">Payout queue</CardTitle><CardDescription>Approve/processing/paid/failed actions are audited. Mark paid is irreversible and requires reference + evidence.</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          {payouts.length===0?<div className="rounded-xl border border-dashed border-border bg-slate-50 p-8 text-center text-sm text-muted-foreground">No payouts.</div>:payouts.map(p=>(
            <div key={p.id} className="rounded-xl border border-border p-4 space-y-3">
              <div><div className="flex flex-wrap items-center gap-2"><p className="text-sm font-semibold text-navy">{money(p.amountCents,p.currency)}</p><StatusPill status={p.status} /><span className="text-xs text-muted-foreground">{p.recipientType}</span></div><p className="mt-1 text-xs text-muted-foreground">Payout {p.id.slice(0,8)} · Payee {p.freelancer?.name ?? p.freelancerId.slice(0,8)}{p.failureReason?` · ${p.failureReason}`:""}</p></div>
              <div className="grid gap-3 border-t border-border pt-3 lg:grid-cols-3">
                <div className="space-y-1"><label htmlFor={`payout-reason-${p.id}`} className="text-xs font-medium text-muted-foreground">Reason / note</label><Input id={`payout-reason-${p.id}`} placeholder="Reason / note" value={reason[p.id]??""} onChange={e=>setReason(s=>({...s,[p.id]:e.target.value}))} /></div>
                <div className="space-y-1"><label htmlFor={`payout-reference-${p.id}`} className="text-xs font-medium text-muted-foreground">Reference</label><Input id={`payout-reference-${p.id}`} placeholder="Reference" value={ref[p.id]??""} onChange={e=>setRef(s=>({...s,[p.id]:e.target.value}))} /></div>
                <div className="space-y-1"><label htmlFor={`payout-evidence-${p.id}`} className="text-xs font-medium text-muted-foreground">Evidence note (for paid)</label><Input id={`payout-evidence-${p.id}`} placeholder="Evidence note" value={evidence[p.id]??""} onChange={e=>setEvidence(s=>({...s,[p.id]:e.target.value}))} /></div>
              </div>
              <div className="flex flex-wrap gap-2">
                {p.status==="REQUESTED" ? <><Button size="sm" variant="outline" disabled={busy===p.id+"a"} onClick={()=>void act(p.id+"a",`/api/payouts/admin/${encodeURIComponent(p.id)}/approve`,{reason:reason[p.id]},"Approve this payout?")}>Approve</Button><Button size="sm" variant="outline" disabled={busy===p.id+"r"} onClick={()=>void act(p.id+"r",`/api/payouts/admin/${encodeURIComponent(p.id)}/reject`,{reason:reason[p.id]||"Rejected"},"Reject this payout?")}>Reject</Button></> : null}
                {p.status==="APPROVED" ? <Button size="sm" variant="outline" disabled={busy===p.id+"p"} onClick={()=>void act(p.id+"p",`/api/payouts/admin/${encodeURIComponent(p.id)}/processing`,{reference:ref[p.id]},"Mark payout as processing?")}>Mark processing</Button> : null}
                {(p.status==="APPROVED"||p.status==="PROCESSING") ? <><Button size="sm" disabled={busy===p.id+"paid"} onClick={()=>void act(p.id+"paid",`/api/payouts/admin/${encodeURIComponent(p.id)}/paid`,{reference:ref[p.id]||"",evidenceNote:evidence[p.id]||"",reason:reason[p.id]},"Mark payout as PAID? Evidence/reference required. This is irreversible.")}>Mark paid (manual)</Button><Button size="sm" variant="outline" disabled={busy===p.id+"f"} onClick={()=>void act(p.id+"f",`/api/payouts/admin/${encodeURIComponent(p.id)}/failed`,{reason:reason[p.id]||"Failed"},"Mark payout as failed?")}>Mark failed</Button></> : null}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle as="h2" className="text-lg">Payments</CardTitle><CardDescription>Filter and inspect payment records.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4 items-end">
            <div className="space-y-1"><label htmlFor="payment-search" className="text-xs font-medium text-muted-foreground">Search</label><Input id="payment-search" placeholder="Ref/order/booking" value={paySearch} onChange={e=>setPaySearch(e.target.value)} /></div>
            <div className="space-y-1"><label htmlFor="payment-provider" className="text-xs font-medium text-muted-foreground">Provider</label><Input id="payment-provider" placeholder="e.g. sslcommerz" value={payProvider} onChange={e=>setPayProvider(e.target.value)} /></div>
            <div className="space-y-1"><label htmlFor="payment-from" className="text-xs font-medium text-muted-foreground">From</label><Input id="payment-from" type="date" value={payFrom} onChange={e=>setPayFrom(e.target.value)} /></div>
            <div className="space-y-1"><label htmlFor="payment-to" className="text-xs font-medium text-muted-foreground">To</label><Input id="payment-to" type="date" value={payTo} onChange={e=>setPayTo(e.target.value)} /></div>
            <div className="space-y-1"><label htmlFor="payment-status-filter" className="text-xs font-medium text-muted-foreground">Status</label><select id="payment-status-filter" className="h-10 w-full rounded-lg border border-border bg-white px-3 text-sm" value={payStatusFilter} onChange={e=>setPayStatusFilter(e.target.value)}><option value="">All statuses</option>{["INITIATED","PROCESSING","SUCCEEDED","FAILED","CANCELLED","REFUNDED","PARTIALLY_REFUNDED"].map(v=><option key={v} value={v}>{v}</option>)}</select></div>
            <div className="space-y-1"><label htmlFor="payment-source-filter" className="text-xs font-medium text-muted-foreground">Source</label><select id="payment-source-filter" className="h-10 w-full rounded-lg border border-border bg-white px-3 text-sm" value={paySourceFilter} onChange={e=>setPaySourceFilter(e.target.value)}><option value="">All sources</option><option value="ORDER">ORDER</option><option value="PRODUCT_ORDER">PRODUCT_ORDER</option><option value="APPOINTMENT_BOOKING">APPOINTMENT_BOOKING</option></select></div>
            <div className="sm:col-span-2 xl:col-span-2"><Button variant="outline" onClick={()=>{setPayPage(1); void load();}}>Apply filters</Button></div>
          </div>

          {paymentDetail ? <div className="rounded-xl border border-border bg-slate-50 p-4 space-y-2"><div className="flex items-center justify-between gap-3"><h3 className="font-semibold text-navy">Payment detail</h3><Button size="sm" variant="outline" onClick={()=>setPaymentDetail(null)}>Close</Button></div><div className="flex flex-wrap items-center gap-2"><p className="text-sm font-medium text-navy">{money(paymentDetail.amountCents,paymentDetail.currency)}</p><StatusPill status={paymentDetail.status} /></div><p className="text-xs text-muted-foreground">ID: <span className="font-mono text-foreground">{paymentDetail.id}</span></p><p className="text-xs text-muted-foreground">Source: {paymentDetail.order?.orderNumber ?? paymentDetail.productOrder?.orderNumber ?? paymentDetail.appointmentBooking?.bookingNumber ?? "Unknown"} · Provider: {paymentDetail.provider}</p><p className="text-xs text-muted-foreground">Created: {new Date(paymentDetail.createdAt).toLocaleString()}</p><p className="text-xs text-muted-foreground">Refunds: {paymentDetail.refunds?.length ? paymentDetail.refunds.map(r=>`${money(r.amountCents,paymentDetail.currency)} (${r.status})`).join(", ") : "None"}</p>{["SUCCEEDED","PARTIALLY_REFUNDED","REFUNDED"].includes(paymentDetail.status) ? <div><Button size="sm" variant="outline" asChild><Link href={`/dashboard/invoices/${paymentDetail.id}`}>View invoice</Link></Button></div> : null}</div> : null}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead><tr className="border-b border-border text-left text-xs uppercase tracking-[0.12em] text-muted-foreground"><th className="py-3 pr-4 font-semibold">Payment</th><th className="py-3 pr-4 font-semibold">Source</th><th className="py-3 pr-4 font-semibold">Provider</th><th className="py-3 pr-4 font-semibold">Created</th><th className="py-3 pr-4 font-semibold">Status</th><th className="py-3 text-right font-semibold">Action</th></tr></thead>
              <tbody>
                {payments.length===0 ? <tr><td colSpan={6} className="py-10 text-center text-sm text-muted-foreground">No payments found.</td></tr> : payments.map(p=>(
                  <tr key={p.id} className="border-b border-border/70 align-top last:border-0">
                    <td className="py-4 pr-4"><p className="font-medium text-navy">{money(p.amountCents,p.currency)}</p><p className="mt-1 text-xs text-muted-foreground font-mono">{p.id.slice(0,8)}</p>{p.refunds?.length ? <p className="mt-1 text-xs text-amber-700">Refunds: {p.refunds.map(r=>r.status).join(", ")}</p> : null}</td>
                    <td className="py-4 pr-4 text-muted-foreground">{p.order?.orderNumber ?? p.productOrder?.orderNumber ?? p.appointmentBooking?.bookingNumber ?? "Unknown"}</td>
                    <td className="py-4 pr-4 text-muted-foreground">{p.provider}</td>
                    <td className="py-4 pr-4 text-muted-foreground">{new Date(p.createdAt).toLocaleString()}</td>
                    <td className="py-4 pr-4"><StatusPill status={p.status} /></td>
                    <td className="py-4 text-right"><div className="flex justify-end gap-2"><Button size="sm" variant="outline" onClick={()=>setPaymentDetail(p)}>View</Button>{["SUCCEEDED","PARTIALLY_REFUNDED","REFUNDED"].includes(p.status) ? <Button size="sm" variant="outline" asChild><Link href={`/dashboard/invoices/${p.id}`}>Invoice</Link></Button> : null}</div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
            <Button size="sm" variant="outline" disabled={payPage<=1} onClick={()=>setPayPage(p=>Math.max(1,p-1))}>Previous</Button>
            <span className="text-sm text-muted-foreground">Page {payPage} / {Math.max(1, Math.ceil(payTotal/10))} ({payTotal} total)</span>
            <Button size="sm" variant="outline" disabled={payPage>=Math.max(1,Math.ceil(payTotal/10))} onClick={()=>setPayPage(p=>p+1)}>Next</Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
