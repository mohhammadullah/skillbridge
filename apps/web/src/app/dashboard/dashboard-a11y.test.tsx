import { render, screen } from "@testing-library/react";
import * as axe from "axe-core";
import { describe, expect, it, vi, beforeEach } from "vitest";
import DashboardPage from "./page";
import CustomerDisputesPage from "./customer/disputes/page";

const useAuthMock = vi.fn();
vi.mock("@/components/auth/auth-provider", () => ({
  useAuth: () => useAuthMock(),
}));
vi.mock("./capabilities", () => ({
  useDashboardCapabilities: () => ({
    seller: { status: "missing", profile: null },
    provider: { status: "missing", profile: null },
  }),
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/dashboard",
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children?: React.ReactNode }) => <a href={href}>{children}</a>,
}));

async function expectNoAxeViolations(container: HTMLElement) {
  const main = container.querySelector("main") ?? container;
  const results = await axe.run(main, { resultTypes: ["violations"] });
  const summary = results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join("; ")}`);
  expect(summary).toEqual([]);
}

describe("customer dashboard axe regression (Phase 9)", () => {
  beforeEach(() => {
    useAuthMock.mockReset();
    useAuthMock.mockReturnValue({ user: { id: "cust-1", role: "CUSTOMER", email: "c@test.local", name: "Phase4 Customer" }, status: "authenticated", isLoading: false });
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const payload = url.includes("/api/disputes/me") ? { items: [] } : {};
      return { ok: true, status: 200, json: async () => payload };
    }));
  });

  it("customer dashboard home has zero axe violations", async () => {
    const { container } = render(<main><DashboardPage /></main>);
    expect(await screen.findByText("Needs attention")).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("customer disputes page has zero axe violations and labelled controls", async () => {
    const { container } = render(<main><CustomerDisputesPage /></main>);
    expect(await screen.findByText("Open a dispute")).toBeInTheDocument();
    expect(screen.getByLabelText("Reason")).toBeInTheDocument();
    expect(screen.getByLabelText(/Order ID/)).toBeInTheDocument();
    expect(screen.getByLabelText("Description")).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });
});
