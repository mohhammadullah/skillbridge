import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { SiteHeader } from "./site-header";

const useAuthMock = vi.fn();
vi.mock("@/components/auth/auth-provider", () => ({
  useAuth: () => useAuthMock(),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children?: React.ReactNode }) => <a href={href}>{children}</a>,
}));

describe("SiteHeader auth CTA states", () => {
  beforeEach(() => {
    useAuthMock.mockReset();
  });

  it("shows loading placeholder while session is loading", () => {
    useAuthMock.mockReturnValue({ user: null, status: "loading", isLoading: true });
    const { container } = render(<SiteHeader />);
    expect(screen.queryByText("Sign in")).not.toBeInTheDocument();
    expect(screen.queryByText("Get started")).not.toBeInTheDocument();
    // Decorative skeletons are hidden from AT (aria-hidden), never labelled.
    expect(container.querySelectorAll('div[aria-hidden="true"]').length).toBeGreaterThan(0);
  });

  it("shows guest CTAs when unauthenticated", () => {
    useAuthMock.mockReturnValue({ user: null, status: "unauthenticated", isLoading: false });
    render(<SiteHeader />);
    expect(screen.getAllByText("Sign in").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Get started").length).toBeGreaterThan(0);
    expect(screen.queryByText("Dashboard")).not.toBeInTheDocument();
  });

  it("shows Dashboard (not guest CTAs) when authenticated", () => {
    useAuthMock.mockReturnValue({ user: { id: "u1", role: "CUSTOMER", email: "c@test.local" }, status: "authenticated", isLoading: false });
    render(<SiteHeader />);
    expect(screen.getAllByText("Dashboard").length).toBeGreaterThan(0);
    expect(screen.queryByText("Sign in")).not.toBeInTheDocument();
    expect(screen.queryByText("Get started")).not.toBeInTheDocument();
  });
});
