import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AiSearchBox } from "./ai-search-box";

vi.mock("next/navigation", () => ({
  usePathname: () => "/services",
  useRouter: () => ({ push: vi.fn() }),
}));

describe("AiSearchBox feature flag", () => {
  it("renders nothing while NEXT_PUBLIC_AI_ENABLED is not 'true'", () => {
    const { container } = render(<AiSearchBox />);
    expect(container.querySelector("input")).toBeNull();
    expect(screen.queryByText(/Describe what you need/)).not.toBeInTheDocument();
  });
});
