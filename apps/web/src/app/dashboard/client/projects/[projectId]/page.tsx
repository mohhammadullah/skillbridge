"use client";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type Project = { id: string; title: string; status: string; description: string };
type Proposal = { id: string; status: string; proposedAmountCents: number; coverLetter: string; freelancer: { name: string | null } };
export default function ManageProjectPage() {
  const params = useParams<{ projectId: string }>(); const [project,setProject]=useState<Project|null>(null); const [proposals,setProposals]=useState<Proposal[]>([]); const [error,setError]=useState<string|null>(null);
  const load = async () => { try { const [pRes, prRes] = await Promise.all([fetch(`/api/projects/${params.projectId}`,{cache:"no-store"}), fetch(`/api/projects/${params.projectId}/proposals`,{cache:"no-store"})]); const p=await pRes.json(); if(pRes.ok) setProject(p as Project); const pr=await prRes.json(); if(prRes.ok) setProposals((pr as Proposal[]) ?? []); if(!pRes.ok) setError((p as {message?:string})?.message ?? "Failed"); } catch(e){ setError(e instanceof Error?e.message:"Failed"); } };
  useEffect(()=>{ void load(); }, [params.projectId]);
  const act = async (path:string) => { setError(null); const res = await fetch(path,{method:"POST"}); const d=await res.json().catch(()=>null); if(!res.ok){ setError((d as {message?:string}|null)?.message ?? "Action failed"); return;} await load(); };
  const actProposal = async (id:string, action:string) => { setError(null); const res = await fetch(`/api/proposals/${id}/${action}`,{method:"POST"}); const d=await res.json().catch(()=>null); if(!res.ok){ setError((d as {message?:string}|null)?.message ?? "Action failed"); return;} await load(); };
  return <div className="space-y-6"><h1 className="text-navy text-3xl font-bold tracking-tight">Manage Project</h1>{error ? <Alert variant="destructive">{error}</Alert> : null}
    {project ? <Card><CardContent className="p-5 space-y-3"><p className="font-semibold text-navy">{project.title}</p><p className="text-xs text-muted-foreground">Status: {project.status}</p><p className="text-sm">{project.description}</p><div className="flex gap-2 flex-wrap"><Button size="sm" onClick={()=>void act(`/api/projects/${project.id}/publish`)}>Publish</Button><Button size="sm" variant="outline" onClick={()=>void act(`/api/projects/${project.id}/pause`)}>Pause</Button><Button size="sm" variant="outline" onClick={()=>void act(`/api/projects/${project.id}/close`)}>Close</Button><Button size="sm" variant="outline" onClick={()=>void act(`/api/projects/${project.id}/cancel`)}>Cancel</Button></div></CardContent></Card> : null}
    <div className="space-y-3"><p className="font-semibold text-navy">Proposals</p>{proposals.map((pr)=>(<Card key={pr.id}><CardContent className="p-5 space-y-2"><p className="font-medium text-navy">{pr.freelancer.name ?? "Freelancer"} · {pr.status} · {pr.proposedAmountCents}</p><p className="text-sm">{pr.coverLetter}</p><div className="flex gap-2 flex-wrap"><Button size="sm" variant="outline" onClick={()=>void actProposal(pr.id,'shortlist')}>Shortlist</Button><Button size="sm" onClick={()=>void actProposal(pr.id,'accept')}>Accept</Button><Button size="sm" variant="outline" onClick={()=>void actProposal(pr.id,'reject')}>Reject</Button></div></CardContent></Card>))}{proposals.length===0 ? <Card><CardContent className="py-8 text-center text-sm text-muted-foreground">No proposals yet.</CardContent></Card> : null}</div>
  </div>;
}
