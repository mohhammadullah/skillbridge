"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ChatStreamParser, type ChatStreamEvent } from "@/components/ai/chat-stream";
import { Dialog } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";

const SELECTED_CHAT_KEY = "skillbridge-ai-chat-selected";

type Conversation = {
  id: string;
  title: string | null;
  createdAt: string;
  updatedAt: string;
  _count?: { messages: number };
};
type ChatMessage = { id: string; role: "USER" | "ASSISTANT"; content: string; status: string; createdAt: string };
type AiStatus = { enabled: boolean; configured: boolean; chat?: { enabled: boolean; configured: boolean; provider: string; model: string } };

export default function AiChatPage() {
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [streamingText, setStreamingText] = useState("");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState<string | null>(null);
  const [loadingConvs, setLoadingConvs] = useState(true);
  const threadRef = useRef<HTMLDivElement>(null);

  const rememberSelected = useCallback((id: string | null) => {
    try {
      if (id) window.sessionStorage.setItem(SELECTED_CHAT_KEY, id);
      else window.sessionStorage.removeItem(SELECTED_CHAT_KEY);
    } catch {
      // Session storage unavailable (private mode): selection simply won't persist.
    }
  }, []);

  const chatEnabled = Boolean(status?.chat?.enabled);

  const loadConversations = useCallback(async (): Promise<Conversation[]> => {
    const res = await fetch("/api/ai/chat/conversations?limit=50", { cache: "no-store" });
    const data = (await res.json().catch(() => null)) as Conversation[] | null;
    if (res.ok && Array.isArray(data)) {
      setConversations(data);
      return data;
    }
    return [];
  }, []);

  const loadConversation = useCallback(async (id: string) => {
    const res = await fetch(`/api/ai/chat/conversations/${id}`, { cache: "no-store" });
    const data = (await res.json().catch(() => null)) as ({ messages?: ChatMessage[] } | null);
    if (res.ok && data) setMessages(Array.isArray(data.messages) ? data.messages : []);
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const [statusRes, list] = await Promise.all([
          fetch("/api/ai/status", { cache: "no-store" }).catch(() => null),
          loadConversations(),
        ]);
        const data = (await statusRes?.json().catch(() => null)) as AiStatus | null;
        if (data) setStatus(data);
        // Restore the conversation open before navigating away (same browser tab session).
        let stored: string | null = null;
        try { stored = window.sessionStorage.getItem(SELECTED_CHAT_KEY); } catch { stored = null; }
        if (stored && list.some((c) => c.id === stored)) {
          setSelectedId(stored);
          await loadConversation(stored);
        }
      } finally {
        setLoadingConvs(false);
      }
    })();
  }, [loadConversations, loadConversation]);

  useEffect(() => {
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    threadRef.current?.scrollTo?.({ top: threadRef.current.scrollHeight, behavior: reduce ? "auto" : "smooth" });
  }, [messages, streamingText]);

  async function createConversation() {
    const res = await fetch("/api/ai/chat/conversations", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({}) });
    const data = (await res.json().catch(() => null)) as Conversation | null;
    if (!res.ok || !data) {
      setError((data as { message?: string } | null)?.message ?? "Could not start a new chat.");
      return;
    }
    setConversations((prev) => [data, ...prev]);
    setSelectedId(data.id);
    rememberSelected(data.id);
    setMessages([]);
  }

  async function selectConversation(id: string) {
    setSelectedId(id);
    rememberSelected(id);
    setError(null);
    await loadConversation(id);
  }

  async function renameConversation(id: string) {
    const title = renameDraft?.trim();
    if (!title) return;
    const res = await fetch(`/api/ai/chat/conversations/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ title }) });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as { message?: string } | null;
      setError(data?.message ?? "Could not rename the chat.");
      return;
    }
    setRenameDraft(null);
    await loadConversations();
  }

  const [confirmDelete, setConfirmDelete] = useState<{ kind: "one"; id: string } | { kind: "all" } | null>(null);

  async function deleteConversation(id: string) {
    const res = await fetch(`/api/ai/chat/conversations/${id}`, { method: "DELETE" });
    if (!res.ok) {
      setError("Could not delete the conversation.");
      return;
    }
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (selectedId === id) {
      setSelectedId(null);
      rememberSelected(null);
      setMessages([]);
    }
  }

  async function deleteAllMine() {
    const res = await fetch("/api/ai/chat/conversations", { method: "DELETE" });
    if (!res.ok) {
      setError("Could not delete conversations.");
      return;
    }
    setConversations([]);
    setSelectedId(null);
    rememberSelected(null);
    setMessages([]);
  }

  async function send(event: React.FormEvent) {
    event.preventDefault();
    const content = draft.trim();
    if (!content || busy || !chatEnabled) return;
    let conversationId = selectedId;
    if (!conversationId) {
      const res = await fetch("/api/ai/chat/conversations", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title: content.slice(0, 60) }) });
      const data = (await res.json().catch(() => null)) as Conversation | null;
      if (!res.ok || !data) {
        setError("Could not start a new chat.");
        return;
      }
      conversationId = data.id;
      setSelectedId(data.id);
      rememberSelected(data.id);
      setConversations((prev) => [data, ...prev]);
    }
    setBusy(true);
    setError(null);
    setDraft("");
    setStreamingText("");
    setMessages((prev) => [...prev, { id: `local-${Date.now()}`, role: "USER", content, status: "COMPLETED", createdAt: new Date().toISOString() }]);
    try {
      const res = await fetch(`/api/ai/chat/conversations/${conversationId}/messages`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ content }) });
      if (!res.ok || !res.body) {
        const data = (await res.json().catch(() => null)) as { message?: string } | null;
        throw new Error(data?.message ?? "AI chat is unavailable right now.");
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      const parser = new ChatStreamParser();
      let accumulated = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const events = parser.push(decoder.decode(value, { stream: true }));
        for (const evt of events as ChatStreamEvent[]) {
          if (evt.type === "delta") {
            accumulated += evt.text;
            setStreamingText(accumulated);
          } else if (evt.type === "error") {
            throw new Error(evt.message);
          }
        }
      }
      await loadConversation(conversationId);
      await loadConversations();
    } catch (e) {
      setError(e instanceof Error ? e.message : "AI chat is unavailable right now.");
      // Keep the failed text in the composer so the user can retry without retyping.
      setDraft((prev) => prev || content);
      await loadConversation(conversationId);
    } finally {
      setBusy(false);
      setStreamingText("");
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">AI Assistant</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">AI Chat</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Ask anything in English or Bengali, or get help with SkillBridge services, bookings, and your account activity. Chats are private to your account.</p>
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {status && !chatEnabled ? <Alert>AI Chat is not available yet. This feature is still being rolled out.</Alert> : null}

      <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
        <aside className="space-y-2" aria-label="Your AI conversations">
          <div className="flex gap-2">
            <Button type="button" className="flex-1" onClick={() => void createConversation()}>New chat</Button>
            {conversations.length > 0 ? <Button type="button" variant="outline" onClick={() => setConfirmDelete({ kind: "all" })}>Delete all</Button> : null}
          </div>
          {loadingConvs ? <div className="space-y-2" aria-hidden="true">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-14 rounded-lg border border-border" />)}</div> : null}
          {!loadingConvs && conversations.length === 0 ? <p className="text-sm text-muted-foreground">No conversations yet. Start a new chat below.</p> : null}
          <div className="space-y-1">
            {conversations.map((c) => (
              <div key={c.id} className={selectedId === c.id ? "rounded-lg border border-primary bg-accent-soft p-2" : "rounded-lg border border-border p-2"}>
                {renameDraft !== null && selectedId === c.id ? (
                  <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void renameConversation(c.id); }}>
                    <Label htmlFor={`rename-${c.id}`}>Chat title</Label>
                    <Input id={`rename-${c.id}`} value={renameDraft} onChange={(e) => setRenameDraft(e.target.value)} maxLength={120} />
                    <div className="flex gap-2">
                      <Button type="submit" size="sm">Save</Button>
                      <Button type="button" size="sm" variant="outline" onClick={() => setRenameDraft(null)}>Cancel</Button>
                    </div>
                  </form>
                ) : (
                  <>
                    <button type="button" aria-current={selectedId === c.id ? "true" : undefined} className="block w-full text-left text-sm font-medium text-navy" onClick={() => void selectConversation(c.id)}>{c.title?.trim() || "New conversation"}</button>
                    <div className="mt-1 flex gap-2">
                      <Button type="button" size="sm" variant="ghost" onClick={() => { setSelectedId(c.id); setRenameDraft(c.title ?? ""); }}>Rename</Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setConfirmDelete({ kind: "one", id: c.id })}>Delete</Button>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </aside>

        <Card>
          <CardContent className="space-y-4 p-5">
            <div ref={threadRef} role="log" aria-live="polite" aria-label="Conversation" className="min-h-[320px] max-h-[52vh] space-y-3 overflow-y-auto pr-1">
              {messages.length === 0 && !streamingText ? <p className="text-sm text-muted-foreground">Send a message to start. You can ask in English or Bengali — for example, “Find a logo designer in Dhaka” or “আমার বুকিংগুলো দেখাও”.</p> : null}
              {messages.map((m) => (
                <div key={m.id} className={m.role === "USER" ? "flex justify-end" : "flex justify-start"}>
                  <p dir="auto" lang={/[\u0980-\u09FF]/.test(m.content) ? "bn" : undefined} className={m.role === "USER" ? "max-w-[85%] whitespace-pre-wrap rounded-2xl bg-navy px-4 py-2.5 text-sm leading-6 text-white" : "max-w-[85%] whitespace-pre-wrap rounded-2xl bg-muted px-4 py-2.5 text-sm leading-6 text-navy"}>
                    {m.content}
                  </p>
                </div>
              ))}
              {streamingText ? (
                <div className="flex justify-start">
                  <p dir="auto" className="max-w-[85%] whitespace-pre-wrap rounded-2xl bg-muted px-4 py-2.5 text-sm leading-6 text-navy">{streamingText}</p>
                </div>
              ) : null}
              {busy && !streamingText ? <p className="text-sm text-muted-foreground">Thinking…</p> : null}
            </div>
            <form onSubmit={send} className="space-y-2 border-t border-border pt-4">
              <Label htmlFor="ai-chat-message">Message</Label>
              <div className="flex gap-2">
                <Input id="ai-chat-message" placeholder={chatEnabled ? "Type your message…" : "AI Chat is not available yet"} value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={4000} disabled={!chatEnabled || busy} />
                <Button type="submit" disabled={!chatEnabled || busy || !draft.trim()}>{busy ? "Sending…" : "Send"}</Button>
              </div>
              <p className="text-xs text-muted-foreground">AI can make mistakes. It cannot book, pay, refund, or change your account — use the dashboard actions for those.</p>
            </form>
          </CardContent>
        </Card>
      </div>
      <Dialog
        open={confirmDelete !== null}
        onClose={() => setConfirmDelete(null)}
        title={confirmDelete?.kind === "all" ? "Delete all AI conversations?" : "Delete this AI conversation?"}
        description="This cannot be undone."
        confirmLabel="Delete"
        confirmVariant="danger"
        onConfirm={() => {
          const target = confirmDelete;
          setConfirmDelete(null);
          if (!target) return;
          void (target.kind === "all" ? deleteAllMine() : deleteConversation(target.id));
        }}
      />
    </div>
  );
}
