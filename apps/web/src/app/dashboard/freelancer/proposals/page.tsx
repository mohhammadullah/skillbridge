"use client";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type Proposal = { id: string; status: string; proposedAmountCents: number; coverLetter: string; project: { title: string; status: string } };
function money(cents:number){ return new Intl.NumberFormat("en-BD",{style:"currency",currency:"BDT",maximumFractionDigits:0}).format(cents/100); }
export default function FreelancerProposalsPage() {
  const [items,setItems]=useState<Proposal[]>([]); const [error,setError]=useState<string|null>(null); const [loading,setLoading]=useState(true);
  const load = async ()=>{ setLoading(true); try { const res = await fetch("/api/proposals/me",{cache:"no-store"}); const d = await res.json(); if(!res.ok) throw new Error((d as {message?:string})?.message ?? "Failed"); setItems((d as Proposal[]) ?? []);} catch(e){ setError(e instanceof Error?e.message:"Failed"); } finally{setLoading(false);} };
  useEffect(()=>{ void load(); },[]);
  const withdraw = async (id:string)=>{ setError(null); const res = await fetch(`/api/proposals/${id}/withdraw`,{method:"POST"}); const d = await res.json().catch(()=>null); if(!res.ok){ setError((d as {message?:string}|null)?.message ?? "Failed"); return;} await load(); };
  return <div className="space-y-6"><div><p className="text-sm font-semibold uppercase tracking-[0.18em] text-electric-blue">Freelancer</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">My proposals</h1><p className="mt-2 text-sm leading-6 text-muted-foreground">Track and manage proposals you submitted to projects.</p></div>{error ? <Alert variant="destructive">{error}</Alert> : null}{loading ? <p className="text-sm text-muted-foreground">Loading proposals...</p> : null}
    <div className="space-y-3">{items.map((p)=>(<Card key={p.id}><CardContent className="p-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><div><p className="font-semibold text-navy">{p.project.title}</p><p className="mt-1 text-xs text-muted-foreground">Proposal {p.status} · Project {p.project.status} · {money(p.proposedAmountCents)}</p><p className="mt-2 text-sm text-muted-foreground whitespace-pre-line">{p.coverLetter}</p></div>{(p.status==="PENDING"||p.status==="SHORTLISTED") ? <Button size="sm" variant="outline" onClick={()=>void withdraw(p.id)}>Withdraw</Button> : null}</CardContent></Card>))}{!loading && items.length===0 ? <Card><CardContent className="py-12 text-center text-sm text-muted-foreground">No proposals yet.</CardContent></Card> : null}</div></div>;
}
