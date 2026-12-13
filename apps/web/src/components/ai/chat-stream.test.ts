import { describe, expect, it } from "vitest";
import { ChatStreamParser } from "./chat-stream";

describe("ChatStreamParser", () => {
  it("reassembles events split across network chunks, including Bengali text", () => {
    const parser = new ChatStreamParser();
    const first = parser.push('data: {"type":"delta","text":"স্বাগতম');
    expect(first).toEqual([]);
    const second = parser.push(' SkillBridge"}\n\n');
    expect(second).toEqual([{ type: "delta", text: "স্বাগতম SkillBridge" }]);
  });

  it("parses done/error events and ignores keep-alive noise", () => {
    const parser = new ChatStreamParser();
    const events = parser.push(': ping\n\ndata: {"type":"done","messageId":"m1","inputTokens":10,"outputTokens":5}\n\ndata: not-json\n');
    expect(events).toEqual([{ type: "done", messageId: "m1", inputTokens: 10, outputTokens: 5 }]);
  });
});
