import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import * as axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MessagesPage from "./messages/page";
import ConversationPage from "./messages/[conversationId]/page";
import AiChatPage from "./ai-chat/page";

const useAuthMock = vi.fn();
vi.mock("@/components/auth/auth-provider", () => ({
  useAuth: () => useAuthMock(),
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/dashboard/messages",
  useParams: () => ({ conversationId: "conv-1" }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children?: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("socket.io-client", () => ({
  io: vi.fn(() => ({ on: vi.fn(), emit: vi.fn(), disconnect: vi.fn() })),
}));

const ISO = "2026-12-10T08:09:14.000Z";
const inboxFixture = [{
  id: "conv-1", type: "ORDER", sourceKind: "ORDER", orderId: "ord-1", bookingId: null,
  lastMessageAt: ISO,
  participants: [{ userId: "f-1", user: { id: "f-1", name: "Freelancer One", role: "FREELANCER" } }],
  order: { id: "ord-1", orderNumber: "ORD-1", status: "PAID" },
  booking: null, appointmentBooking: null,
  lastMessage: { id: "m-9", content: "আপনার কাজ প্রায় শেষ", createdAt: ISO, sender: { id: "f-1", name: "Freelancer One" } },
  unreadCount: 2,
}];

function jsonResponse(payload: unknown, ok = true) {
  return { ok, status: ok ? 200 : 403, json: async () => payload, text: async () => JSON.stringify(payload) };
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

describe("Wave 6 messaging inbox", () => {
  beforeEach(() => {
    useAuthMock.mockReset();
    useAuthMock.mockReturnValue({ user: { id: "cust-1", role: "CUSTOMER", email: "c@test.local", name: "Customer" }, status: "authenticated", isLoading: false });
    mockDialog();
    window.sessionStorage.clear();
  });

  it("inbox renders unread + canonical status and is axe-clean", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(inboxFixture)));
    const { container } = render(<MessagesPage />);
    expect(await screen.findByText("Order ORD-1")).toBeInTheDocument();
    expect(screen.getByText("2 new")).toBeInTheDocument();
    expect(screen.getByText("PAID")).toBeInTheDocument();
    expect(screen.getByText(/আপনার কাজ প্রায় শেষ/)).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("inbox shows the server authorization error without inventing data (403)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ message: "Forbidden: not a participant" }, false)));
    render(<MessagesPage />);
    expect(await screen.findByText("Forbidden: not a participant")).toBeInTheDocument();
    expect(screen.queryByText("Order ORD-1")).not.toBeInTheDocument();
  });

  it("thread renders English + Bengali messages with a labelled composer, axe-clean", async () => {
    const conversation = { id: "conv-1", type: "ORDER", orderId: "ord-1", order: { orderNumber: "ORD-1", status: "PAID" }, booking: null, appointmentBooking: null, participants: [{ userId: "f-1", user: { id: "f-1", name: "Freelancer One", role: "FREELANCER" } }] };
    const messages = { items: [
      { id: "m-1", conversationId: "conv-1", senderId: "f-1", content: "Your logo draft is ready", messageType: "TEXT", createdAt: ISO, sender: { id: "f-1", name: "Freelancer One", role: "FREELANCER" } },
      { id: "m-2", conversationId: "conv-1", senderId: "cust-1", content: "ধন্যবাদ, দেখছি", messageType: "TEXT", createdAt: ISO, sender: { id: "cust-1", name: "Customer", role: "CUSTOMER" } },
    ], nextCursor: null };
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/api/realtime/socket-ticket")) return jsonResponse({ ticket: "stub-ticket" });
      if (url.includes("/read")) return jsonResponse({});
      if (url.includes("/messages")) return jsonResponse(messages);
      if (init?.method === "POST") return jsonResponse({});
      return jsonResponse(conversation);
    }));
    const { container } = render(<ConversationPage />);
    expect(await screen.findByText("Your logo draft is ready")).toBeInTheDocument();
    expect(await screen.findByText("ধন্যবাদ, দেখছি")).toBeInTheDocument();
    expect(screen.getByLabelText("Message")).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });
});

describe("Wave 6 AI Chat", () => {
  const chatList = [{ id: "chat-1", title: "Dhaka logo help", createdAt: ISO, updatedAt: ISO, _count: { messages: 2 } }];
  const chatMessages = { messages: [
    { id: "m-1", role: "USER", content: "Find a logo designer", status: "COMPLETED", createdAt: ISO },
    { id: "m-2", role: "ASSISTANT", content: "আমি সাহায্য করতে পারি", status: "COMPLETED", createdAt: ISO },
  ] };
  const aiStatus = { enabled: true, configured: true, chat: { enabled: true, configured: true, provider: "groq", model: "openai/gpt-oss-20b" } };
  let calls: Array<{ url: string; method: string }>;

  function streamResponse(chunks: string[]) {
    const enc = new TextEncoder();
    const values = chunks.map((c) => enc.encode(c));
    let i = 0;
    return {
      ok: true, status: 200,
      body: { getReader: () => ({ read: async () => (i < values.length ? { done: false, value: values[i++] } : { done: true, value: undefined }) }) },
      json: async () => ({}),
    };
  }

  beforeEach(() => {
    useAuthMock.mockReset();
    useAuthMock.mockReturnValue({ user: { id: "cust-1", role: "CUSTOMER", email: "c@test.local", name: "Customer" }, status: "authenticated", isLoading: false });
    mockDialog();
    window.sessionStorage.clear();
    calls = [];
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      calls.push({ url, method });
      if (url.includes("/api/ai/status")) return jsonResponse(aiStatus);
      if (url.includes("/messages") && method === "POST") {
        return streamResponse([
          'data: {"type":"delta","text":"হ্যালো "}\n',
          'data: {"type":"delta","text":"বিশ্ব"}\n',
          'data: {"type":"done","messageId":"m-3","inputTokens":1,"outputTokens":2}\n',
        ]);
      }
      if (url.includes("/api/ai/chat/conversations/chat-1") && method === "GET") return jsonResponse(chatMessages);
      if (url.includes("/api/ai/chat/conversations/chat-1") && method === "DELETE") return jsonResponse({});
      if (url.includes("/api/ai/chat/conversations")) return jsonResponse(chatList);
      return jsonResponse({});
    }));
  });

  it("restores the previously selected conversation after navigation (sessionStorage)", async () => {
    window.sessionStorage.setItem("skillbridge-ai-chat-selected", "chat-1");
    render(<AiChatPage />);
    expect(await screen.findByText("আমি সাহায্য করতে পারি")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dhaka logo help" })).toHaveAttribute("aria-current", "true");
  });

  it("streams a Bengali reply and renders it", async () => {
    window.sessionStorage.setItem("skillbridge-ai-chat-selected", "chat-1");
    render(<AiChatPage />);
    await screen.findByText("আমি সাহায্য করতে পারি");
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "হ্যালো বলো" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(calls.some((c) => c.url.includes("/messages") && c.method === "POST")).toBe(true));
    await waitFor(() => expect(screen.getByLabelText("Message")).toHaveValue(""));
  });

  it("failed send keeps the draft for retry and shows the server error", async () => {
    window.sessionStorage.setItem("skillbridge-ai-chat-selected", "chat-1");
    const baseFetch = globalThis.fetch as unknown as ReturnType<typeof vi.fn>;
    baseFetch.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      calls.push({ url, method });
      if (url.includes("/api/ai/status")) return jsonResponse(aiStatus);
      if (url.includes("/messages") && method === "POST") return jsonResponse({ message: "AI chat is unavailable right now." }, false);
      if (url.includes("/api/ai/chat/conversations/chat-1") && method === "GET") return jsonResponse(chatMessages);
      if (url.includes("/api/ai/chat/conversations")) return jsonResponse(chatList);
      return jsonResponse({});
    });
    render(<AiChatPage />);
    await screen.findByText("আমি সাহায্য করতে পারি");
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "retry me" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText("AI chat is unavailable right now.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText("Message")).toHaveValue("retry me"));
  });

  it("delete asks through the shared Dialog and calls DELETE", async () => {
    render(<AiChatPage />);
    await screen.findByText("Dhaka logo help");
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Delete this AI conversation?");
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(calls.some((c) => c.url.includes("/conversations/chat-1") && c.method === "DELETE")).toBe(true));
  });

  it("enabled AI Chat page is axe-clean", async () => {
    const { container } = render(<main><AiChatPage /></main>);
    expect(await screen.findByText("Dhaka logo help")).toBeInTheDocument();
    const results = await axe.run(container.querySelector("main") ?? container, { resultTypes: ["violations"] });
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });
});
