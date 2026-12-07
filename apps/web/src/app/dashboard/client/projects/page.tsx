"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type Project = { id: string; title: string; status: string; budgetMinCents: number; budgetMaxCents: number; currency: string; _count?: { proposals: number } };
export default function ClientProjectsPage() {
  const [items, setItems] = useState<Project[]>([]); const [error, setError] = useState<string | null>(null);
  const load = async () => { try { const res = await fetch("/api/projects/me/owner", { cache: "no-store" }); const d = await res.json(); if(!res.ok) throw new Error((d as {message?:string})?.message ?? "Failed"); setItems((d as Project[]) ?? []);} catch(e){ setError(e instanceof Error?e.message:"Failed"); } };
  useEffect(()=>{ void load(); },[]);
  return <div className="space-y-6"><div className="flex items-center justify-between gap-4"><div><p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Client</p><h1 className="text-navy mt-2 text-3xl font-bold tracking-tight">My Projects</h1></div><Button asChild><Link href="/dashboard/client/projects/new">New project</Link></Button></div>
    {error ? <Alert variant="destructive">{error}</Alert> : null}
    <div className="space-y-3">{items.map((p)=>(<Card key={p.id}><CardContent className="p-5 flex justify-between gap-4"><div><p className="text-navy font-semibold">{p.title}</p><p className="text-xs text-muted-foreground mt-1">{p.status} · {p.budgetMinCents}-{p.budgetMaxCents} {p.currency} · proposals: {p._count?.proposals ?? 0}</p></div><Button size="sm" variant="outline" asChild><Link href={`/dashboard/client/projects/${p.id}`}>Manage</Link></Button></CardContent></Card>))}{items.length===0 ? <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">No projects yet.</CardContent></Card> : null}</div></div>;
}
