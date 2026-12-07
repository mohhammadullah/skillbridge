"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type Msg = { id: string; message: string; createdAt: string; author: { name: string | null; role: string } };
type Dispute = { id: string; status: string; reason: string; description: string; resolutionNote: string | null; order: { orderNumber: string; status: string }; openedBy: { name: string | null }; againstUser: { name: string | null }; messages: Msg[] };

export default function DisputeDetailPage() {
  const params = useParams<{ id: string }>();
  const [dispute, setDispute] = useState<Dispute | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [sending, setSending] = useState(false);

  const load = async () => {
    const res = await fetch(`/api/disputes/${params.id}`, { cache: "no-store" });
    const data = await res.json();
    if (!res.ok) throw new Error((data as { message?: string })?.message ?? "Failed to load dispute");
    setDispute(data as Dispute);
  };
  useEffect(() => { void load().catch((e) => setError(e instanceof Error ? e.message : "Failed to load")); }, [params.id]);

  const send = async () => {
    setSending(true); setError(null);
    try {
      const res = await fetch(`/api/disputes/${params.id}/messages`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message: msg.trim() }) });
      const data = await res.json();
      if (!res.ok) throw new Error((data as { message?: string })?.message ?? "Failed to send message");
      setMsg(""); setDispute(data as Dispute);
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to send message"); } finally { setSending(false); }
  };

  return (
    <div className="space-y-6">
      <div><p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Dispute</p><h1 className="text-navy mt-2 text-3xl font-bold tracking-tight">Dispute Detail</h1></div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {dispute ? <Card><CardContent className="p-5 space-y-2"><p className="text-navy font-semibold">Order {dispute.order.orderNumber} · {dispute.status}</p><p className="text-sm text-muted-foreground">Reason: {dispute.reason}</p><p className="text-sm">{dispute.description}</p>{dispute.resolutionNote ? <p className="text-sm text-slate-600">Resolution: {dispute.resolutionNote}</p> : null}<p className="text-xs text-muted-foreground">Opened by {dispute.openedBy.name ?? "User"} against {dispute.againstUser.name ?? "User"}</p></CardContent></Card> : null}
      <Card><CardContent className="p-5 space-y-3"><p className="font-semibold text-navy">Messages / evidence (text)</p>
        <div className="space-y-2">{dispute?.messages.map((m) => (<div key={m.id} className="rounded border p-3"><p className="text-xs text-muted-foreground">{m.author.name ?? "User"} ({m.author.role}) · {new Date(m.createdAt).toLocaleString()}</p><p className="text-sm mt-1">{m.message}</p></div>))}{dispute && dispute.messages.length===0 ? <p className="text-sm text-muted-foreground">No messages yet.</p> : null}</div>
        <div className="flex gap-2"><Input placeholder="Add message" value={msg} onChange={(e) => setMsg(e.target.value)} /><Button onClick={() => void send()} disabled={sending || !msg.trim()}>{sending ? "Sending..." : "Send"}</Button></div>
        <p className="text-xs text-muted-foreground">File attachments are not enabled; use text evidence. Financial dispute decisions do not automatically refund payments.</p>
      </CardContent></Card>
    </div>
  );
}
