"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type Project = { id: string; title: string; description: string; budgetType: string; budgetMinCents: number; budgetMaxCents: number; currency: string; status: string; requiredSkills: string[]; owner: { name: string | null } };
export default function ProjectsPage() {
  const [items, setItems] = useState<Project[]>([]); const [q, setQ] = useState(""); const [error, setError] = useState<string | null>(null);
  const load = async () => { try { const res = await fetch(`/api/projects?q=${encodeURIComponent(q)}`, { cache: "no-store" }); const d = await res.json(); if (!res.ok) throw new Error((d as {message?:string})?.message ?? "Failed"); setItems(((d as {items?:Project[]}).items) ?? []); } catch(e){ setError(e instanceof Error?e.message:"Failed"); } };
  useEffect(() => { void load(); }, []);
  return <main className="mx-auto max-w-5xl px-4 py-10 space-y-6"><div><p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Marketplace</p><h1 className="text-navy mt-2 text-3xl font-bold tracking-tight">Projects</h1><p className="text-muted-foreground mt-2 text-sm">Browse published client projects. No fake data.</p></div>
    <div className="flex gap-2"><Input value={q} onChange={(e)=>setQ(e.target.value)} placeholder="Search projects" /><Button onClick={()=>void load()}>Search</Button></div>
    {error ? <Alert variant="destructive">{error}</Alert> : null}
    <div className="space-y-3">{items.map((p)=>(<Card key={p.id}><CardContent className="p-5 flex justify-between gap-4"><div><p className="text-navy font-semibold">{p.title}</p><p className="text-xs text-muted-foreground mt-1">{p.budgetType} · {p.budgetMinCents}-{p.budgetMaxCents} {p.currency} · by {p.owner.name ?? "Client"}</p><p className="text-sm mt-2 line-clamp-2">{p.description}</p>{p.requiredSkills?.length ? <p className="text-xs text-muted-foreground mt-2">Skills: {p.requiredSkills.join(", ")}</p> : null}</div><Button asChild variant="outline" size="sm"><Link href={`/projects/${p.id}`}>View</Link></Button></CardContent></Card>))}{items.length===0 ? <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">No published projects found.</CardContent></Card> : null}</div></main>;
}
