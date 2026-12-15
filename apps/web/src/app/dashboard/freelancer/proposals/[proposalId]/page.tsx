"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";

type Proposal = {
  id: string; status: string; proposedAmountCents: number; proposedDurationDays: number | null; coverLetter: string; createdAt: string;
  project: { id: string; title: string; status: string; currency: string };
  freelancer: { id: string; name: string | null };
  contract?: { id: string; status: string } | null;
};

function money(cents: number, currency: string) {
  try { return new Intl.NumberFormat("en-BD", { style: "currency", currency, maximumFractionDigits: 0 }).format(cents / 100); }
  catch { return `${currency} ${Math.round(cents / 100)}`; }
}

export default function ProposalDetailPage() {
  const params = useParams<{ proposalId: string }>();
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await fetch(`/api/proposals/${encodeURIComponent(params.proposalId)}`, { cache: "no-store" });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error((d as { message?: string } | null)?.message ?? "Failed to load proposal");
      setProposal(d as Proposal);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load proposal");
    } finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, [params.proposalId]);

  const withdraw = async () => {
    if (!proposal) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      const r = await fetch(`/api/proposals/${proposal.id}/withdraw`, { method: "POST" });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error((d as { message?: string } | null)?.message ?? "Failed to withdraw proposal");
      setProposal(d as Proposal);
      setNotice("Proposal withdrawn.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to withdraw proposal");
    } finally { setBusy(false); }
  };

  const canWithdraw = Boolean(proposal && (proposal.status === "PENDING" || proposal.status === "SHORTLISTED"));

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Freelancer</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Proposal detail</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Review your proposal terms and the project it was submitted to.</p>
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {notice ? <Alert>{notice}</Alert> : null}
      {loading ? <Skeleton className="h-40 rounded-2xl border border-border" /> : null}
      {proposal ? (
        <>
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <CardTitle className="text-lg">{proposal.project.title}</CardTitle>
                  <CardDescription className="mt-1">
                    Project status: {proposal.project.status.replaceAll("_", " ")} · Proposed {money(proposal.proposedAmountCents, proposal.project.currency)}
                    {proposal.proposedDurationDays ? ` · ${proposal.proposedDurationDays} days` : ""}
                  </CardDescription>
                </div>
                <span className="inline-flex rounded-full border border-border bg-muted px-2.5 py-1 text-xs font-semibold text-navy">{proposal.status.replaceAll("_", " ")}</span>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <p className="text-sm font-medium text-navy">Cover letter</p>
                <p className="mt-1 text-sm leading-6 text-muted-foreground whitespace-pre-line">{proposal.coverLetter}</p>
              </div>
              <div className="grid gap-3 border-t border-border pt-4 text-sm text-muted-foreground sm:grid-cols-2">
                <p><span className="font-medium text-foreground">Submitted:</span> {new Date(proposal.createdAt).toLocaleString()}</p>
                <p><span className="font-medium text-foreground">Freelancer:</span> {proposal.freelancer.name ?? "—"}</p>
                {proposal.contract ? <p><span className="font-medium text-foreground">Contract:</span> {proposal.contract.id.slice(0, 8)} ({proposal.contract.status.replaceAll("_", " ")})</p> : null}
              </div>
              <div className="flex flex-wrap gap-2 border-t border-border pt-4">
                <Button variant="outline" size="sm" asChild><Link href={`/projects/${proposal.project.id}`}>View public project</Link></Button>
                {canWithdraw ? <Button variant="outline" size="sm" disabled={busy} onClick={() => setConfirmWithdraw(true)}>{busy ? "Withdrawing..." : "Withdraw proposal"}</Button> : null}
                <Button variant="outline" size="sm" asChild><Link href="/dashboard/freelancer/proposals">Back to proposals</Link></Button>
              </div>
            </CardContent>
          </Card>
        </>
      ) : null}
      <Dialog open={confirmWithdraw} onClose={() => setConfirmWithdraw(false)} title="Withdraw this proposal?" description="The client will no longer see this proposal as active." confirmLabel="Withdraw" confirmVariant="danger" onConfirm={() => { setConfirmWithdraw(false); void withdraw(); }} />
    </div>
  );
}
