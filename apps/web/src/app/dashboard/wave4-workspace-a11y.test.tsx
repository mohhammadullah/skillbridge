import { render, screen } from "@testing-library/react";
import * as axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import FreelancerWorkspacePage from "./freelancer/page";
import FreelancerServicesPage from "./freelancer/services/page";
import FreelancerBookingsPage from "./freelancer/bookings/page";
import FreelancerProposalsPage from "./freelancer/proposals/page";
import FreelancerContractsPage from "./freelancer/contracts/page";
import FreelancerOrdersPage from "./freelancer/orders/page";
import FreelancerEarningsPage from "./freelancer/earnings/page";
import SellerHomePage from "./seller/page";
import SellerProductsPage from "./seller/products/page";
import SellerEarningsPage from "./seller/earnings/page";
import ProviderAppointmentsPage from "./provider/appointments/page";
import ProviderEarningsPage from "./provider/earnings/page";
import ProviderVerificationPage from "./provider/verification/page";
import BusinessInquiriesPage from "./business/inquiries/page";
import BusinessTeamPage from "./business/team/page";

const useAuthMock = vi.fn();
vi.mock("@/components/auth/auth-provider", () => ({
  useAuth: () => useAuthMock(),
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/dashboard/freelancer",
  useParams: () => ({}),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children?: React.ReactNode; [k: string]: unknown }) => (<a href={href} {...rest}>{children}</a>),
}));
vi.mock("@/app/dashboard/capabilities", () => ({
  useDashboardCapabilities: () => ({
    seller: { status: "missing", profile: null },
    provider: { status: "missing", profile: null },
    refresh: vi.fn(),
  }),
  DashboardCapabilitiesProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/lib/marketplace/client", () => ({
  listMyServices: vi.fn(async () => ({ items: [], meta: { total: 0, page: 1, totalPages: 1 } })),
  deleteService: vi.fn(async () => undefined),
  listCategories: vi.fn(async () => []),
  listServices: vi.fn(async () => ({ items: [], meta: { total: 0, page: 1, totalPages: 1 } })),
}));

function payloadFor(url: string) {
  const base = {
    items: [], total: 0, count: 0,
    availableCents: 0, totalEarnedCents: 0, reservedCents: 0, reversedCents: 0,
    currency: "BDT", meta: { total: 0, page: 1, totalPages: 1 },
    totals: { grossAmountCents: 0, platformFeeCents: 0, netAmountCents: 0 },
  };
  if (url.includes("unread-count")) return { count: 0, unreadCount: 0 };
  return base;
}

async function expectNoAxeViolations(container: HTMLElement) {
  const main = container.querySelector("main") ?? container;
  const results = await axe.run(main, { resultTypes: ["violations"] });
  const summary = results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join("; ")}`);
  expect(summary).toEqual([]);
}

const cases: Array<{ name: string; heading: RegExp; render: () => React.JSX.Element; labelText?: string }> = [
  { name: "freelancer workspace", heading: /Freelancer workspace/, render: () => <FreelancerWorkspacePage /> },
  { name: "freelancer services", heading: /My services/, render: () => <FreelancerServicesPage /> },
  { name: "freelancer bookings", heading: /./, render: () => <FreelancerBookingsPage /> },
  { name: "freelancer proposals", heading: /My proposals/, render: () => <FreelancerProposalsPage /> },
  { name: "freelancer contracts", heading: /./, render: () => <FreelancerContractsPage /> },
  { name: "freelancer orders", heading: /./, render: () => <FreelancerOrdersPage /> },
  { name: "freelancer earnings", heading: /./, render: () => <FreelancerEarningsPage /> },
  { name: "seller home (setup state)", heading: /Seller dashboard/, render: () => <SellerHomePage /> },
  { name: "seller products", heading: /My products/, render: () => <SellerProductsPage /> },
  { name: "seller earnings", heading: /Seller earnings/, render: () => <SellerEarningsPage /> },
  { name: "provider appointments", heading: /Appointments/, render: () => <ProviderAppointmentsPage /> },
  { name: "provider earnings", heading: /Appointment provider earnings/, render: () => <ProviderEarningsPage /> },
  { name: "provider verification", heading: /Provider verification/, render: () => <ProviderVerificationPage /> },
  { name: "business inquiries", heading: /./, render: () => <BusinessInquiriesPage /> },
  { name: "business team", heading: /Business team/, render: () => <BusinessTeamPage />, labelText: "User email" },
];

describe("Wave 4 workspace axe regression", () => {
  beforeEach(() => {
    useAuthMock.mockReset();
    useAuthMock.mockReturnValue({ user: { id: "free-1", role: "FREELANCER", email: "f@test.local", name: "Phase4 Freelancer" }, status: "authenticated", isLoading: false });
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const payload = payloadFor(String(input));
      return { ok: true, status: 200, json: async () => payload, text: async () => JSON.stringify(payload) };
    }));
  });

  for (const c of cases) {
    it(`${c.name} is axe-clean`, async () => {
      const { container } = render(c.render());
      expect(await screen.findByRole("heading", { level: 1, name: c.heading })).toBeInTheDocument();
      if (c.labelText) expect(screen.getByLabelText(c.labelText)).toBeInTheDocument();
      if (c.name === "freelancer workspace") {
        expect(screen.getByRole("link", { name: /AI Assistant/ })).toHaveAttribute("href", "/dashboard/ai-chat");
      }
      await expectNoAxeViolations(container);
    });
  }
});
