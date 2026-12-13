import { render, screen } from "@testing-library/react";
import * as axe from "axe-core";
import { describe, expect, it, vi, beforeEach } from "vitest";
import AiChatPage from "./page";

describe("AI Chat page (disabled state)", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const payload = url.includes("/api/ai/status")
        ? { enabled: false, configured: false, chat: { enabled: false, configured: false, provider: "groq", model: "openai/gpt-oss-20b" } }
        : [];
      return { ok: true, status: 200, json: async () => payload };
    }));
  });

  it("shows the not-available notice, disables the composer, and has zero axe violations", async () => {
    const { container } = render(<main><AiChatPage /></main>);
    expect(await screen.findByText(/AI Chat is not available yet/)).toBeInTheDocument();
    expect(screen.getByLabelText("Message")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
    const results = await axe.run(container.querySelector("main") ?? container, { resultTypes: ["violations"] });
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });
});
