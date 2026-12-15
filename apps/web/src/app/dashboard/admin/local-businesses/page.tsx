"use client";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type B={id:string;name:string;status:string;isVerified:boolean;district:string|null;ownerId:string};


export default function AdminLocalBusinesses(){
  const [items,setItems]=useState<B[]>([]); const [err,setErr]=useState<string|null>(null); const [loading,setLoading]=useState(true); const [busyId,setBusyId]=useState<string|null>(null);
  const load=async()=>{ setLoading(true); try{const r=await fetch('/api/admin/local-businesses',{cache:'no-store'}); const d=await r.json().catch(()=>null); if(!r.ok) throw new Error((d as {message?:string}|null)?.message ?? 'Failed to load businesses'); setItems((Array.isArray(d)?d:[]) as B[]);}catch(e){setErr(e instanceof Error?e.message:'Failed to load businesses');} finally{setLoading(false);} };
  useEffect(()=>{void load();},[]);
  const act=async(id:string,action:string)=>{ setBusyId(id+action); setErr(null); try { const r=await fetch(`/api/admin/local-businesses/${id}/${action}`,{method:'POST',headers:{'content-type':'application/json'},body:'{}'}); if(!r.ok){const d=await r.json().catch(()=>null); throw new Error((d as {message?:string}|null)?.message ?? 'Action failed'); } await load(); } catch(e){ setErr(e instanceof Error?e.message:'Action failed'); } finally { setBusyId(null); } };
  return <div className="space-y-6">
    <div>
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Admin</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Local business moderation</h1>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Approve, reject, or suspend local business listings. Actions apply to real records.</p>
    </div>
    {err?<Alert variant="destructive">{err}</Alert>:null}
    {loading?<div className="space-y-3">{Array.from({length:3}).map((_,i)=><Skeleton key={i} className="h-24 rounded-2xl border border-border" />)}</div>:null}
    {!loading ? <div className="space-y-3">{items.map(b=><Card key={b.id}><CardContent className="p-5 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-semibold text-navy">{b.name}</p>
          <StatusBadge status={b.status} />
          {b.isVerified ? <StatusBadge status="VERIFIED">Verified</StatusBadge> : null}
        </div>
        <p className="mt-1 text-sm text-muted-foreground">{b.district || "No district"} </p>
        <p className="mt-1 text-xs text-muted-foreground font-mono break-all">Owner: {b.ownerId}</p>
      </div>
      <div className="flex flex-wrap gap-2 shrink-0">
        <Button size="sm" disabled={busyId===b.id+"approve"} onClick={()=>void act(b.id,'approve')}>Approve</Button>
        <Button size="sm" variant="outline" disabled={busyId===b.id+"reject"} onClick={()=>void act(b.id,'reject')}>Reject</Button>
        <Button size="sm" variant="outline" disabled={busyId===b.id+"suspend"} onClick={()=>void act(b.id,'suspend')}>Suspend</Button>
      </div>
    </CardContent></Card>)}{items.length===0?<Card><CardContent className="py-14 text-center"><p className="font-semibold text-navy">No businesses found</p><p className="mt-2 text-sm text-muted-foreground">Local business submissions will appear here.</p></CardContent></Card>:null}</div> : null}
  </div>;
}
