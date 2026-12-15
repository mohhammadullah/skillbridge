"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type Project = { id: string; title: string; status: string; budgetMinCents: number; budgetMaxCents: number; currency: string; _count?: { proposals: number } };
function money(cents:number,currency:string){ try{return new Intl.NumberFormat("en-BD",{style:"currency",currency,maximumFractionDigits:0}).format(cents/100);}catch{return `${currency} ${Math.round(cents/100)}`;} }
function tone(s:string){ if(s==="OPEN"||s==="ACTIVE") return "bg-emerald-50 text-emerald-700 border-emerald-100"; if(s==="CANCELLED"||s==="CLOSED") return "bg-muted text-muted-foreground border-border"; return "bg-amber-50 text-amber-700 border-amber-100"; }
export default function ClientProjectsPage() {
  const [items, setItems] = useState<Project[]>([]); const [error, setError] = useState<string | null>(null); const [loading,setLoading]=useState(true);
  const load = async () => { setLoading(true); try { const res = await fetch("/api/projects/me/owner", { cache: "no-store" }); const d = await res.json().catch(()=>null); if(!res.ok) throw new Error((d as {message?:string}|null)?.message ?? "Failed to load projects"); setItems(Array.isArray(d)?(d as Project[]):[]);} catch(e){ setError(e instanceof Error?e.message:"Failed to load projects"); } finally{setLoading(false);} };
  useEffect(()=>{ void load(); },[]);
  return <div className="space-y-6"><div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Client</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">My projects</h1><p className="mt-2 text-sm leading-6 text-muted-foreground">Manage projects and review proposals.</p></div><div className="flex items-center gap-3"><div className="rounded-xl border border-border bg-card px-4 py-3 text-sm"><span className="text-muted-foreground">Total: </span><span className="font-semibold text-navy">{items.length}</span></div><Button asChild><Link href="/dashboard/client/projects/new">New project</Link></Button></div></div>
    {error ? <Alert variant="destructive">{error}</Alert> : null}
    {loading ? <div className="space-y-3">{Array.from({length:3}).map((_,i)=><Skeleton key={i} className="h-24 rounded-2xl border border-border" />)}</div> : null}
    {!loading && items.length===0 ? <Card><CardContent className="py-14 text-center"><p className="font-semibold text-navy">No projects yet</p><p className="mt-2 text-sm text-muted-foreground">Create a project to start receiving proposals.</p><div className="mt-5"><Button asChild><Link href="/dashboard/client/projects/new">Create project</Link></Button></div></CardContent></Card> : null}
    {!loading ? <div className="space-y-3">{items.map((p)=>(<Card key={p.id}><CardContent className="p-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-navy">{p.title}</p><span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${tone(p.status)}`}>{p.status.replaceAll("_"," ")}</span></div><p className="mt-2 text-sm text-muted-foreground">{money(p.budgetMinCents,p.currency)} - {money(p.budgetMaxCents,p.currency)} · Proposals: {p._count?.proposals ?? 0}</p></div><Button size="sm" variant="outline" asChild><Link href={`/dashboard/client/projects/${p.id}`}>Manage</Link></Button></CardContent></Card>))}</div> : null}</div>;
}
