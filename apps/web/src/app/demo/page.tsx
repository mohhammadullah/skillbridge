import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const STAGING_URL = "https://skillbridge-6sal.vercel.app";

export default function TestModeDemoPage() {
  return (
    <div className="container-page space-y-8 py-10 sm:py-14">
      <div className="rounded-2xl border border-amber-300 bg-amber-50 px-5 py-4 text-center" role="status">
        <p className="text-base font-bold tracking-wide text-amber-900">TEST MODE — No real money is charged</p>
        <p className="mt-1 text-sm text-amber-800">
          Payments on the demo below run in Stripe <strong>test mode</strong> against an isolated staging backend and database.
          Nothing here touches production payments, balances, or records.
        </p>
      </div>

      <div className="mx-auto max-w-3xl space-y-4 text-center">
        <p className="section-kicker">Interactive demo</p>
        <h1 className="section-title">Try the full marketplace flow — safely</h1>
        <p className="section-desc mx-auto">
          Book a service, complete it as the freelancer, then pay with a Stripe test card and watch the
          payment settle, the 2% platform fee apply, and earnings enter the 7-day hold — all in the sandbox.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Button asChild size="lg">
            <a href={STAGING_URL} target="_blank" rel="noopener noreferrer">Open the test-mode demo</a>
          </Button>
          <Button asChild variant="outline" size="lg">
            <Link href="/services">Back to live marketplace</Link>
          </Button>
        </div>
      </div>

      <div className="mx-auto grid max-w-5xl gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">1. Create test accounts</CardTitle>
            <CardDescription>On the demo site, register a customer and a freelancer with any email.</CardDescription>
          </CardHeader>
          <CardContent className="text-sm leading-6 text-muted-foreground">
            Demo accounts are synthetic and live only in the staging database. Production accounts on this
            website cannot sign in to the demo, and demo accounts cannot sign in here.
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">2. Run a booking</CardTitle>
            <CardDescription>Freelancer publishes a service; admin approves; customer books a slot.</CardDescription>
          </CardHeader>
          <CardContent className="text-sm leading-6 text-muted-foreground">
            The freelancer accepts and completes the booking, after which the customer sees a
            <strong className="text-foreground"> Pay Now</strong> button on the completed booking.
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">3. Pay with a test card</CardTitle>
            <CardDescription>Stripe test mode — no real card is charged.</CardDescription>
          </CardHeader>
          <CardContent className="text-sm leading-6 text-muted-foreground">
            Use Stripe&apos;s documented test card <span className="font-mono text-foreground">4242 4242 4242 4242</span> (any future
            expiry, any CVC), or <span className="font-mono text-foreground">4000 0000 0000 0002</span> to see a decline.
            Settlement arrives by signed webhook and the booking shows <strong className="text-foreground">PAID</strong>.
          </CardContent>
        </Card>
      </div>

      <p className="mx-auto max-w-2xl text-center text-xs leading-5 text-muted-foreground">
        Isolation guarantees: the demo runs on a separate staging API and database whose payment provider is
        Stripe in test mode only. The production API on this website has its payment provider disabled
        (<span className="font-mono">none</span>) and its financial records can never be affected by demo activity.
      </p>
    </div>
  );
}
