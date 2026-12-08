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
      <div><p className="text-sm font-semibold uppercase tracking-[0.18em] text-electric-blue">Customer</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">Dispute detail</h1></div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {dispute ? <Card><CardContent className="p-6 space-y-2"><div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between"><p className="font-semibold text-navy">Order {dispute.order.orderNumber}</p><span className="inline-flex w-fit rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">{dispute.status}</span></div><p className="text-sm text-muted-foreground">Reason: {dispute.reason}</p><p className="text-sm text-muted-foreground whitespace-pre-line">{dispute.description}</p>{dispute.resolutionNote ? <p className="text-sm text-foreground">Resolution: {dispute.resolutionNote}</p> : null}<p className="text-xs text-muted-foreground">Opened by {dispute.openedBy.name ?? "User"} against {dispute.againstUser.name ?? "User"}</p></CardContent></Card> : null}
      <Card><CardContent className="p-6 space-y-4"><div><p className="font-semibold text-navy">Messages / evidence (text)</p><p className="mt-1 text-sm text-muted-foreground">File attachments are not enabled. Financial dispute decisions do not automatically refund payments.</p></div>
        <div className="space-y-2">{dispute?.messages.map((m) => (<div key={m.id} className="rounded-xl border border-border bg-background p-3"><p className="text-xs text-muted-foreground">{m.author.name ?? "User"} ({m.author.role}) · {new Date(m.createdAt).toLocaleString()}</p><p className="mt-1 text-sm text-foreground">{m.message}</p></div>))}{dispute && dispute.messages.length===0 ? <p className="text-sm text-muted-foreground">No messages yet.</p> : null}</div>
        <div className="flex flex-col gap-2 sm:flex-row"><Input placeholder="Add message" value={msg} onChange={(e) => setMsg(e.target.value)} /><Button onClick={() => void send()} disabled={sending || !msg.trim()}>{sending ? "Sending..." : "Send"}</Button></div>
      </CardContent></Card>
    </div>
  );
}
