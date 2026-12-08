"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type Msg = { id: string; message: string; createdAt: string; author: { name: string | null; role: string } };
type Dispute = { id: string; status: string; reason: string; description: string; resolutionNote: string | null; order: { orderNumber: string; status: string }; openedBy: { name: string | null }; againstUser: { name: string | null }; messages: Msg[] };
function tone(s:string){ if(s==="RESOLVED"||s==="CLOSED") return "bg-emerald-50 text-emerald-700 border-emerald-100"; if(s==="REJECTED") return "bg-slate-100 text-slate-600 border-slate-200"; return "bg-amber-50 text-amber-700 border-amber-100"; }

export default function DisputeDetailPage() {
  const params = useParams<{ id: string }>();
  const [dispute, setDispute] = useState<Dispute | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/disputes/${params.id}`, { cache: "no-store" });
      const data = await res.json().catch(()=>null);
      if (!res.ok) throw new Error((data as { message?: string } | null)?.message ?? "Failed to load dispute");
      setDispute(data as Dispute);
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to load dispute"); } finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, [params.id]);

  const send = async () => {
    setSending(true); setError(null);
    try {
      const res = await fetch(`/api/disputes/${params.id}/messages`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message: msg.trim() }) });
      const data = await res.json().catch(()=>null);
      if (!res.ok) throw new Error((data as { message?: string } | null)?.message ?? "Failed to send message");
      setMsg(""); setDispute(data as Dispute);
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to send message"); } finally { setSending(false); }
  };

  return (
    <div className="space-y-6">
      <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-electric-blue">Customer</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Dispute detail</h1><p className="mt-2 text-sm leading-6 text-muted-foreground">Review dispute status and communicate with context.</p></div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {loading ? <div className="h-32 animate-pulse rounded-2xl border bg-card" /> : null}
      {dispute ? <Card><CardHeader><div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><div><div className="flex flex-wrap items-center gap-2"><CardTitle className="text-lg">Order {dispute.order.orderNumber}</CardTitle><span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${tone(dispute.status)}`}>{dispute.status.replaceAll("_"," ")}</span></div><CardDescription className="mt-2">Opened by {dispute.openedBy.name ?? "User"} against {dispute.againstUser.name ?? "User"}</CardDescription></div></div></CardHeader><CardContent className="space-y-3 text-sm"><p><span className="font-medium text-navy">Reason:</span> <span className="text-muted-foreground">{dispute.reason}</span></p><p className="text-muted-foreground whitespace-pre-line">{dispute.description}</p>{dispute.resolutionNote ? <div className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-3"><p className="font-medium text-navy">Resolution</p><p className="mt-1 text-muted-foreground">{dispute.resolutionNote}</p></div> : null}</CardContent></Card> : null}
      <Card><CardHeader><CardTitle className="text-lg">Messages / evidence (text)</CardTitle><CardDescription>File attachments are not enabled. Financial dispute decisions do not automatically refund payments.</CardDescription></CardHeader><CardContent className="space-y-4">
        <div className="space-y-2">{dispute?.messages.map((m) => (<div key={m.id} className="rounded-xl border border-border bg-slate-50/60 p-3"><p className="text-xs text-muted-foreground">{m.author.name ?? "User"} ({m.author.role}) · {new Date(m.createdAt).toLocaleString()}</p><p className="mt-2 text-sm text-foreground whitespace-pre-line">{m.message}</p></div>))}{dispute && dispute.messages.length===0 ? <p className="text-sm text-muted-foreground">No messages yet.</p> : null}</div>
        <div className="flex flex-col gap-2 sm:flex-row border-t border-border pt-4"><Input placeholder="Add message" value={msg} onChange={(e) => setMsg(e.target.value)} /><Button onClick={() => void send()} disabled={sending || !msg.trim()}>{sending ? "Sending..." : "Send"}</Button></div>
      </CardContent></Card>
    </div>
  );
}
