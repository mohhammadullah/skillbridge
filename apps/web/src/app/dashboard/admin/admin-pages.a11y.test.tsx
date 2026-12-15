import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as axe from "axe-core";
import { describe, expect, it, vi, beforeEach } from "vitest";
import AdminOverviewPage from "./page";
import AdminPaymentsPage from "./payments/page";
import AdminDisputesPage from "./disputes/page";
import AdminUsersPage from "./users/page";

const useAuthMock = vi.fn();
vi.mock("@/components/auth/auth-provider", () => ({
  useAuth: () => useAuthMock(),
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children?: React.ReactNode }) => <a href={href}>{children}</a>,
}));

const ISO = "2026-12-10T08:09:14.000Z";
const zeroCount = { services: 0, customerBookings: 0, freelancerBookings: 0, paymentsMade: 0, paymentsReceived: 0 };

const overviewPayload = {
  users: { total: 3, customers: 1, freelancers: 1, admins: 1 },
  verifications: { pending: 0 },
  reports: { open: 0 },
  disputes: { active: 0 },
  reviews: { published: 0 },
  orders: [],
  payments: [],
};

const usersPayload = {
  items: [
    { id: "admin-1", email: "staging-admin@skillbridge.test", name: "Staging Admin", role: "ADMIN", status: "ACTIVE", createdAt: ISO, _count: zeroCount },
    { id: "cust-1", email: "phase4-customer@skillbridge.test", name: "Phase4 Customer", role: "CUSTOMER", status: "ACTIVE", createdAt: ISO, _count: zeroCount },
  ],
  total: 2,
};

const disputesPayload = {
  items: [
    { id: "disp-1", status: "RESOLVED", reason: "QUALITY_ISSUE", description: "Synthetic dispute fixture.", resolutionNote: "Resolved.", createdAt: ISO, order: { orderNumber: "ORD-TEST-1" } },
  ],
  total: 1,
};

const paymentsSummary = {
  provider: { provider: "stripe", configured: true, testMode: true, platformFeeBps: 200 },
  payments: [],
  refunds: [],
  earnings: { _count: 0, _sum: { grossAmountCents: 0, platformFeeCents: 0, netAmountCents: 0 } },
  sellerEarnings: { _sum: { netAmountCents: 0 } },
  providerEarnings: { _sum: { netAmountCents: 0 } },
  testPayments: [],
  testEarnings: { _count: 0, _sum: { grossAmountCents: 0, platformFeeCents: 0, netAmountCents: 0 } },
  earningReversals: { freelancerReversedCents: 0, sellerReversedCents: 0, appointmentProviderReversedCents: 0 },
  payoutLiabilities: { outstandingCents: 0, requestedCents: 0, approvedCents: 0, processingCents: 0, paidCents: 0 },
};

const zeroBucket = { count: 0, grossCents: 0, feeCents: 0, succeeded: 0, failed: 0, expired: 0, declineRate: null, expiryRate: null };
const analyticsPayload = {
  days: 30,
  series: [],
  totals: { real: zeroBucket, test: zeroBucket },
  payoutAging: { under1d: { count: 0, cents: 0 }, d1to3: { count: 0, cents: 0 }, d3to7: { count: 0, cents: 0 }, over7d: { count: 0, cents: 0 } },
  stuckProcessing: { real: { count: 0, amountCents: 0 }, test: { count: 0, amountCents: 0 } },
};

function jsonResponse(payload: unknown) {
  return { ok: true, status: 200, json: async () => payload };
}

function routeFetch(url: string) {
  if (url.includes("/api/admin/overview")) return jsonResponse(overviewPayload);
  if (url.includes("/api/admin/users")) return jsonResponse(usersPayload);
  if (url.includes("/api/disputes/me")) return jsonResponse(disputesPayload);
  if (url.includes("/api/payments/admin/analytics")) return jsonResponse(analyticsPayload);
  if (url.includes("/api/payments/admin/summary")) return jsonResponse(paymentsSummary);
  if (url.includes("/api/payments/admin/refunds")) {
    return jsonResponse([{ id: "refund-1", paymentId: "pay-1", amountCents: 1000, currency: "BDT", status: "REQUESTED", reason: "Fixture", requestedBy: { name: "Fixture", email: "c@test.local" } }]);
  }
  if (url.includes("/api/payments/admin/chargebacks")) {
    return jsonResponse([{ id: "cb-1", paymentId: "pay-1", provider: "stripe", providerEventId: null, amountCents: 25000, currency: "BDT", status: "OPEN", reason: null, createdAt: ISO, payment: { amountCents: 25000, currency: "BDT", status: "SUCCEEDED" } }]);
  }
  if (url.includes("/api/payments/admin/payments")) {
    return jsonResponse({ items: [{ id: "11111111-2222-3333-4444-555555555555", status: "SUCCEEDED", amountCents: 25000, currency: "BDT", createdAt: ISO, provider: "stripe", order: { orderNumber: "ORD-TEST-1" }, productOrder: null, appointmentBooking: null, refunds: [] }], total: 1 });
  }
  if (url.includes("/api/payouts/admin")) {
    return jsonResponse([{ id: "payout-1", freelancerId: "f-1", recipientType: "FREELANCER", amountCents: 50000, currency: "BDT", status: "REQUESTED", createdAt: ISO, reference: null, evidenceNote: null, failureReason: null, freelancer: { name: "Fixture", email: "f@test.local" } }]);
  }
  return jsonResponse({});
}

async function expectNoAxeViolations(container: HTMLElement) {
  const main = container.querySelector("main") ?? container;
  const results = await axe.run(main, { resultTypes: ["violations"] });
  const summary = results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join("; ")}`);
  expect(summary).toEqual([]);
}

describe("admin pages accessibility (axe, jsdom)", () => {
  beforeEach(() => {
    useAuthMock.mockReset();
    useAuthMock.mockReturnValue({ user: { id: "admin-1", role: "ADMIN", email: "staging-admin@skillbridge.test" }, status: "authenticated", isLoading: false });
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => routeFetch(String(input))));
  });

  it("admin overview has zero axe violations", async () => {
    const { container } = render(<main><AdminOverviewPage /></main>);
    expect(await screen.findByText("Operations snapshot")).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("admin users page has zero axe violations", async () => {
    const { container } = render(<main><AdminUsersPage /></main>);
    expect(await screen.findByText(/phase4-customer@skillbridge\.test/)).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("admin disputes page has zero axe violations", async () => {
    const { container } = render(<main><AdminDisputesPage /></main>);
    expect(await screen.findByText("Order ORD-TEST-1")).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("admin payments page has zero axe violations", async () => {
    const { container } = render(<main><AdminPaymentsPage /></main>);
    expect(await screen.findByText("Financial analytics")).toBeInTheDocument();
    // Data-dependent row forms must be rendered for their labels to be checked.
    expect(await screen.findByLabelText(/approved amount/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/resolution note \/ evidence/i)).toBeInTheDocument();
    expect(screen.getByLabelText("Evidence note (for paid)")).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("suspend/reactivate notices read 'suspended'/'reactivated' (no 'suspendd')", async () => {
    const user = userEvent.setup();
    const { container } = render(<main><AdminUsersPage /></main>);
    const email = await screen.findByText(/phase4-customer@skillbridge\.test/);
    expect(email).toBeInTheDocument();
    const suspendButton = screen.getAllByRole("button", { name: "Suspend" }).find((b) => !(b as HTMLButtonElement).disabled);
    expect(suspendButton).toBeDefined();
    await user.click(suspendButton as HTMLElement);
    // Wave 5: confirmation happens in the accessible Dialog, not window.confirm.
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Suspend" }));
    expect(await screen.findByText("User suspended: phase4-customer@skillbridge.test")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/\bsuspendd\b/);
    const reactivateButton = await screen.findByRole("button", { name: "Reactivate" });
    await user.click(reactivateButton);
    const dialog2 = await screen.findByRole("dialog");
    await user.click(within(dialog2).getByRole("button", { name: "Reactivate" }));
    expect(await screen.findByText("User reactivated: phase4-customer@skillbridge.test")).toBeInTheDocument();
  });
});
