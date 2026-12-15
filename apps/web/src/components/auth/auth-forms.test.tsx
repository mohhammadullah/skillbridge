import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import * as axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LoginForm } from "./login-form";
import { RegisterForm } from "./register-form";
import { ApiClientError } from "@/lib/api/client";

const loginMock = vi.fn();
const registerMock = vi.fn();
const pushMock = vi.fn();

vi.mock("@/components/auth/auth-provider", () => ({
  useAuth: () => ({ login: loginMock, register: registerMock }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children?: React.ReactNode }) => <a href={href}>{children}</a>,
}));

async function expectNoAxeViolations(container: HTMLElement) {
  const results = await axe.run(container, { resultTypes: ["violations"] });
  const summary = results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join("; ")}`);
  expect(summary).toEqual([]);
}

describe("Wave 2 auth forms", () => {
  beforeEach(() => {
    loginMock.mockReset();
    registerMock.mockReset();
    pushMock.mockReset();
  });

  it("login renders labelled controls and is axe-clean", async () => {
    const { container } = render(<LoginForm />);
    expect(screen.getByLabelText("Email address")).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("login validation errors are wired to their fields", async () => {
    render(<LoginForm />);
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Enter a valid email address")).toBeInTheDocument();
    expect(await screen.findByText("Password is required")).toBeInTheDocument();
    const email = screen.getByLabelText("Email address");
    expect(email).toHaveAttribute("aria-invalid", "true");
    expect(email).toHaveAttribute("aria-describedby", "email-error");
  });

  it("login shows the server error for invalid credentials (no simulated success)", async () => {
    loginMock.mockRejectedValue(new ApiClientError("Invalid email or password", 401));
    render(<LoginForm />);
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "user@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "wrong-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Invalid email or password")).toBeInTheDocument();
    expect(pushMock).not.toHaveBeenCalled();
  });

  it("password visibility toggle flips input type and pressed state", () => {
    render(<LoginForm />);
    const password = screen.getByLabelText("Password");
    expect(password).toHaveAttribute("type", "password");
    const toggle = screen.getByRole("button", { name: "Show password" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(toggle);
    expect(password).toHaveAttribute("type", "text");
    expect(screen.getByRole("button", { name: "Hide password" })).toHaveAttribute("aria-pressed", "true");
  });

  it("register renders labelled role select and is axe-clean", async () => {
    const { container } = render(<RegisterForm />);
    expect(screen.getByLabelText("Full name")).toBeInTheDocument();
    expect(screen.getByLabelText("I am joining as")).toBeInTheDocument();
    expect(screen.getByLabelText("Confirm password")).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("register flags mismatched passwords on the confirm field", async () => {
    render(<RegisterForm />);
    fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "Test User" } });
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "user@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "password123" } });
    fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: "password999" } });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText("Passwords do not match")).toBeInTheDocument();
    expect(screen.getByLabelText("Confirm password")).toHaveAttribute("aria-describedby", "confirmPassword-error");
    expect(registerMock).not.toHaveBeenCalled();
  });

  it("register submits trimmed name, lowercased email and chosen role", async () => {
    registerMock.mockResolvedValue({ id: "u1", role: "FREELANCER" });
    render(<RegisterForm />);
    fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "  Test User  " } });
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "User@Example.COM" } });
    fireEvent.change(screen.getByLabelText("I am joining as"), { target: { value: "FREELANCER" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "password123" } });
    fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: "password123" } });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(registerMock).toHaveBeenCalledWith({
      name: "Test User",
      email: "user@example.com",
      password: "password123",
      role: "FREELANCER",
    }));
    await waitFor(() => expect(pushMock).toHaveBeenCalledWith("/dashboard"));
  });
});
