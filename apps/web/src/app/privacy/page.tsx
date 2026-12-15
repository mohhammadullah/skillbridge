import type { Metadata } from "next";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

export const metadata: Metadata = {
  title: "Privacy Policy (Draft) | SkillBridge",
  description: "Draft Privacy Policy for SkillBridge. This document requires legal review before publication as final policy.",
};

const LAST_UPDATED = "2026-12-08";

export default function PrivacyPage(): React.JSX.Element {
  return (
    <main className="min-h-screen bg-background">
      <SiteHeader />
      <div className="container-page max-w-4xl py-10 sm:py-14">
        <p className="text-primary text-sm font-semibold uppercase tracking-[0.18em]">Legal</p>
        <h1 className="text-navy mt-2 text-4xl font-bold tracking-tight">Privacy Policy</h1>
        <p className="text-muted-foreground mt-3 text-sm">Last updated: {LAST_UPDATED}</p>

        <div className="mt-6 rounded-xl border border-accent/40 bg-accent-soft px-4 py-3 text-sm text-foreground">
          <strong>Draft notice:</strong> This is a draft Privacy Policy provided for product transparency and platform review.
          It has <strong>not</strong> been reviewed or approved by legal counsel and must be reviewed before being treated as final or legally relied upon.
        </div>

        <div className="mt-10 space-y-8 rounded-2xl border border-border bg-card p-6 text-sm leading-7 text-muted-foreground shadow-sm sm:p-8">
          <section>
            <h2 className="text-navy text-lg font-semibold">1. Information we may collect</h2>
            <p className="mt-2">Depending on how you use SkillBridge, we may collect account information (such as name, email, and role), profile or listing information you provide, messages and transaction-related records you submit through the platform, and technical data needed to operate and secure the service.</p>
          </section>

          <section>
            <h2 className="text-navy text-lg font-semibold">2. How information may be used</h2>
            <p className="mt-2">Information may be used to operate the marketplace, authenticate users, process requests, display listings, support bookings/orders/appointments, communicate service updates, prevent abuse, and improve platform reliability and safety.</p>
          </section>

          <section>
            <h2 className="text-navy text-lg font-semibold">3. Sharing</h2>
            <p className="mt-2">Information may be shared with other users as needed for marketplace functionality (for example, showing provider listing details or transaction participants). Service providers involved in hosting, infrastructure, or payment processing may process data as needed to provide those services. Information may also be disclosed when required by applicable law or to protect platform safety.</p>
          </section>

          <section>
            <h2 className="text-navy text-lg font-semibold">4. Payments</h2>
            <p className="mt-2">When payment features are used, payment-related data may be handled by payment providers and the platform in accordance with the applicable payment flow. SkillBridge should not be described as storing full payment card details unless a reviewed policy and implementation explicitly confirm that.</p>
          </section>

          <section>
            <h2 className="text-navy text-lg font-semibold">5. Data retention and security</h2>
            <p className="mt-2">We aim to retain information only as needed for platform operation, legitimate business needs, security, and legal obligations. Reasonable technical and organizational safeguards should be used, but no system can be guaranteed to be completely secure.</p>
          </section>

          <section>
            <h2 className="text-navy text-lg font-semibold">6. Your choices</h2>
            <p className="mt-2">You may be able to access or update certain account information through the platform. Additional privacy rights or requests may depend on applicable law and the platform&apos;s verified support process.</p>
          </section>

          <section>
            <h2 className="text-navy text-lg font-semibold">7. Changes to this draft</h2>
            <p className="mt-2">This draft may be updated and must be replaced with a legally reviewed version before being treated as final.</p>
          </section>

          <section>
            <h2 className="text-navy text-lg font-semibold">8. Contact</h2>
            <p className="mt-2">For privacy questions, use the official SkillBridge support/contact channel designated by the platform operator.</p>
          </section>
        </div>
      </div>
      <SiteFooter />
    </main>
  );
}
