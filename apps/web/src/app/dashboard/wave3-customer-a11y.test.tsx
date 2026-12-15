import { render, screen } from "@testing-library/react";
import * as axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CustomerWorkspacePage from "./customer/page";
import CustomerBookingsPage from "./customer/bookings/page";
import CustomerOrdersPage from "./customer/orders/page";
import CustomerProductOrdersPage from "./customer/product-orders/page";
import CustomerAppointmentsPage from "./customer/appointments/page";
import CustomerContractsPage from "./customer/contracts/page";
import CustomerPaymentsPage from "./customer/payments/page";
import CustomerReviewsPage from "./customer/reviews/page";
import CustomerReportsPage from "./customer/reports/page";
import MessagesPage from "./messages/page";
import NotificationsPage from "./notifications/page";
import FavoritesPage from "./favorites/page";
import ClientProjectsPage from "./client/projects/page";

const useAuthMock = vi.fn();
vi.mock("@/components/auth/auth-provider", () => ({
  useAuth: () => useAuthMock(),
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/dashboard/customer",
  useParams: () => ({}),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children?: React.ReactNode; [k: string]: unknown }) => (<a href={href} {...rest}>{children}</a>),
}));

function payloadFor(url: string) {
  const base = { items: [], total: 0, count: 0, meta: { total: 0, page: 1, totalPages: 1 } };
  if (url.includes("unread-count")) return { count: 0, unreadCount: 0 };
  if (url.includes("profile") || url.includes("/me")) return { ...base, user: null, profile: null };
  return base;
}

async function expectNoAxeViolations(container: HTMLElement) {
  const main = container.querySelector("main") ?? container;
  const results = await axe.run(main, { resultTypes: ["violations"] });
  const summary = results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join("; ")}`);
  expect(summary).toEqual([]);
}

describe("Wave 3 customer dashboard axe regression", () => {
  beforeEach(() => {
    useAuthMock.mockReset();
    useAuthMock.mockReturnValue({ user: { id: "cust-1", role: "CUSTOMER", email: "c@test.local", name: "Phase4 Customer" }, status: "authenticated", isLoading: false });
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const payload = payloadFor(url);
      return { ok: true, status: 200, json: async () => payload, text: async () => JSON.stringify(payload) };
    }));
  });

  it("customer workspace is axe-clean and links AI Assistant", async () => {
    const { container } = render(<CustomerWorkspacePage />);
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /AI Assistant/ })).toHaveAttribute("href", "/dashboard/ai-chat");
    await expectNoAxeViolations(container);
  });

  it("bookings list is axe-clean", async () => {
    const { container } = render(<CustomerBookingsPage />);
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("orders list is axe-clean", async () => {
    const { container } = render(<CustomerOrdersPage />);
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("product orders list is axe-clean", async () => {
    const { container } = render(<CustomerProductOrdersPage />);
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("appointments list is axe-clean", async () => {
    const { container } = render(<CustomerAppointmentsPage />);
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("contracts list is axe-clean", async () => {
    const { container } = render(<CustomerContractsPage />);
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("payments page is axe-clean", async () => {
    const { container } = render(<CustomerPaymentsPage />);
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("reviews page is axe-clean", async () => {
    const { container } = render(<CustomerReviewsPage />);
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("reports page is axe-clean with labelled selects", async () => {
    const { container } = render(<CustomerReportsPage />);
    expect(await screen.findByLabelText("Target type")).toBeInTheDocument();
    expect(screen.getByLabelText("Reason")).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("messages list is axe-clean", async () => {
    const { container } = render(<MessagesPage />);
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("notifications page is axe-clean", async () => {
    const { container } = render(<NotificationsPage />);
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("favorites page is axe-clean", async () => {
    const { container } = render(<FavoritesPage />);
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("client projects list is axe-clean", async () => {
    const { container } = render(<ClientProjectsPage />);
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });
});
