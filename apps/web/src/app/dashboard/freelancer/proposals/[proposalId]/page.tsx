import Link from "next/link";

export default function ProposalDetailPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-navy text-3xl font-bold tracking-tight">Proposal Detail</h1>
      <p className="text-sm text-muted-foreground">Proposal details are shown in the proposals list. Open your proposals dashboard for status and actions.</p>
      <Link className="text-electric-blue underline text-sm" href="/dashboard/freelancer/proposals">Back to proposals</Link>
    </div>
  );
}
