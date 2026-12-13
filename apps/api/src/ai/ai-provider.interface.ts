import type { AiFeature } from "@skillbridge/prisma";

/** Internal provider errors — mapped to generic client messages by AiService. */
export class AiProviderUnavailableError extends Error {
  public constructor() {
    super("AI provider unavailable");
    this.name = "AiProviderUnavailableError";
  }
}

export class AiProviderTimeoutError extends Error {
  public constructor() {
    super("AI provider timed out");
    this.name = "AiProviderTimeoutError";
  }
}

/** Provider quota/rate limit (e.g. free-tier exhaustion) — surfaced to users as a friendly retry message, never a fabricated answer. */
export class AiProviderRateLimitError extends Error {
  public constructor() {
    super("AI provider rate limit reached");
    this.name = "AiProviderRateLimitError";
  }
}

export interface AiChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface AiChatCompletionRequest {
  feature: AiFeature;
  messages: AiChatMessage[];
  model: string;
  maxOutputTokens: number;
}

export type AiStreamChunk =
  | { type: "delta"; text: string }
  | { type: "done"; inputTokens: number | null; outputTokens: number | null };

export interface AiCompletionRequest {
  feature: AiFeature;
  instructions: string;
  input: string;
  /** When set, the provider must return JSON matching this schema (name+schema). */
  jsonSchema?: { name: string; schema: Record<string, unknown> };
  maxOutputTokens: number;
  model: string;
}

export interface AiCompletionResult {
  text: string;
  inputTokens: number | null;
  outputTokens: number | null;
}

/**
 * Provider abstraction (AI-01). Implementations must never fabricate a
 * successful completion: transport/HTTP failures throw
 * AiProviderUnavailableError / AiProviderTimeoutError instead.
 */
export interface AiProvider {
  readonly name: string;
  complete(request: AiCompletionRequest): Promise<AiCompletionResult>;
  streamComplete(request: AiChatCompletionRequest): AsyncIterable<AiStreamChunk>;
}
