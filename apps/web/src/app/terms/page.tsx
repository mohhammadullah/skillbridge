import type { Metadata } from "next";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

export const metadata: Metadata = {
  title: "Terms of Service (Draft) | SkillBridge",
  description: "Draft Terms of Service for SkillBridge. This document requires legal review before publication as final terms.",
};

const LAST_UPDATED = "2026-12-08";

export default function TermsPage(): React.JSX.Element {
  return (
    <main className="min-h-screen bg-background">
      <SiteHeader />
      <div className="container-page max-w-4xl py-10 sm:py-14">
        <p className="text-primary text-sm font-semibold uppercase tracking-[0.18em]">Legal</p>
        <h1 className="text-navy mt-2 text-4xl font-bold tracking-tight">Terms of Service</h1>
        <p className="text-muted-foreground mt-3 text-sm">Last updated: {LAST_UPDATED}</p>

        <div className="mt-6 rounded-xl border border-accent/40 bg-accent-soft px-4 py-3 text-sm text-foreground">
          <strong>Draft notice:</strong> This is a draft Terms of Service provided for product transparency and platform review.
          It has <strong>not</strong> been reviewed or approved by legal counsel and must be reviewed before being treated as final or legally relied upon.
        </div>

        <div className="mt-10 space-y-8 rounded-2xl border border-border bg-card p-6 text-sm leading-7 text-muted-foreground shadow-sm sm:p-8">
          <section>
            <h2 className="text-navy text-lg font-semibold">1. About SkillBridge</h2>
            <p className="mt-2">SkillBridge is an online marketplace that helps connect customers with independent service providers, sellers, and local businesses. SkillBridge provides the platform and related features; it does not itself provide the third-party services listed by users unless explicitly stated.</p>
          </section>

          <section>
            <h2 className="text-navy text-lg font-semibold">2. Accounts</h2>
            <p className="mt-2">You are responsible for maintaining the confidentiality of your account credentials and for activity that occurs under your account. You must provide accurate information and use the platform in a lawful manner.</p>
          </section>

          <section>
            <h2 className="text-navy text-lg font-semibold">3. Marketplace listings and transactions</h2>
            <p className="mt-2">Listings, prices, availability, delivery timelines, and service descriptions are provided by users or providers. Users should review listing details before placing an order, booking, or request. Transactions may be subject to additional platform rules, approval, verification, or payment processing requirements.</p>
          </section>

          <section>
            <h2 className="text-navy text-lg font-semibold">4. Payments, refunds, and disputes</h2>
            <p className="mt-2">Payment, refund, payout, and dispute handling depend on the specific feature and the platform&apos;s applicable workflow. Where payment processing is used, additional provider terms may apply. Any refund or dispute outcome is handled according to the platform&apos;s available process and records.</p>
          </section>

          <section>
            <h2 className="text-navy text-lg font-semibold">5. Acceptable use</h2>
            <p className="mt-2">You may not misuse the platform, submit fraudulent or misleading information, attempt unauthorized access, interfere with other users, or use the service for unlawful activity.</p>
          </section>

          <section>
            <h2 className="text-navy text-lg font-semibold">6. Content and communications</h2>
            <p className="mt-2">You are responsible for content you submit, including listings, messages, reviews, reports, and profile information. SkillBridge may review or moderate content where required for safety, compliance, or platform integrity.</p>
          </section>

          <section>
            <h2 className="text-navy text-lg font-semibold">7. Availability and changes</h2>
            <p className="mt-2">Features may change, be suspended, or be updated over time. This draft may be replaced by a final version after legal review.</p>
          </section>

          <section>
            <h2 className="text-navy text-lg font-semibold">8. Contact</h2>
            <p className="mt-2">For questions about these draft terms, use the official SkillBridge support/contact channel designated by the platform operator.</p>
          </section>
        </div>
      </div>
      <SiteFooter />
    </main>
  );
}
