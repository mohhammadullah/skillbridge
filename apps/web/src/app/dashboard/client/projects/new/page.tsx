"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

export default function NewProjectPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ title:"", description:"", requiredSkills:"", budgetType:"FIXED", budgetMinCents:"", budgetMaxCents:"", currency:"BDT", estimatedDurationDays:"" });
  const save = async () => { setError(null); try { const res = await fetch("/api/projects", { method:"POST", headers:{"content-type":"application/json"}, body: JSON.stringify({ title:form.title, description:form.description, requiredSkills: form.requiredSkills.split(",").map(s=>s.trim()).filter(Boolean), budgetType:form.budgetType, budgetMinCents:Number(form.budgetMinCents), budgetMaxCents:Number(form.budgetMaxCents), currency:form.currency, estimatedDurationDays: form.estimatedDurationDays?Number(form.estimatedDurationDays):undefined }) }); const d = await res.json(); if(!res.ok) throw new Error((d as {message?:string})?.message ?? "Failed"); router.push(`/dashboard/client/projects/${(d as {id:string}).id}`); } catch(e){ setError(e instanceof Error?e.message:"Failed"); } };
  return <div className="space-y-6"><h1 className="text-navy text-3xl font-bold tracking-tight">Create Project</h1>{error ? <Alert variant="destructive">{error}</Alert> : null}<Card><CardContent className="p-5 space-y-3">
    <Input placeholder="Title" value={form.title} onChange={(e)=>setForm({...form,title:e.target.value})} />
    <Input placeholder="Description (min 20 chars)" value={form.description} onChange={(e)=>setForm({...form,description:e.target.value})} />
    <Input placeholder="Required skills (comma separated)" value={form.requiredSkills} onChange={(e)=>setForm({...form,requiredSkills:e.target.value})} />
    <select className="border rounded-md px-3 py-2 text-sm" value={form.budgetType} onChange={(e)=>setForm({...form,budgetType:e.target.value})}><option value="FIXED">FIXED</option><option value="HOURLY">HOURLY</option></select>
    <Input placeholder="Budget min (minor units)" value={form.budgetMinCents} onChange={(e)=>setForm({...form,budgetMinCents:e.target.value})} />
    <Input placeholder="Budget max (minor units)" value={form.budgetMaxCents} onChange={(e)=>setForm({...form,budgetMaxCents:e.target.value})} />
    <Input placeholder="Currency" value={form.currency} onChange={(e)=>setForm({...form,currency:e.target.value})} />
    <Input placeholder="Estimated duration days (optional)" value={form.estimatedDurationDays} onChange={(e)=>setForm({...form,estimatedDurationDays:e.target.value})} />
    <Button onClick={()=>void save()}>Create draft</Button>
  </CardContent></Card></div>;
}
