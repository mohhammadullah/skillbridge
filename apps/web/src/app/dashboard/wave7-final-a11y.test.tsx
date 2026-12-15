import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RequireAuth } from "@/components/auth/require-auth";
import { LoginForm } from "@/components/auth/login-form";
import ProviderAvailabilityPage from "./provider/availability/page";
import ProviderAppointmentServicesPage from "./provider/appointment-services/page";
import BusinessProfilePage from "./business/profile/page";
import BusinessInquiriesPage from "./business/inquiries/page";
import SellerOrdersPage from "./seller/orders/page";
import CartPage from "./customer/cart/page";
import InvoicePage from "./invoices/[paymentId]/page";
import ProfilePage from "./profile/page";

const useAuthMock = vi.fn();
const replaceMock = vi.fn();
vi.mock("@/components/auth/auth-provider", () => ({
  useAuth: () => useAuthMock(),
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: replaceMock, refresh: vi.fn() }),
  usePathname: () => "/dashboard",
  useParams: () => ({ id: "x-1", paymentId: "pay-1", providerId: "prov-1", businessId: "biz-1", conversationId: "conv-1", orderId: "ord-1", productId: "prod-1" }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children?: React.ReactNode }) => <a href={href}>{children}</a>,
}));

const ISO = "2026-12-10T08:09:14.000Z";

function jsonResponse(payload: unknown) {
  return { ok: true, status: 200, json: async () => payload, text: async () => JSON.stringify(payload) };
}

function routeFetch(url: string) {
  if (url.includes("/api/cart")) return jsonResponse({ subtotalCents: 0, currency: "BDT", items: [] });
  if (url.includes("/invoice")) {
    return jsonResponse({
      invoiceNumber: "INV-TEST-1", issuedAt: ISO, isTestMode: true, watermark: "TEST MODE", paymentId: "pay-1",
      provider: "stripe", status: "SUCCEEDED", currency: "BDT", grossCents: 10000, platformFeeCents: 200,
      platformFeeBps: 200, netCents: 9800, buyer: { id: "c-1", name: "Customer", email: "c@test.local" },
      payee: { id: "f-1", name: "Freelancer", email: "f@test.local" }, refunds: [],
    });
  }
  if (url.includes("/availability")) return jsonResponse({ rules: [], overrides: [], blockedPeriods: [], profile: { timezone: "Asia/Dhaka" } });
  if (url.includes("/api/local-businesses/me")) return jsonResponse([]);
  return jsonResponse({ items: [], total: 0, rules: [], overrides: [], blockedPeriods: [] });
}

async function expectNoAxeViolations(container: HTMLElement) {
  const main = container.querySelector("main") ?? container;
  const results = await axe.run(main, { resultTypes: ["violations"] });
  const summary = results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join("; ")}`);
  expect(summary).toEqual([]);
}

describe("Wave 7 final audit (uncovered routes + auth states + keyboard)", () => {
  beforeEach(() => {
    useAuthMock.mockReset();
    replaceMock.mockReset();
    useAuthMock.mockReturnValue({ user: { id: "free-1", role: "FREELANCER", email: "f@test.local", name: "Freelancer" }, status: "authenticated", isLoading: false });
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => routeFetch(String(input))));
  });

  it("provider availability is axe-clean with labelled day/rule controls", async () => {
    const { container } = render(<ProviderAvailabilityPage />);
    expect(await screen.findByLabelText(/^Day/)).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("provider appointment-services is axe-clean", async () => {
    const { container } = render(<ProviderAppointmentServicesPage />);
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("business profile is axe-clean", async () => {
    const { container } = render(<BusinessProfilePage />);
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("business inquiries is axe-clean", async () => {
    const { container } = render(<BusinessInquiriesPage />);
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("seller orders is axe-clean", async () => {
    const { container } = render(<SellerOrdersPage />);
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("customer cart is axe-clean", async () => {
    const { container } = render(<CartPage />);
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("invoice page renders the test-mode fixture and is axe-clean", async () => {
    const { container } = render(<InvoicePage />);
    expect(await screen.findByText(/INV-TEST-1/)).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("profile page is axe-clean", async () => {
    const { container } = render(<ProfilePage />);
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("RequireAuth shows an accessible loading state while checking the session", async () => {
    useAuthMock.mockReturnValue({ user: null, status: "loading", isLoading: true });
    const { container } = render(<RequireAuth><p>Protected content</p></RequireAuth>);
    expect(await screen.findByText("Checking your session...")).toBeInTheDocument();
    expect(screen.queryByText("Protected content")).not.toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("RequireAuth redirects unauthenticated users to /login without rendering children", async () => {
    useAuthMock.mockReturnValue({ user: null, status: "unauthenticated", isLoading: false });
    render(<RequireAuth><p>Protected content</p></RequireAuth>);
    expect(screen.queryByText("Protected content")).not.toBeInTheDocument();
    expect(replaceMock).toHaveBeenCalledWith("/login");
  });

  it("login form keyboard tab order: email → password → visibility toggle → submit", async () => {
    useAuthMock.mockReturnValue({ login: vi.fn() });
    const user = userEvent.setup();
    render(<LoginForm />);
    const email = screen.getByLabelText("Email address");
    const password = screen.getByLabelText("Password");
    const toggle = screen.getByRole("button", { name: "Show password" });
    const submit = screen.getByRole("button", { name: "Sign in" });
    email.focus();
    expect(document.activeElement).toBe(email);
    await user.tab();
    expect(document.activeElement).toBe(password);
    await user.tab();
    expect(document.activeElement).toBe(toggle);
    await user.tab();
    expect(document.activeElement).toBe(submit);
  });
});
