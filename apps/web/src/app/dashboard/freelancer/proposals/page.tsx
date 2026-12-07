"use client";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type Proposal = { id: string; status: string; proposedAmountCents: number; coverLetter: string; project: { title: string; status: string } };
export default function FreelancerProposalsPage() {
  const [items,setItems]=useState<Proposal[]>([]); const [error,setError]=useState<string|null>(null);
  const load = async ()=>{ try { const res = await fetch("/api/proposals/me",{cache:"no-store"}); const d = await res.json(); if(!res.ok) throw new Error((d as {message?:string})?.message ?? "Failed"); setItems((d as Proposal[]) ?? []);} catch(e){ setError(e instanceof Error?e.message:"Failed"); } };
  useEffect(()=>{ void load(); },[]);
  const withdraw = async (id:string)=>{ setError(null); const res = await fetch(`/api/proposals/${id}/withdraw`,{method:"POST"}); const d = await res.json().catch(()=>null); if(!res.ok){ setError((d as {message?:string}|null)?.message ?? "Failed"); return;} await load(); };
  return <div className="space-y-6"><div><p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Freelancer</p><h1 className="text-navy mt-2 text-3xl font-bold tracking-tight">My Proposals</h1></div>{error ? <Alert variant="destructive">{error}</Alert> : null}
    <div className="space-y-3">{items.map((p)=>(<Card key={p.id}><CardContent className="p-5 flex justify-between gap-4"><div><p className="font-semibold text-navy">{p.project.title}</p><p className="text-xs text-muted-foreground mt-1">Proposal {p.status} · Project {p.project.status} · {p.proposedAmountCents}</p><p className="text-sm mt-2">{p.coverLetter}</p></div>{(p.status==="PENDING"||p.status==="SHORTLISTED") ? <Button size="sm" variant="outline" onClick={()=>void withdraw(p.id)}>Withdraw</Button> : null}</CardContent></Card>))}{items.length===0 ? <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">No proposals yet.</CardContent></Card> : null}</div></div>;
}
