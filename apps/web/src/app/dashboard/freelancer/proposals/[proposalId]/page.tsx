import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";

export default function ProposalDetailPage() {
  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-electric-blue">Freelancer</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Proposal detail</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">A dedicated proposal detail view is not available in this version. Proposal status and actions are available from your proposals list.</p>
      </div>
      <Card><CardHeader><CardTitle className="text-lg">Manage from proposals</CardTitle><CardDescription>Review submitted proposals, status, and withdraw when available.</CardDescription></CardHeader><CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">No additional proposal details are fabricated on this page.</p>
        <Button variant="outline" asChild><Link href="/dashboard/freelancer/proposals">Back to proposals</Link></Button>
      </CardContent></Card>
    </div>
  );
}
