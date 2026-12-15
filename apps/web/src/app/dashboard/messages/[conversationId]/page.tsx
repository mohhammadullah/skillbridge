"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { io, type Socket } from "socket.io-client";
import { useAuth } from "@/components/auth/auth-provider";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import Link from "next/link";

type Participant = { userId: string; user: { id: string; name: string | null; role: string } };
type Attachment = { id: string; fileName: string; mimeType: string; sizeBytes: number; createdAt: string };
type Message = { id: string; conversationId: string; senderId: string; content: string | null; messageType: "TEXT" | "SYSTEM" | "ATTACHMENT"; attachments?: Attachment[]; createdAt: string; sender: { id: string; name: string | null; role: string } };
type Conversation = { id: string; type: "ORDER" | "BOOKING" | "APPOINTMENT"; orderId: string | null; order?: { orderNumber: string; status: string } | null; booking?: { id: string; status: string } | null; appointmentBooking?: { id: string; bookingNumber: string; status: string; service?: { title: string } | null } | null; participants: Participant[] };

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

type ServerToClient = {
  "message:created": (payload: { conversationId: string; message: Message & { clientMessageId?: string | null } }) => void;
  "conversation:read": (payload: { conversationId: string; userId: string; lastReadAt: string }) => void;
  typing: (payload: { conversationId: string; userId: string; isTyping: boolean }) => void;
  "connection:ready": (payload: { userId: string }) => void;
  "connection:error": (payload: { message: string }) => void;
};
type ClientToServer = {
  "conversation:join": (payload: { conversationId: string }) => void;
  "conversation:leave": (payload: { conversationId: string }) => void;
  typing: (payload: { conversationId: string; isTyping: boolean }) => void;
  "conversation:read": (payload: { conversationId: string }) => void;
};

function socketUrl(): string {
  const env = process.env.NEXT_PUBLIC_SOCKET_URL;
  if (env) return env.replace(/\/+$/, "");
  if (process.env.NODE_ENV !== "production") {
    if (typeof window !== "undefined") {
      const { protocol, hostname, port } = window.location;
      // Local dev convenience: web on 4000 -> api on 4001; otherwise assume same host:3001
      if (port === "4000") return `${protocol}//${hostname}:4001`;
      return `${protocol}//${hostname}:3001`;
    }
    return "http://localhost:3001";
  }
  throw new Error("NEXT_PUBLIC_SOCKET_URL is required in production");
}

export default function ConversationPage() {
  const params = useParams<{ conversationId: string }>();
  const conversationId = params.conversationId;
  const { user } = useAuth();
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [connected, setConnected] = useState(false);
  const [typingUser, setTypingUser] = useState<string | null>(null);
  const socketRef = useRef<Socket<ServerToClient, ClientToServer> | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);

  const title = useMemo(() => {
    if (!conversation) return "Conversation";
    if (conversation.order) return `Order ${conversation.order.orderNumber}`;
    if (conversation.appointmentBooking) return `Appointment ${conversation.appointmentBooking.bookingNumber}`;
    if (conversation.booking) return `Booking ${conversation.booking.id.slice(0, 8)}`;
    return `Conversation ${conversation.id.slice(0, 8)}`;
  }, [conversation]);

  useEffect(() => {
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    bottomRef.current?.scrollIntoView?.({ behavior: reduce ? "auto" : "smooth" });
  }, [messages]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        setLoading(true);
        const [cRes, mRes] = await Promise.all([
          fetch(`/api/conversations/${conversationId}`, { cache: "no-store" }),
          fetch(`/api/conversations/${conversationId}/messages?limit=50`, { cache: "no-store" }),
        ]);
        const cData = await cRes.json().catch(() => null);
        const mData = await mRes.json().catch(() => null);
        if (!cRes.ok) throw new Error((cData as { message?: string } | null)?.message ?? "Failed to load conversation");
        if (!mRes.ok) throw new Error((mData as { message?: string } | null)?.message ?? "Failed to load messages");
        if (!mounted) return;
        setConversation(cData as Conversation);
        const md = mData as { items?: Message[]; nextCursor?: string | null };
        setMessages(Array.isArray(md.items) ? md.items : []);
        setNextCursor(typeof md.nextCursor === "string" ? md.nextCursor : null);
        await fetch(`/api/conversations/${conversationId}/read`, { method: "PATCH" });
      } catch (e) {
        if (mounted) setError(e instanceof Error ? e.message : "Failed to load conversation");
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, [conversationId]);

  useEffect(() => {
    let cancelled = false;
    let socket: Socket<ServerToClient, ClientToServer> | null = null;
    (async () => {
      try {
        const ticketRes = await fetch("/api/realtime/socket-ticket", { method: "POST" });
        const ticketData = await ticketRes.json().catch(() => null);
        if (!ticketRes.ok) throw new Error((ticketData as { message?: string } | null)?.message ?? "Failed to connect realtime");
        const ticket = (ticketData as { ticket?: string } | null)?.ticket;
        if (!ticket || cancelled) return;
        socket = io(socketUrl(), { auth: { ticket }, transports: ["websocket", "polling"], reconnection: true });
        socketRef.current = socket;
        socket.on("connect", () => {
          setConnected(true);
          socket?.emit("conversation:join", { conversationId });
        });
        socket.on("disconnect", () => setConnected(false));
        socket.on("connection:error", () => setConnected(false));
        socket.on("message:created", (payload) => {
          if (payload.conversationId !== conversationId) return;
          setMessages((prev) => (prev.some((m) => m.id === payload.message.id) ? prev : [...prev, payload.message]));
          if (payload.message.senderId !== user?.id) {
            void fetch(`/api/conversations/${conversationId}/read`, { method: "PATCH" });
          }
        });
        socket.on("typing", (payload) => {
          if (payload.conversationId !== conversationId || payload.userId === user?.id) return;
          setTypingUser(payload.isTyping ? payload.userId : null);
          if (payload.isTyping) setTimeout(() => setTypingUser((cur) => (cur === payload.userId ? null : cur)), 2000);
        });
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Realtime connection failed");
      }
    })();
    return () => {
      cancelled = true;
      if (socket) {
        socket.emit("conversation:leave", { conversationId });
        socket.disconnect();
      }
      socketRef.current = null;
    };
  }, [conversationId, user?.id]);

  const onPickFile = (file: File | undefined) => {
    setError(null);
    if (!file) return;
    if (file.size > MAX_ATTACHMENT_BYTES) {
      setError("Attachment exceeds the 10 MB limit. Choose a smaller file.");
      return;
    }
    setPendingFile(file);
  };

  const onSend = async () => {
    const content = text.trim();
    if (sending || (!content && !pendingFile)) return;
    setSending(true);
    setError(null);
    try {
      if (pendingFile) {
        const form = new FormData();
        form.append("file", pendingFile);
        if (content) form.append("caption", content);
        const res = await fetch(`/api/conversations/${conversationId}/attachments`, { method: "POST", body: form });
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error((data as { message?: string } | null)?.message ?? "Attachment upload failed. Please retry.");
        const msg = data as Message;
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        setPendingFile(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
      } else {
        const res = await fetch(`/api/conversations/${conversationId}/messages`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ content }) });
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error((data as { message?: string } | null)?.message ?? "Failed to send message");
        const msg = data as Message;
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      }
      setText("");
      socketRef.current?.emit("typing", { conversationId, isTyping: false });
    } catch (e) {
      // Keep the selected file so the user can simply press Send again to retry.
      setError(e instanceof Error ? e.message : "Failed to send message");
    } finally {
      setSending(false);
    }
  };

  const loadOlder = async () => {
    if (!nextCursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const res = await fetch(`/api/conversations/${conversationId}/messages?limit=50&cursor=${encodeURIComponent(nextCursor)}`, { cache: "no-store" });
      const data = await res.json().catch(() => null) as { items?: Message[]; nextCursor?: string | null; message?: string } | null;
      if (!res.ok) throw new Error(data?.message ?? "Failed to load older messages");
      const older = Array.isArray(data?.items) ? data.items : [];
      setMessages((prev) => {
        const seen = new Set(prev.map((m) => m.id));
        return [...older.filter((m) => !seen.has(m.id)), ...prev];
      });
      setNextCursor(typeof data?.nextCursor === "string" ? data.nextCursor : null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load older messages");
    } finally {
      setLoadingOlder(false);
    }
  };

  const onTyping = (value: string) => {
    setText(value);
    socketRef.current?.emit("typing", { conversationId, isTyping: value.trim().length > 0 });
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => socketRef.current?.emit("typing", { conversationId, isTyping: false }), 1200);
  };

  const participantLabel = conversation?.participants?.map((p) => p.user.name ?? p.user.role).join(", ");

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Conversation</p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-navy sm:text-3xl">{title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-medium ${connected ? "border-emerald-100 bg-emerald-50 text-emerald-700" : "border-border bg-muted/60 text-muted-foreground"}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${connected ? "bg-emerald-500" : "bg-muted-foreground"}`} />
              {connected ? "Connected" : "Connecting / offline"}
            </span>
            {participantLabel ? <span>Participants: {participantLabel}</span> : null}
          </div>
        </div>
        <Button variant="outline" asChild><Link href="/dashboard/messages">Back to inbox</Link></Button>
      </div>

      {error ? <Alert variant="destructive">{error}</Alert> : null}

      <Card className="overflow-hidden">
        <CardContent className="p-0">
          <div role="log" aria-label="Messages" className="h-[58vh] overflow-y-auto bg-muted/50 p-4 sm:p-5 space-y-3">
            {nextCursor ? <div className="flex justify-center pb-1"><Button variant="outline" size="sm" onClick={() => void loadOlder()} disabled={loadingOlder}>{loadingOlder ? "Loading..." : "Load older messages"}</Button></div> : null}
            {loading ? <div className="space-y-3">{Array.from({length:4}).map((_,i)=><Skeleton key={i} className={`h-14 w-2/3 rounded-2xl border border-border ${i%2===0?"":"ml-auto"}`} />)}</div> : null}
            {!loading && messages.length === 0 ? <div className="flex h-full min-h-[180px] items-center justify-center"><div className="text-center"><p className="font-medium text-navy">No messages yet</p><p className="mt-1 text-sm text-muted-foreground">Start the conversation with a clear, respectful message.</p></div></div> : null}
            {messages.map((m) => {
              const mine = m.senderId === user?.id;
              return (
                <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[88%] sm:max-w-[75%] rounded-2xl px-4 py-3 text-sm shadow-sm ${mine ? "bg-navy text-white" : "bg-card border border-border text-foreground"}`}>
                    {!mine ? <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.08em] opacity-70">{m.sender.name ?? m.sender.role}</p> : null}
                    {m.content ? <p dir="auto" className="whitespace-pre-wrap break-words leading-6">{m.content}</p> : null}
                    {m.attachments && m.attachments.length > 0 ? (
                      <div className="mt-1 space-y-2">
                        {m.attachments.map((a) => {
                          const downloadUrl = `/api/conversations/${conversationId}/attachments/${a.id}/download`;
                          if (a.mimeType.startsWith("image/")) {
                            return (
                              <a key={a.id} href={downloadUrl} target="_blank" rel="noreferrer" className="block">
                                {/* Participant-checked API stream; never a public object URL. */}
                                <img src={downloadUrl} alt={a.fileName} className="max-h-64 w-auto rounded-lg border border-black/10 object-contain" />
                                <span className="mt-1 block text-[11px] opacity-80">{a.fileName} · {formatBytes(a.sizeBytes)}</span>
                              </a>
                            );
                          }
                          return (
                            <a key={a.id} href={downloadUrl} target="_blank" rel="noreferrer" className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium ${mine ? "border-white/30 bg-card/10 hover:bg-card/20" : "border-border bg-muted/60 hover:bg-muted"}`}>
                              <span>{a.fileName}</span>
                              <span className="opacity-70">{formatBytes(a.sizeBytes)} · PDF</span>
                            </a>
                          );
                        })}
                      </div>
                    ) : null}
                    <p className={`mt-2 text-[10px] ${mine ? "text-white/70" : "text-muted-foreground"}`}>{new Date(m.createdAt).toLocaleString()}</p>
                  </div>
                </div>
              );
            })}
            {typingUser ? <p role="status" className="text-xs text-muted-foreground">Someone is typing...</p> : null}
            <div ref={bottomRef} />
          </div>
          <div className="border-t border-border bg-card p-3 sm:p-4">
            {pendingFile ? (
              <div className="mb-2 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/60 px-3 py-2 text-sm">
                <span className="font-medium text-navy">{pendingFile.name}</span>
                <span className="text-xs text-muted-foreground">{formatBytes(pendingFile.size)}</span>
                <button type="button" className="ml-auto text-xs font-medium text-red-700 underline" disabled={sending} onClick={() => { setPendingFile(null); if (fileInputRef.current) fileInputRef.current.value = ""; }}>Remove</button>
              </div>
            ) : null}
            <div className="flex gap-2">
              <input ref={fileInputRef} type="file" aria-label="Attach a file (JPEG, PNG, WebP or PDF, up to 10 MB)" accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf" className="hidden" onChange={(e) => onPickFile(e.target.files?.[0])} />
              <Button type="button" variant="outline" onClick={() => fileInputRef.current?.click()} disabled={sending} aria-label="Attach a file (JPEG, PNG, WebP or PDF, up to 10 MB)">Attach</Button>
              <Label htmlFor="message-text" className="sr-only">Message</Label>
              <Input id="message-text" value={text} onChange={(e) => onTyping(e.target.value)} placeholder={pendingFile ? "Add a caption (optional)..." : "Write a message..."} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void onSend(); } }} />
              <Button onClick={() => void onSend()} disabled={sending || (!text.trim() && !pendingFile)}>{sending ? (pendingFile ? "Uploading..." : "Sending...") : pendingFile ? "Send attachment" : "Send"}</Button>
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground">Press Enter to send. Attachments: JPEG, PNG, WebP or PDF up to 10 MB. Messages and attachments are shared only with conversation participants.</p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
