"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

type Project = { id: string; title: string; description: string; budgetType: string; budgetMinCents: number; budgetMaxCents: number; currency: string; status: string; requiredSkills: string[]; owner: { name: string | null } };

function formatMoney(cents: number, currency: string) {
  try { return new Intl.NumberFormat("en-BD", { style: "currency", currency, maximumFractionDigits: 0 }).format(cents / 100); } catch { return `${currency} ${Math.round(cents/100)}`; }
}

export default function ProjectsPage() {
  const [items, setItems] = useState<Project[]>([]); const [q, setQ] = useState(""); const [error, setError] = useState<string | null>(null); const [loading,setLoading]=useState(true);
  const load = async () => { setLoading(true); setError(null); try { const res = await fetch(`/api/projects?q=${encodeURIComponent(q)}`, { cache: "no-store" }); const d = await res.json(); if (!res.ok) throw new Error((d as {message?:string})?.message ?? "Failed"); setItems(((d as {items?:Project[]}).items) ?? []); } catch(e){ setError(e instanceof Error?e.message:"Failed"); } finally { setLoading(false); } };
  useEffect(() => { void load(); }, []);

  return <main className="min-h-screen bg-background"><SiteHeader />
    <div className="container-page py-8 space-y-6">
      <div>
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-electric-blue">Marketplace</p>
        <h1 className="mt-2 text-4xl font-bold tracking-tight text-navy">Projects</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Browse published client projects and find work that matches your skills.</p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row"><Input value={q} onChange={(e)=>setQ(e.target.value)} placeholder="Search projects" className="sm:max-w-sm" /><Button onClick={()=>void load()} disabled={loading}>Search</Button></div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {loading ? <p className="text-sm text-muted-foreground">Loading projects...</p> : null}
      {!loading ? <div className="space-y-3">{items.map((p)=>(
        <Card key={p.id} className="transition-shadow hover:shadow-md"><CardContent className="p-5 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-semibold text-navy">{p.title}</p>
              <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-medium text-muted-foreground">{p.budgetType}</span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{formatMoney(p.budgetMinCents, p.currency)} - {formatMoney(p.budgetMaxCents, p.currency)} {p.currency} · by {p.owner.name ?? "Client"}</p>
            <p className="mt-2 line-clamp-2 text-sm leading-6 text-muted-foreground">{p.description}</p>
            {p.requiredSkills?.length ? <p className="mt-2 text-xs text-muted-foreground">Skills: {p.requiredSkills.join(", ")}</p> : null}
          </div>
          <Button asChild variant="outline" size="sm" className="shrink-0"><Link href={`/projects/${p.id}`}>View project</Link></Button>
        </CardContent></Card>
      ))}{items.length===0 ? <Card><CardContent className="py-12 text-center text-sm text-muted-foreground">No published projects found.</CardContent></Card> : null}</div> : null}
    </div>
    <SiteFooter />
  </main>;
}
