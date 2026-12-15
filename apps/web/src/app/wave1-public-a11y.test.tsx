import { render, screen } from "@testing-library/react";
import * as axe from "axe-core";
import { Suspense } from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import HomePage from "./page";
import ServicesPage from "./services/page";
import ProductsPage from "./products/page";
import ProjectsPage from "./projects/page";
import AppointmentsPage from "./appointments/page";
import LocalPage from "./local/page";
import TermsPage from "./terms/page";
import PrivacyPage from "./privacy/page";

const useAuthMock = vi.fn();
vi.mock("@/components/auth/auth-provider", () => ({
  useAuth: () => useAuthMock(),
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/",
  useParams: () => ({}),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children?: React.ReactNode; [k: string]: unknown }) => (<a href={href} {...rest}>{children}</a>),
}));
vi.mock("@/lib/marketplace/client", () => ({
  listCategories: vi.fn(async () => []),
  listServices: vi.fn(async () => ({ items: [], meta: { total: 0, page: 1, totalPages: 1 } })),
}));

async function expectNoAxeViolations(container: HTMLElement) {
  const main = container.querySelector("main") ?? container;
  const results = await axe.run(main, { resultTypes: ["violations"] });
  const summary = results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join("; ")}`);
  expect(summary).toEqual([]);
}

describe("Wave 1 public pages axe regression", () => {
  beforeEach(() => {
    useAuthMock.mockReset();
    useAuthMock.mockReturnValue({ user: null, status: "anonymous", isLoading: false });
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ items: [], meta: { total: 0, page: 1, totalPages: 1 } }),
      text: async () => JSON.stringify({ items: [], meta: { total: 0, page: 1, totalPages: 1 } }),
    })));
  });

  it("homepage has zero axe violations", async () => {
    const { container } = render(<HomePage />);
    expect(await screen.findByText("Get real work done.")).toBeInTheDocument();
    expect(screen.getByLabelText("Search services")).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("services page has zero axe violations and labelled filters", async () => {
    const { container } = render(<Suspense><ServicesPage /></Suspense>);
    expect(await screen.findByLabelText(/Category/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Sort by/)).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("products page has zero axe violations and a labelled search", async () => {
    const { container } = render(<ProductsPage />);
    expect(await screen.findByLabelText("Search products")).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("projects page has zero axe violations and a labelled search", async () => {
    const { container } = render(<ProjectsPage />);
    expect(await screen.findByLabelText("Search projects")).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("appointments page has zero axe violations and labelled controls", async () => {
    const { container } = render(<AppointmentsPage />);
    expect(await screen.findByLabelText("Meeting mode")).toBeInTheDocument();
    expect(screen.getByLabelText("City")).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("local marketplace page has zero axe violations and labelled search", async () => {
    const { container } = render(<LocalPage />);
    expect(await screen.findByLabelText("Search businesses")).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("terms and privacy pages have zero axe violations", async () => {
    const terms = render(<TermsPage />);
    expect(screen.getByRole("heading", { name: "Terms of Service" })).toBeInTheDocument();
    await expectNoAxeViolations(terms.container);
    terms.unmount();
    const privacy = render(<PrivacyPage />);
    expect(screen.getByRole("heading", { name: "Privacy Policy" })).toBeInTheDocument();
    await expectNoAxeViolations(privacy.container);
  });
});
