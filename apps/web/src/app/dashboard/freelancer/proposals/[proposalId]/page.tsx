import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export default function ProposalDetailPage() {
  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-electric-blue">Freelancer</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">Proposal detail</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">Proposal details and actions are available from your proposals list.</p>
      </div>
      <Card><CardContent className="p-6 space-y-4">
        <p className="text-sm text-muted-foreground">Open the proposals dashboard to view status, amount, and withdraw available proposals.</p>
        <Button variant="outline" asChild><Link href="/dashboard/freelancer/proposals">Back to proposals</Link></Button>
      </CardContent></Card>
    </div>
  );
}
