"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type Project = { id: string; title: string; status: string; budgetMinCents: number; budgetMaxCents: number; currency: string; _count?: { proposals: number } };
function money(cents:number,currency:string){ try{return new Intl.NumberFormat("en-BD",{style:"currency",currency,maximumFractionDigits:0}).format(cents/100);}catch{return `${currency} ${Math.round(cents/100)}`;} }
export default function ClientProjectsPage() {
  const [items, setItems] = useState<Project[]>([]); const [error, setError] = useState<string | null>(null); const [loading,setLoading]=useState(true);
  const load = async () => { setLoading(true); try { const res = await fetch("/api/projects/me/owner", { cache: "no-store" }); const d = await res.json(); if(!res.ok) throw new Error((d as {message?:string})?.message ?? "Failed"); setItems((d as Project[]) ?? []);} catch(e){ setError(e instanceof Error?e.message:"Failed"); } finally{setLoading(false);} };
  useEffect(()=>{ void load(); },[]);
  return <div className="space-y-6"><div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><p className="text-sm font-semibold uppercase tracking-[0.18em] text-electric-blue">Client</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">My projects</h1><p className="mt-2 text-sm leading-6 text-muted-foreground">Manage projects and review proposals.</p></div><Button asChild><Link href="/dashboard/client/projects/new">New project</Link></Button></div>
    {error ? <Alert variant="destructive">{error}</Alert> : null}
    {loading ? <p className="text-sm text-muted-foreground">Loading projects...</p> : null}
    <div className="space-y-3">{items.map((p)=>(<Card key={p.id}><CardContent className="p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-semibold text-navy">{p.title}</p><p className="mt-1 text-sm text-muted-foreground">{p.status} · {money(p.budgetMinCents,p.currency)}-{money(p.budgetMaxCents,p.currency)} · proposals: {p._count?.proposals ?? 0}</p></div><Button size="sm" variant="outline" asChild><Link href={`/dashboard/client/projects/${p.id}`}>Manage</Link></Button></CardContent></Card>))}{!loading && items.length===0 ? <Card><CardContent className="py-12 text-center text-sm text-muted-foreground">No projects yet.</CardContent></Card> : null}</div></div>;
}
