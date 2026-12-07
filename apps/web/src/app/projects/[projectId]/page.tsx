"use client";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type Project = { id: string; title: string; description: string; budgetType: string; budgetMinCents: number; budgetMaxCents: number; currency: string; status: string; requiredSkills: string[]; experienceLevel: string; owner: { name: string | null } };
export default function ProjectDetailPage() {
  const params = useParams<{ projectId: string }>(); const [project, setProject] = useState<Project | null>(null); const [error, setError] = useState<string | null>(null); const [ok, setOk] = useState<string|null>(null);
  const [coverLetter, setCoverLetter] = useState(""); const [amount, setAmount] = useState(""); const [duration, setDuration] = useState("");
  useEffect(() => { (async()=>{ try { const res = await fetch(`/api/projects/${params.projectId}`, { cache: "no-store" }); const d = await res.json(); if(!res.ok) throw new Error((d as {message?:string})?.message ?? "Failed"); setProject(d as Project);} catch(e){ setError(e instanceof Error?e.message:"Failed"); } })(); }, [params.projectId]);
  const submit = async () => { setError(null); setOk(null); try { const res = await fetch(`/api/projects/${params.projectId}/proposals`, { method:"POST", headers:{"content-type":"application/json"}, body: JSON.stringify({ coverLetter, proposedAmountCents: Number(amount), proposedDurationDays: duration?Number(duration):undefined }) }); const d = await res.json(); if(!res.ok) throw new Error((d as {message?:string})?.message ?? "Failed"); setOk("Proposal submitted."); setCoverLetter(""); setAmount(""); setDuration(""); } catch(e){ setError(e instanceof Error?e.message:"Failed"); } };
  return <main className="mx-auto max-w-4xl px-4 py-10 space-y-6">{error ? <Alert variant="destructive">{error}</Alert> : null}{ok ? <Alert>{ok}</Alert> : null}
    {project ? <Card><CardContent className="p-6 space-y-2"><p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Project</p><h1 className="text-navy text-3xl font-bold tracking-tight">{project.title}</h1><p className="text-sm text-muted-foreground">{project.budgetType} · {project.budgetMinCents}-{project.budgetMaxCents} {project.currency} · {project.status} · {project.experienceLevel}</p><p className="text-sm">{project.description}</p>{project.requiredSkills?.length ? <p className="text-xs text-muted-foreground">Skills: {project.requiredSkills.join(", ")}</p> : null}</CardContent></Card> : null}
    <Card><CardContent className="p-6 space-y-3"><p className="font-semibold text-navy">Submit proposal (freelancer)</p><Input placeholder="Proposed amount (minor units)" value={amount} onChange={(e)=>setAmount(e.target.value)} /><Input placeholder="Duration days (optional)" value={duration} onChange={(e)=>setDuration(e.target.value)} /><Input placeholder="Cover letter (min 20 chars)" value={coverLetter} onChange={(e)=>setCoverLetter(e.target.value)} /><Button onClick={()=>void submit()} disabled={!coverLetter.trim() || !amount}>Submit proposal</Button></CardContent></Card>
  </main>;
}
