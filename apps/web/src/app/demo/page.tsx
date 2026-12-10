import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DEMO_CUSTOMER, DEMO_FREELANCER } from "./demo-accounts";

export default function TestModeDemoPage() {
  return (
    <div className="container-page space-y-8 py-10 sm:py-14">
      <div className="rounded-2xl border border-amber-300 bg-amber-50 px-5 py-4 text-center" role="status">
        <p className="text-base font-bold tracking-wide text-amber-900">STRIPE TEST MODE — NO REAL MONEY</p>
        <p className="mt-1 text-sm text-amber-800">
          This demo area runs on this website, but every payment is a Stripe <strong>test-mode</strong> checkout against an
          isolated test backend and database. Production payments on SkillBridge are disabled, and nothing here can touch
          real balances or records.
        </p>
      </div>

      <div className="mx-auto max-w-3xl space-y-4 text-center">
        <p className="section-kicker">Interactive demo</p>
        <h1 className="section-title">Pay a completed booking — safely, in test mode</h1>
        <p className="section-desc mx-auto">
          Sign in with a demo account, open the completed demo booking, click <strong>Pay Now</strong>, and check out with a
          Stripe test card. You return here, see the booking marked <strong>PAID</strong> after the signed webhook settles,
          and can inspect the freelancer&apos;s test earnings (2% fee, 7-day hold).
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Button asChild size="lg">
            <Link href="/demo/login">Sign in to the demo</Link>
          </Button>
          <Button asChild variant="outline" size="lg">
            <Link href="/demo/register">Create a demo account</Link>
          </Button>
          <Button asChild variant="outline" size="lg">
            <Link href="/services">Back to live marketplace</Link>
          </Button>
        </div>
      </div>

      <div className="mx-auto grid max-w-5xl gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">1. Use a demo account</CardTitle>
            <CardDescription>Synthetic accounts in the isolated test database only.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm leading-6 text-muted-foreground">
            <p><span className="font-semibold text-foreground">Demo Customer:</span> {DEMO_CUSTOMER.email} / {DEMO_CUSTOMER.password}</p>
            <p><span className="font-semibold text-foreground">Demo Freelancer:</span> {DEMO_FREELANCER.email} / {DEMO_FREELANCER.password}</p>
            <p>Your real SkillBridge account will not work here, and these demo accounts cannot sign in to the live marketplace.</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">2. Pay the completed booking</CardTitle>
            <CardDescription>As the demo freelancer, accept + complete a booking if needed.</CardDescription>
          </CardHeader>
          <CardContent className="text-sm leading-6 text-muted-foreground">
            The demo customer&apos;s bookings list includes a completed service booking with a <strong className="text-foreground">Pay Now</strong> button.
            Stripe Checkout opens in <strong className="text-foreground">test mode</strong>.
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">3. Use a Stripe test card</CardTitle>
            <CardDescription>Success and decline paths are both demonstrable.</CardDescription>
          </CardHeader>
          <CardContent className="text-sm leading-6 text-muted-foreground">
            Success: <span className="font-mono text-foreground">4242 4242 4242 4242</span> (any future expiry, any CVC).
            Decline: <span className="font-mono text-foreground">4000 0000 0000 0002</span> — the booking must <strong className="text-foreground">not</strong> become PAID.
            Settlement arrives by signed webhook; earnings show gross, the 2% fee, net, and the 7-day hold.
          </CardContent>
        </Card>
      </div>

      <p className="mx-auto max-w-2xl text-center text-xs leading-5 text-muted-foreground">
        Isolation: this page is served by the main website, but demo sign-in, bookings, payments and earnings are handled by a
        dedicated test backend with its own database, Stripe test keys and webhook endpoint, behind a separate demo session.
        The production API has its payment provider disabled and cannot be reached from the demo flow.
      </p>
    </div>
  );
}
