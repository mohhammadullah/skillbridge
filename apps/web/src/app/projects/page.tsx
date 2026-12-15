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
function formatMoney(cents: number, currency: string) { try { return new Intl.NumberFormat("en-BD", { style: "currency", currency, maximumFractionDigits: 0 }).format(cents / 100); } catch { return `${currency} ${Math.round(cents/100)}`; } }
async function readJsonSafe<T>(res: Response): Promise<T | null> { const t = await res.text(); if (!t) return null; try { return JSON.parse(t) as T; } catch { return null; } }

export default function ProjectsPage() {
  const [items, setItems] = useState<Project[]>([]); const [q, setQ] = useState(""); const [error, setError] = useState<string | null>(null); const [loading,setLoading]=useState(true);
  const load = async () => { setLoading(true); setError(null); try { const res = await fetch(`/api/projects?q=${encodeURIComponent(q.trim())}`, { cache: "no-store" }); const d = await readJsonSafe<{items?:Project[]; message?:string}>(res); if (!res.ok) throw new Error(d?.message ?? "Could not load projects."); setItems(Array.isArray(d?.items) ? d.items : []); } catch(e){ setError(e instanceof Error?e.message:"Could not load projects."); setItems([]); } finally { setLoading(false); } };
  useEffect(() => { void load(); }, []);

  return <main className="min-h-screen bg-background"><SiteHeader />
    <div className="container-page py-8 sm:py-10 space-y-6">
      <div>
        <p className="section-kicker">Marketplace</p>
        <h1 className="mt-2 text-4xl font-bold tracking-tight text-navy">Projects</h1>
        <p className="section-desc">Browse published client projects and find work that matches your skills.</p>
      </div>
      <Card><CardContent className="p-4 sm:p-5"><div className="flex flex-col gap-3 sm:flex-row">
        <Input value={q} onChange={(e)=>setQ(e.target.value)} placeholder="Search projects" aria-label="Search projects" className="sm:max-w-sm" onKeyDown={(e)=>{ if(e.key==='Enter') void load(); }} />
        <Button onClick={()=>void load()} disabled={loading}>{loading?"Searching...":"Search"}</Button>
      </div></CardContent></Card>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {loading ? <div className="space-y-3">{Array.from({length:4}).map((_,i)=><div key={i} className="animate-pulse motion-reduce:animate-none rounded-2xl border bg-card p-5"><div className="h-5 w-1/2 rounded bg-muted"/><div className="mt-3 h-4 w-full rounded bg-muted"/><div className="mt-2 h-4 w-2/3 rounded bg-muted"/></div>)}</div> : null}
      {!loading && !error ? <>
        <p className="text-sm text-muted-foreground">{items.length} project{items.length===1?"":"s"}</p>
        <div className="space-y-3">{items.map((p)=>(
          <Card key={p.id} className="transition-[box-shadow,border-color,transform] hover:shadow-md"><CardContent className="p-5 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-semibold text-navy">{p.title}</p>
                <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-medium text-muted-foreground">{p.budgetType}</span>
              </div>
              <p className="mt-1 text-sm font-medium text-navy">{formatMoney(p.budgetMinCents, p.currency)} - {formatMoney(p.budgetMaxCents, p.currency)} {p.currency}</p>
              <p className="mt-1 text-xs text-muted-foreground">by {p.owner.name ?? "Client"}</p>
              <p className="mt-3 line-clamp-2 text-sm leading-6 text-muted-foreground">{p.description}</p>
              {p.requiredSkills?.length ? <div className="mt-3 flex flex-wrap gap-2">{p.requiredSkills.slice(0,6).map((s)=><span key={s} className="rounded-full bg-accent-soft px-2.5 py-1 text-[11px] font-medium text-primary">{s}</span>)}</div> : null}
            </div>
            <Button asChild variant="outline" size="sm" className="shrink-0"><Link href={`/projects/${p.id}`}>View project</Link></Button>
          </CardContent></Card>
        ))}</div>
        {items.length===0 ? <Card><CardContent className="py-14 text-center"><p className="text-lg font-semibold text-navy">No published projects found</p><p className="mt-2 text-sm text-muted-foreground">New projects will appear here when clients publish them.</p></CardContent></Card> : null}
      </> : null}
    </div>
    <SiteFooter />
  </main>;
}
