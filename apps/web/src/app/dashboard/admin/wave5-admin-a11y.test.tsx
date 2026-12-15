import { fireEvent, render, screen } from "@testing-library/react";
import * as axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AdminLayout from "./layout";
import AdminVerificationsPage from "./verifications/page";
import AdminCategoriesPage from "./categories/page";
import AdminServicesPage from "./services/page";
import AdminReviewsPage from "./reviews/page";
import AdminReportsPage from "./reports/page";
import AdminLocalBusinessesPage from "./local-businesses/page";
import AdminReconciliationPage from "./reconciliation/page";
import AdminAuditLogsPage from "./audit-logs/page";

const useAuthMock = vi.fn();
vi.mock("@/components/auth/auth-provider", () => ({
  useAuth: () => useAuthMock(),
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/dashboard/admin",
  useParams: () => ({}),
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children?: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("@/lib/marketplace/client", () => ({
  listPendingServices: vi.fn(async () => ({ items: [] })),
  approveService: vi.fn(async () => undefined),
  rejectService: vi.fn(async () => undefined),
}));

function jsonResponse(payload: unknown) {
  return { ok: true, status: 200, json: async () => payload, text: async () => JSON.stringify(payload) };
}

function routeFetch(url: string) {
  if (url.includes("/api/marketplace/categories")) {
    return jsonResponse([{ id: "cat-1", name: "Empty Category", slug: "empty-category", description: null, _count: { services: 0 } }]);
  }
  if (url.includes("/api/admin/local-businesses")) return jsonResponse([]);
  if (url.includes("/api/reconciliation") || url.includes("/api/admin/reconciliation")) return jsonResponse({ items: [], runs: [] });
  return jsonResponse({ items: [], total: 0, logs: [], entries: [] });
}

async function expectNoAxeViolations(container: HTMLElement) {
  const main = container.querySelector("main") ?? container;
  const results = await axe.run(main, { resultTypes: ["violations"] });
  const summary = results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join("; ")}`);
  expect(summary).toEqual([]);
}

function mockDialog() {
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.setAttribute("open", ""); });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) { this.removeAttribute("open"); });
}

describe("Wave 5 admin axe + authorization", () => {
  beforeEach(() => {
    useAuthMock.mockReset();
    mockDialog();
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => routeFetch(String(input))));
  });

  function asAdmin() {
    useAuthMock.mockReturnValue({ user: { id: "admin-1", role: "ADMIN", email: "staging-admin@skillbridge.test" }, status: "authenticated", isLoading: false });
  }

  it("admin layout denies non-admin roles (forbidden state, children hidden)", async () => {
    useAuthMock.mockReturnValue({ user: { id: "cust-1", role: "CUSTOMER", email: "c@test.local" }, status: "authenticated", isLoading: false });
    const { container } = render(<AdminLayout><p>SECRET ADMIN CONTENT</p></AdminLayout>);
    expect(await screen.findByText("Access denied")).toBeInTheDocument();
    expect(screen.queryByText("SECRET ADMIN CONTENT")).not.toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("verifications page is axe-clean with a labelled status filter", async () => {
    asAdmin();
    const { container } = render(<AdminVerificationsPage />);
    expect(await screen.findByLabelText("Filter by status")).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("categories page renders a semantic table and delete opens a Dialog", async () => {
    asAdmin();
    const { container } = render(<AdminCategoriesPage />);
    expect(await screen.findByText("Empty Category")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Category" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent('Delete category "Empty Category"?');
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await expectNoAxeViolations(container);
  });

  it("services moderation page is axe-clean", async () => {
    asAdmin();
    const { container } = render(<AdminServicesPage />);
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("reviews moderation page is axe-clean", async () => {
    asAdmin();
    const { container } = render(<AdminReviewsPage />);
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("reports moderation page is axe-clean", async () => {
    asAdmin();
    const { container } = render(<AdminReportsPage />);
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("local businesses moderation page is axe-clean", async () => {
    asAdmin();
    const { container } = render(<AdminLocalBusinessesPage />);
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("reconciliation page is axe-clean with labelled filters", async () => {
    asAdmin();
    const { container } = render(<AdminReconciliationPage />);
    expect(await screen.findByLabelText("Severity")).toBeInTheDocument();
    expect(screen.getByLabelText("Review state")).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("audit logs page is axe-clean", async () => {
    asAdmin();
    const { container } = render(<AdminAuditLogsPage />);
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });
});
