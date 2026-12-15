"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";

export default function NewProjectPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ title:"", description:"", requiredSkills:"", budgetType:"FIXED", budgetMinCents:"", budgetMaxCents:"", currency:"BDT", estimatedDurationDays:"" });
  const save = async () => { setError(null); setSaving(true); try { const res = await fetch("/api/projects", { method:"POST", headers:{"content-type":"application/json"}, body: JSON.stringify({ title:form.title, description:form.description, requiredSkills: form.requiredSkills.split(",").map(s=>s.trim()).filter(Boolean), budgetType:form.budgetType, budgetMinCents:Number(form.budgetMinCents), budgetMaxCents:Number(form.budgetMaxCents), currency:form.currency, estimatedDurationDays: form.estimatedDurationDays?Number(form.estimatedDurationDays):undefined }) }); const d = await res.json().catch(()=>null); if(!res.ok) throw new Error((d as {message?:string}|null)?.message ?? "Failed to create project"); router.push(`/dashboard/client/projects/${(d as {id:string}).id}`); } catch(e){ setError(e instanceof Error?e.message:"Failed to create project"); } finally { setSaving(false); } };
  return <div className="space-y-6"><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Client</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Create project</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Create a project draft. You can publish it when ready.</p></div>{error ? <Alert variant="destructive">{error}</Alert> : null}
  <Card><CardHeader><CardTitle className="text-lg">Project details</CardTitle><CardDescription>Provide clear requirements to get better proposals.</CardDescription></CardHeader><CardContent className="space-y-4">
    <div className="grid gap-4 sm:grid-cols-2"><div className="space-y-2 sm:col-span-2"><Label>Title</Label><Input value={form.title} onChange={(e)=>setForm({...form,title:e.target.value})} placeholder="Project title" /></div>
    <div className="space-y-2 sm:col-span-2"><Label>Description (min 20 chars)</Label><textarea className="min-h-[140px] w-full rounded-lg border border-border bg-card px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" placeholder="Describe the work, scope, and expectations" value={form.description} onChange={(e)=>setForm({...form,description:e.target.value})} /></div>
    <div className="space-y-2 sm:col-span-2"><Label>Required skills (comma separated)</Label><Input placeholder="e.g. React, Node.js" value={form.requiredSkills} onChange={(e)=>setForm({...form,requiredSkills:e.target.value})} /></div>
    <div className="space-y-2"><Label htmlFor="project-budget-type">Budget type</Label><Select id="project-budget-type" value={form.budgetType} onChange={(e)=>setForm({...form,budgetType:e.target.value})}><option value="FIXED">FIXED</option><option value="HOURLY">HOURLY</option></Select></div>
    <div className="space-y-2"><Label>Currency</Label><Input value={form.currency} onChange={(e)=>setForm({...form,currency:e.target.value})} placeholder="BDT" /></div>
    <div className="space-y-2"><Label>Budget min (minor units)</Label><Input value={form.budgetMinCents} onChange={(e)=>setForm({...form,budgetMinCents:e.target.value})} placeholder="e.g. 50000" /></div>
    <div className="space-y-2"><Label>Budget max (minor units)</Label><Input value={form.budgetMaxCents} onChange={(e)=>setForm({...form,budgetMaxCents:e.target.value})} placeholder="e.g. 100000" /></div>
    <div className="space-y-2"><Label>Estimated duration days (optional)</Label><Input value={form.estimatedDurationDays} onChange={(e)=>setForm({...form,estimatedDurationDays:e.target.value})} placeholder="e.g. 14" /></div></div>
    <Button onClick={()=>void save()} disabled={saving}>{saving?"Creating...":"Create draft"}</Button>
  </CardContent></Card></div>;
}
