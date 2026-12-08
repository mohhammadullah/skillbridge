"use client";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type Summary = { provider: { provider: string; configured: boolean; platformFeeBps: number }; payments: Array<{ status: string; _count: { _all: number }; _sum: { amountCents: number | null } }>; refunds: Array<{ status: string; _count: { _all: number }; _sum: { amountCents: number | null } }>; earnings: { _count: number; _sum: { grossAmountCents: number | null; platformFeeCents: number | null; netAmountCents: number | null } }; sellerEarnings?: { _sum: { netAmountCents: number | null } }; providerEarnings?: { _sum: { netAmountCents: number | null } }; earningReversals?: { freelancerReversedCents: number; sellerReversedCents: number; appointmentProviderReversedCents: number }; payoutLiabilities?: { outstandingCents: number; requestedCents: number; approvedCents: number; processingCents: number; paidCents: number } };
type Refund = { id: string; paymentId: string; amountCents: number; currency: string; status: string; reason: string | null; createdAt: string; requestedBy?: { name: string | null; email: string } };
type Payout = { id: string; freelancerId: string; recipientType: string; amountCents: number; currency: string; status: string; createdAt: string; reference: string | null; evidenceNote: string | null; failureReason: string | null; freelancer?: { name: string | null; email: string } };
type AdminPayment = { id: string; status: string; amountCents: number; currency: string; createdAt: string; provider: string; order?: {orderNumber:string}|null; productOrder?: {orderNumber:string}|null; appointmentBooking?: {bookingNumber:string}|null; refunds: Array<{id:string;amountCents:number;status:string}> };
const money=(c:number|null|undefined,cur="BDT")=>`${cur} ${(((c ?? 0))/100).toFixed(2)}`;

export default function AdminPaymentsPage() {
  const [data,setData]=useState<Summary|null>(null); const [refunds,setRefunds]=useState<Refund[]>([]); const [payouts,setPayouts]=useState<Payout[]>([]); const [payments,setPayments]=useState<AdminPayment[]>([]); const [payTotal,setPayTotal]=useState(0); const [payPage,setPayPage]=useState(1); const [payStatusFilter,setPayStatusFilter]=useState(""); const [paySourceFilter,setPaySourceFilter]=useState(""); const [paySearch,setPaySearch]=useState(""); const [payProvider,setPayProvider]=useState(""); const [payFrom,setPayFrom]=useState(""); const [payTo,setPayTo]=useState(""); const [paymentDetail,setPaymentDetail]=useState<AdminPayment|null>(null);
  const [error,setError]=useState<string|null>(null); const [busy,setBusy]=useState<string|null>(null);
  const [reason,setReason]=useState<Record<string,string>>({}); const [ref,setRef]=useState<Record<string,string>>({}); const [evidence,setEvidence]=useState<Record<string,string>>({});
  type RefundDetail = { id:string; paymentId:string; amountCents:number; currency:string; status:string; reason:string|null; manualReference:string|null; evidenceNote:string|null; createdAt:string; reviewedAt:string|null; processedAt:string|null };
  const [refundDetail,setRefundDetail]=useState<RefundDetail|null>(null);

  async function load(){ try{
    const qs = new URLSearchParams({ page: String(payPage), pageSize: "10" });
    if(payStatusFilter) qs.set("status", payStatusFilter); if(paySourceFilter) qs.set("source", paySourceFilter); if(paySearch.trim()) qs.set("search", paySearch.trim()); if(payProvider.trim()) qs.set("provider", payProvider.trim()); if(payFrom) qs.set("from", payFrom); if(payTo) qs.set("to", payTo);
    const [sRes,rRes,pRes,payRes]=await Promise.all([fetch("/api/payments/admin/summary",{cache:"no-store"}),fetch("/api/payments/admin/refunds",{cache:"no-store"}),fetch("/api/payouts/admin",{cache:"no-store"}),fetch(`/api/payments/admin/payments?${qs.toString()}`,{cache:"no-store"})]);
    const s=await sRes.json(); const r=await rRes.json(); const p=await pRes.json(); const pay=await payRes.json().catch(()=>null);
    if(!sRes.ok) throw new Error((s as {message?:string}).message||"Failed to load finance summary");
    setData(s as Summary);
    setRefunds(Array.isArray(r)?r as Refund[]:[]);
    setPayouts(Array.isArray(p)?p as Payout[]:[]);
    const payObj = (pay && typeof pay === "object") ? pay as { items?: unknown; total?: number } : null;
    setPayments(Array.isArray(payObj?.items) ? (payObj!.items as AdminPayment[]) : []);
    setPayTotal(typeof payObj?.total === "number" ? payObj.total : 0);
  }catch(e){setError(e instanceof Error?e.message:"Failed to load");}}
  useEffect(()=>{void load();},[payPage]);

  async function act(key:string, url:string, body:unknown, confirmMsg?:string){ if(confirmMsg && !window.confirm(confirmMsg)) return; setBusy(key); setError(null); try{ const r=await fetch(url,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)}); const d=await r.json().catch(()=>null) as {message?:string}|null; if(!r.ok) throw new Error(d?.message||"Action failed"); await load(); if(refundDetail?.id) await viewRefund(refundDetail.id); }catch(e){setError(e instanceof Error?e.message:"Action failed");} finally{setBusy(null);} }
  async function viewRefund(id:string){ setBusy("view-"+id); setError(null); try{ const r=await fetch(`/api/payments/admin/refunds/${encodeURIComponent(id)}`,{cache:"no-store"}); const d=await r.json().catch(()=>null) as (RefundDetail & {message?:string}) | null; if(!r.ok) throw new Error(d?.message||"Failed to load refund"); setRefundDetail(d as RefundDetail); }catch(e){setError(e instanceof Error?e.message:"Failed to load refund");} finally{setBusy(null);} }

  return (
    <div className="space-y-6">
      <div><p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Admin finance</p><h1 className="text-navy mt-2 text-3xl font-bold tracking-tight">Finance Overview</h1><p className="text-muted-foreground mt-2 text-sm">Backend records only. Manual payout/refund actions require evidence/reference. No fake provider/bank success.</p></div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {data ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Card><CardContent className="p-5"><p className="text-xs text-muted-foreground">Provider</p><p className="text-navy mt-1 font-semibold">{data.provider.provider}</p><p className="text-xs text-muted-foreground mt-1">{data.provider.configured ? "Configured" : "Not configured"} · fee {data.provider.platformFeeBps} bps</p></CardContent></Card>
          <Card><CardContent className="p-5"><p className="text-xs text-muted-foreground">Gross captured</p><p className="text-navy mt-1 text-2xl font-bold">{money(data.earnings._sum.grossAmountCents)}</p></CardContent></Card>
          <Card><CardContent className="p-5"><p className="text-xs text-muted-foreground">Platform fees</p><p className="text-navy mt-1 text-2xl font-bold">{money(data.earnings._sum.platformFeeCents)}</p></CardContent></Card>
          <Card><CardContent className="p-5"><p className="text-xs text-muted-foreground">Net earnings (freelancer)</p><p className="text-navy mt-1 text-2xl font-bold">{money(data.earnings._sum.netAmountCents)}</p></CardContent></Card>
          <Card><CardContent className="p-5"><p className="text-xs text-muted-foreground">Seller / Provider net</p><p className="text-navy mt-1 text-lg font-bold">{money(data.sellerEarnings?._sum.netAmountCents)} / {money(data.providerEarnings?._sum.netAmountCents)}</p></CardContent></Card>
          <Card><CardContent className="p-5"><p className="text-xs text-muted-foreground">Earning reversals (F/S/P)</p><p className="text-navy mt-1 text-sm font-bold">{money(data.earningReversals?.freelancerReversedCents)} / {money(data.earningReversals?.sellerReversedCents)} / {money(data.earningReversals?.appointmentProviderReversedCents)}</p></CardContent></Card>
          <Card><CardContent className="p-5"><p className="text-xs text-muted-foreground">Payout liability (outstanding)</p><p className="text-navy mt-1 text-2xl font-bold">{money(data.payoutLiabilities?.outstandingCents)}</p><p className="text-xs text-muted-foreground mt-1">Paid: {money(data.payoutLiabilities?.paidCents)} · Req/Appr/Proc: {money(data.payoutLiabilities?.requestedCents)}/{money(data.payoutLiabilities?.approvedCents)}/{money(data.payoutLiabilities?.processingCents)}</p></CardContent></Card>
        </div>
      ) : <p className="text-sm text-muted-foreground">Loading...</p>}

      <div className="space-y-3"><h2 className="text-navy text-xl font-semibold">Refund queue</h2>
        {refunds.length===0?<p className="text-sm text-muted-foreground">No refunds.</p>:refunds.map(r=>(
          <Card key={r.id}><CardContent className="p-4 space-y-2"><div className="flex items-center justify-between gap-4"><div><p className="text-sm font-medium text-navy">{money(r.amountCents,r.currency)} · {r.status}</p><p className="text-xs text-muted-foreground">Refund {r.id.slice(0,8)} · Payment {r.paymentId.slice(0,8)} · {r.reason ?? "No reason"}</p></div><Button size="sm" variant="outline" disabled={busy==="view-"+r.id} onClick={()=>void viewRefund(r.id)}>View</Button></div>
            {(r.status==="REQUESTED"||r.status==="PROCESSING") ? <div className="flex flex-wrap gap-2 items-end"><Input placeholder="Reason / note" value={reason[r.id]??""} onChange={e=>setReason(s=>({...s,[r.id]:e.target.value}))} className="w-48" /><Input placeholder="Manual reference" value={ref[r.id]??""} onChange={e=>setRef(s=>({...s,[r.id]:e.target.value}))} className="w-48" /><Input placeholder="Evidence note" value={evidence[r.id]??""} onChange={e=>setEvidence(s=>({...s,[r.id]:e.target.value}))} className="w-56" />
              <Button size="sm" variant="outline" disabled={busy===r.id+"rej"} onClick={()=>void act(r.id+"rej",`/api/payments/admin/refunds/${encodeURIComponent(r.id)}/reject`,{reason:reason[r.id]||"Rejected"},"Reject this refund?")}>Reject</Button>
              <Button size="sm" disabled={busy===r.id+"ok"} onClick={()=>void act(r.id+"ok",`/api/payments/admin/refunds/${encodeURIComponent(r.id)}/complete-manual`,{manualReference:ref[r.id]||"",evidenceNote:evidence[r.id]||"",reason:reason[r.id]||undefined},"Mark this refund as manually completed? This is irreversible.")}>Mark manual complete</Button>
            </div> : null}
          </CardContent></Card>
        ))}
      </div>

      {refundDetail ? <Card><CardContent className="p-5 space-y-2"><div className="flex items-center justify-between"><h2 className="text-navy text-lg font-semibold">Refund detail</h2><Button size="sm" variant="outline" onClick={()=>setRefundDetail(null)}>Close</Button></div>
        <p className="text-sm">ID: {refundDetail.id} · Status: {refundDetail.status}</p>
        <p className="text-sm">Payment: {refundDetail.paymentId} · Amount: {money(refundDetail.amountCents, refundDetail.currency)}</p>
        <p className="text-xs text-muted-foreground">Requested: {new Date(refundDetail.createdAt).toLocaleString()} {refundDetail.reviewedAt ? `· Reviewed: ${new Date(refundDetail.reviewedAt).toLocaleString()}` : ""} {refundDetail.processedAt ? `· Processed: ${new Date(refundDetail.processedAt).toLocaleString()}` : ""}</p>
        <p className="text-xs text-muted-foreground">Evidence/reference: {refundDetail.manualReference ? "reference present" : "no reference"} · {refundDetail.evidenceNote ? "evidence present" : "no evidence"}</p>
      </CardContent></Card> : null}

      <div className="space-y-3"><h2 className="text-navy text-xl font-semibold">Payout queue</h2>
        {payouts.length===0?<p className="text-sm text-muted-foreground">No payouts.</p>:payouts.map(p=>(
          <Card key={p.id}><CardContent className="p-4 space-y-2"><div className="flex items-center justify-between gap-4"><div><p className="text-sm font-medium text-navy">{money(p.amountCents,p.currency)} · {p.status} · {p.recipientType}</p><p className="text-xs text-muted-foreground">Payout {p.id.slice(0,8)} · Payee {p.freelancer?.name ?? p.freelancerId.slice(0,8)} {p.failureReason?`· ${p.failureReason}`:""}</p></div></div>
            <div className="flex flex-wrap gap-2 items-end">
              <Input placeholder="Reason / note" value={reason[p.id]??""} onChange={e=>setReason(s=>({...s,[p.id]:e.target.value}))} className="w-44" />
              <Input placeholder="Reference" value={ref[p.id]??""} onChange={e=>setRef(s=>({...s,[p.id]:e.target.value}))} className="w-44" />
              <Input placeholder="Evidence note (for paid)" value={evidence[p.id]??""} onChange={e=>setEvidence(s=>({...s,[p.id]:e.target.value}))} className="w-52" />
              {p.status==="REQUESTED" ? <><Button size="sm" variant="outline" disabled={busy===p.id+"a"} onClick={()=>void act(p.id+"a",`/api/payouts/admin/${encodeURIComponent(p.id)}/approve`,{reason:reason[p.id]},"Approve this payout?")}>Approve</Button><Button size="sm" variant="outline" disabled={busy===p.id+"r"} onClick={()=>void act(p.id+"r",`/api/payouts/admin/${encodeURIComponent(p.id)}/reject`,{reason:reason[p.id]||"Rejected"},"Reject this payout?")}>Reject</Button></> : null}
              {p.status==="APPROVED" ? <Button size="sm" variant="outline" disabled={busy===p.id+"p"} onClick={()=>void act(p.id+"p",`/api/payouts/admin/${encodeURIComponent(p.id)}/processing`,{reference:ref[p.id]},"Mark payout as processing?")}>Mark processing</Button> : null}
              {(p.status==="APPROVED"||p.status==="PROCESSING") ? <><Button size="sm" disabled={busy===p.id+"paid"} onClick={()=>void act(p.id+"paid",`/api/payouts/admin/${encodeURIComponent(p.id)}/paid`,{reference:ref[p.id]||"",evidenceNote:evidence[p.id]||"",reason:reason[p.id]},"Mark payout as PAID? Evidence/reference required. This is irreversible.")}>Mark paid (manual)</Button><Button size="sm" variant="outline" disabled={busy===p.id+"f"} onClick={()=>void act(p.id+"f",`/api/payouts/admin/${encodeURIComponent(p.id)}/failed`,{reason:reason[p.id]||"Failed"},"Mark payout as failed?")}>Mark failed</Button></> : null}
            </div>
          </CardContent></Card>
        ))}
      </div>

      <div className="space-y-3"><h2 className="text-navy text-xl font-semibold">Payments</h2>
        <div className="flex flex-wrap gap-2 items-end"><Input placeholder="Search ref/order/booking" value={paySearch} onChange={e=>setPaySearch(e.target.value)} className="w-56" /><Input placeholder="Provider (e.g. sslcommerz)" value={payProvider} onChange={e=>setPayProvider(e.target.value)} className="w-44" /><Input type="date" value={payFrom} onChange={e=>setPayFrom(e.target.value)} className="w-40" /><Input type="date" value={payTo} onChange={e=>setPayTo(e.target.value)} className="w-40" /><select className="h-10 rounded-md border px-2 text-sm" value={payStatusFilter} onChange={e=>setPayStatusFilter(e.target.value)}><option value="">All statuses</option>{["INITIATED","PROCESSING","SUCCEEDED","FAILED","CANCELLED","REFUNDED","PARTIALLY_REFUNDED"].map(v=><option key={v} value={v}>{v}</option>)}</select><select className="h-10 rounded-md border px-2 text-sm" value={paySourceFilter} onChange={e=>setPaySourceFilter(e.target.value)}><option value="">All sources</option><option value="ORDER">ORDER</option><option value="PRODUCT_ORDER">PRODUCT_ORDER</option><option value="APPOINTMENT_BOOKING">APPOINTMENT_BOOKING</option></select><Button variant="outline" onClick={()=>{setPayPage(1); void load();}}>Apply</Button></div>
        {paymentDetail ? <Card><CardContent className="p-5 space-y-2"><div className="flex items-center justify-between"><h3 className="text-navy font-semibold">Payment detail</h3><Button size="sm" variant="outline" onClick={()=>setPaymentDetail(null)}>Close</Button></div><p className="text-sm">{money(paymentDetail.amountCents,paymentDetail.currency)} · {paymentDetail.status}</p><p className="text-xs text-muted-foreground">ID: {paymentDetail.id}</p><p className="text-xs text-muted-foreground">Source: {paymentDetail.order?.orderNumber ?? paymentDetail.productOrder?.orderNumber ?? paymentDetail.appointmentBooking?.bookingNumber ?? "Unknown"} · Provider: {paymentDetail.provider}</p><p className="text-xs text-muted-foreground">Created: {new Date(paymentDetail.createdAt).toLocaleString()}</p><p className="text-xs text-muted-foreground">Refunds: {paymentDetail.refunds?.length ? paymentDetail.refunds.map(r=>`${money(r.amountCents,paymentDetail.currency)} (${r.status})`).join(", ") : "None"}</p></CardContent></Card> : null}
        {payments.length===0?<p className="text-sm text-muted-foreground">No payments.</p>:payments.map(p=>(
          <Card key={p.id}><CardContent className="p-4 flex items-center justify-between gap-4"><div><p className="text-sm font-medium text-navy">{money(p.amountCents,p.currency)} · {p.status}</p><p className="text-xs text-muted-foreground">{p.order?.orderNumber ?? p.productOrder?.orderNumber ?? p.appointmentBooking?.bookingNumber ?? p.id.slice(0,8)} · {p.provider} · {new Date(p.createdAt).toLocaleString()}</p>{p.refunds?.length ? <p className="text-xs text-amber-700">Refunds: {p.refunds.map(r=>r.status).join(", ")}</p> : null}</div><Button size="sm" variant="outline" onClick={()=>setPaymentDetail(p)}>View</Button></CardContent></Card>
        ))}
        <div className="flex items-center gap-2"><Button size="sm" variant="outline" disabled={payPage<=1} onClick={()=>setPayPage(p=>Math.max(1,p-1))}>Prev</Button><span className="text-xs text-muted-foreground">Page {payPage} / {Math.max(1, Math.ceil(payTotal/10))} ({payTotal} total)</span><Button size="sm" variant="outline" disabled={payPage>=Math.max(1,Math.ceil(payTotal/10))} onClick={()=>setPayPage(p=>p+1)}>Next</Button></div>
      </div>
    </div>
  );
}