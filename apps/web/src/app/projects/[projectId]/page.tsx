"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { StatusBadge } from "@/components/ui/status-badge";

type Project = { id: string; title: string; description: string; budgetType: string; budgetMinCents: number; budgetMaxCents: number; currency: string; status: string; requiredSkills: string[]; experienceLevel: string; owner: { name: string | null } };
function money(cents:number,currency:string){ try{return new Intl.NumberFormat("en-BD",{style:"currency",currency,maximumFractionDigits:0}).format(cents/100);}catch{return `${currency} ${Math.round(cents/100)}`;} }

export default function ProjectDetailPage() {
  const params = useParams<{ projectId: string }>(); const [project, setProject] = useState<Project | null>(null); const [error, setError] = useState<string | null>(null); const [ok, setOk] = useState<string|null>(null); const [loading,setLoading]=useState(true);
  const [coverLetter, setCoverLetter] = useState(""); const [amount, setAmount] = useState(""); const [duration, setDuration] = useState("");
  useEffect(() => { let cancelled=false; (async()=>{ setLoading(true); setError(null); try { const res = await fetch(`/api/projects/${params.projectId}`, { cache: "no-store" }); const d = await res.json().catch(()=>null); if(!res.ok){ if(res.status===404) throw new Error("Project not found."); if(res.status===400) throw new Error("This project link is invalid."); throw new Error((d as {message?:string}|null)?.message ?? "Could not load this project."); } if(!cancelled) setProject(d as Project);} catch(e){ if(!cancelled) setError(e instanceof Error?e.message:"Could not load this project."); } finally{ if(!cancelled) setLoading(false);} })(); return ()=>{cancelled=true}; }, [params.projectId]);
  const submit = async () => { setError(null); setOk(null); try { const res = await fetch(`/api/projects/${params.projectId}/proposals`, { method:"POST", headers:{"content-type":"application/json"}, body: JSON.stringify({ coverLetter, proposedAmountCents: Number(amount), proposedDurationDays: duration?Number(duration):undefined }) }); const d = await res.json().catch(()=>null); if(!res.ok) throw new Error((d as {message?:string}|null)?.message ?? "Failed to submit proposal."); setOk("Proposal submitted."); setCoverLetter(""); setAmount(""); setDuration(""); } catch(e){ setError(e instanceof Error?e.message:"Failed to submit proposal."); } };

  return <main className="min-h-screen bg-background"><SiteHeader />
    <div className="container-page py-8 space-y-6">
      <div className="flex items-center gap-2 text-sm"><Link href="/projects" className="text-muted-foreground hover:text-navy">Projects</Link><span className="text-muted-foreground">/</span><span className="font-medium text-navy">{project?.title ?? "Project"}</span></div>
      {ok ? <Alert>{ok}</Alert> : null}
      {loading ? <div className="animate-pulse motion-reduce:animate-none rounded-2xl border bg-card p-8"><div className="h-8 w-2/3 rounded bg-muted" /><div className="mt-4 h-4 w-full rounded bg-muted" /><div className="mt-2 h-4 w-5/6 rounded bg-muted" /></div> : null}
      {!loading && error ? <Card><CardContent className="space-y-4 py-10 text-center"><p className="text-lg font-semibold text-navy">Project unavailable</p><p className="text-sm text-muted-foreground">{error}</p><div><Button variant="outline" asChild><Link href="/projects">Back to projects</Link></Button></div></CardContent></Card> : null}
      {!loading && !error && project ? <>
      <Card><CardContent className="p-6 sm:p-8 space-y-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Project</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">{project.title}</h1>
          <div className="mt-3 flex flex-wrap gap-2 text-xs">
            <span className="rounded-full bg-muted px-2.5 py-1 font-medium text-muted-foreground">{project.budgetType}</span>
            <StatusBadge status={project.status} />
            <span className="rounded-full bg-muted px-2.5 py-1 font-medium text-muted-foreground">{project.experienceLevel}</span>
          </div>
        </div>
        <p className="text-sm text-muted-foreground">{money(project.budgetMinCents, project.currency)} - {money(project.budgetMaxCents, project.currency)} {project.currency} · by {project.owner.name ?? "Client"}</p>
        <p className="text-sm leading-7 text-muted-foreground whitespace-pre-line">{project.description}</p>
        {project.requiredSkills?.length ? <p className="text-sm text-muted-foreground"><span className="font-medium text-foreground">Skills:</span> {project.requiredSkills.join(", ")}</p> : null}
      </CardContent></Card>

      <Card><CardContent className="p-6 space-y-4">
        <div><h2 className="text-lg font-semibold text-navy">Submit proposal</h2><p className="mt-1 text-sm text-muted-foreground">For freelancer accounts. Your proposal is submitted to the project owner.</p></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2"><label className="text-sm font-medium text-navy">Proposed amount (minor units)</label><Input placeholder="e.g. 500000" value={amount} onChange={(e)=>setAmount(e.target.value)} /></div>
          <div className="space-y-2"><label className="text-sm font-medium text-navy">Duration (days, optional)</label><Input placeholder="e.g. 14" value={duration} onChange={(e)=>setDuration(e.target.value)} /></div>
        </div>
        <div className="space-y-2"><label className="text-sm font-medium text-navy">Cover letter</label><textarea className="min-h-[120px] w-full rounded-lg border border-border bg-card px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" placeholder="Explain why you're a good fit (min 20 chars)" value={coverLetter} onChange={(e)=>setCoverLetter(e.target.value)} /></div>
        <Button onClick={()=>void submit()} disabled={!coverLetter.trim() || !amount}>Submit proposal</Button>
      </CardContent></Card>
      </> : null}
    </div>
    <SiteFooter />
  </main>;
}
