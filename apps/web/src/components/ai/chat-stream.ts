export type ChatStreamEvent =
  | { type: "delta"; text: string }
  | { type: "done"; messageId: string; inputTokens: number | null; outputTokens: number | null }
  | { type: "error"; code: "RATE_LIMITED" | "TIMEOUT" | "UNAVAILABLE"; message: string };

/** Incremental SSE parser: feed decoded text chunks; complete `data:` lines yield typed events. */
export class ChatStreamParser {
  private buffer = "";

  public push(text: string): ChatStreamEvent[] {
    this.buffer += text;
    const events: ChatStreamEvent[] = [];
    let idx: number;
    while ((idx = this.buffer.indexOf("\n")) >= 0) {
      const line = this.buffer.slice(0, idx).trim();
      this.buffer = this.buffer.slice(idx + 1);
      if (!line.startsWith("data:")) continue;
      const payload = line.slice("data:".length).trim();
      if (!payload) continue;
      try {
        const parsed = JSON.parse(payload) as ChatStreamEvent;
        if (parsed && typeof parsed === "object" && "type" in parsed) events.push(parsed);
      } catch {
        // Partial/corrupt frame: skip it rather than breaking the stream.
      }
    }
    return events;
  }
}
