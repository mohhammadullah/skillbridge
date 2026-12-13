import OpenAI from "openai";
import {
  AiProviderTimeoutError,
  AiProviderUnavailableError,
  type AiChatCompletionRequest,
  type AiCompletionRequest,
  type AiCompletionResult,
  type AiProvider,
  type AiStreamChunk,
} from "./ai-provider.interface";
import type { AiConfig } from "./ai.config";

/**
 * Official-SDK adapter (AI-01 plan: backend-only OpenAI Responses API).
 * The client is constructed per call from server-side config with retries
 * disabled (every retry is billable) and a hard timeout. Raw provider errors
 * are collapsed to typed internal errors — messages, keys, and response
 * bodies never propagate to logs beyond an error-name classification.
 */
export class OpenAiAiProvider implements AiProvider {
  public readonly name = "openai";

  public constructor(private readonly config: AiConfig) {}

  public async complete(request: AiCompletionRequest): Promise<AiCompletionResult> {
    if (!this.config.apiKey) throw new AiProviderUnavailableError();
    const client = new OpenAI({
      apiKey: this.config.apiKey,
      ...(this.config.baseUrl ? { baseURL: this.config.baseUrl } : {}),
      timeout: this.config.timeoutMs,
      maxRetries: 0,
    });
    try {
      const response = await client.responses.create({
        model: request.model,
        instructions: request.instructions,
        input: request.input,
        max_output_tokens: request.maxOutputTokens,
        text: request.jsonSchema
          ? { format: { type: "json_schema", name: request.jsonSchema.name, schema: request.jsonSchema.schema, strict: true } }
          : { format: { type: "text" } },
      });
      const text = extractOutputText(response);
      if (!text) throw new AiProviderUnavailableError();
      return {
        text,
        inputTokens: response.usage?.input_tokens ?? null,
        outputTokens: response.usage?.output_tokens ?? null,
      };
    } catch (error) {
      if (error instanceof AiProviderUnavailableError) throw error;
      const name = error instanceof Error ? error.name : "";
      const message = error instanceof Error ? error.message : "";
      if (name === "APIConnectionTimeoutError" || name === "AbortError" || /timed? ?out|abort/i.test(message)) {
        throw new AiProviderTimeoutError();
      }
      throw new AiProviderUnavailableError();
    }
  }

  public async *streamComplete(request: AiChatCompletionRequest): AsyncIterable<AiStreamChunk> {
    if (!this.config.apiKey) throw new AiProviderUnavailableError();
    const client = new OpenAI({
      apiKey: this.config.apiKey,
      ...(this.config.baseUrl ? { baseURL: this.config.baseUrl } : {}),
      timeout: this.config.timeoutMs,
      maxRetries: 0,
    });
    const instructions = request.messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
    const input = request.messages.filter((m) => m.role !== "system").map((m) => ({ role: m.role, content: m.content }));
    try {
      const stream = await client.responses.create({
        model: request.model,
        ...(instructions ? { instructions } : {}),
        input: input as never,
        max_output_tokens: request.maxOutputTokens,
        stream: true,
      });
      let inputTokens: number | null = null;
      let outputTokens: number | null = null;
      for await (const event of stream) {
        const e = event as { type?: string; delta?: unknown; response?: { usage?: { input_tokens?: number; output_tokens?: number } } };
        if (e.type === "response.output_text.delta" && typeof e.delta === "string" && e.delta) {
          yield { type: "delta", text: e.delta };
        } else if (e.type === "response.completed" && e.response?.usage) {
          inputTokens = e.response.usage.input_tokens ?? inputTokens;
          outputTokens = e.response.usage.output_tokens ?? outputTokens;
        }
      }
      yield { type: "done", inputTokens, outputTokens };
    } catch (error) {
      if (error instanceof AiProviderUnavailableError) throw error;
      const name = error instanceof Error ? error.name : "";
      const message = error instanceof Error ? error.message : "";
      if (name === "APIConnectionTimeoutError" || name === "AbortError" || /timed? ?out|abort/i.test(message)) {
        throw new AiProviderTimeoutError();
      }
      throw new AiProviderUnavailableError();
    }
  }
}

function extractOutputText(response: unknown): string {
  if (!response || typeof response !== "object") return "";
  const root = response as { output_text?: unknown; output?: unknown };
  if (typeof root.output_text === "string" && root.output_text.trim()) return root.output_text;
  const parts: string[] = [];
  if (Array.isArray(root.output)) {
    for (const item of root.output) {
      const content = (item as { content?: unknown })?.content;
      if (!Array.isArray(content)) continue;
      for (const part of content) {
        const text = (part as { text?: unknown })?.text;
        if (typeof text === "string") parts.push(text);
      }
    }
  }
  return parts.join("");
}
