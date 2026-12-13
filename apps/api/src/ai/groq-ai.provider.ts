import {
  AiProviderRateLimitError,
  AiProviderTimeoutError,
  AiProviderUnavailableError,
  type AiChatCompletionRequest,
  type AiCompletionRequest,
  type AiCompletionResult,
  type AiProvider,
  type AiStreamChunk,
} from "./ai-provider.interface";
import type { AiConfig } from "./ai.config";

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";

/**
 * Groq adapter (Phase 10 chat provider — free tier only).
 * OpenAI-compatible chat completions over fetch with a hard timeout and no
 * retries. 429 (incl. free-tier quota exhaustion) maps to
 * AiProviderRateLimitError; the key is read from server config only and is
 * never logged or included in errors.
 */
export class GroqAiProvider implements AiProvider {
  public readonly name = "groq";

  public constructor(private readonly config: AiConfig) {}

  public async complete(request: AiCompletionRequest): Promise<AiCompletionResult> {
    const body = await this.call({
      model: request.model,
      messages: [
        { role: "system", content: request.instructions },
        { role: "user", content: request.input },
      ],
      max_tokens: request.maxOutputTokens,
      stream: false,
    });
    const text = body.choices?.[0]?.message?.content;
    if (typeof text !== "string" || !text.trim()) throw new AiProviderUnavailableError();
    return {
      text,
      inputTokens: body.usage?.prompt_tokens ?? null,
      outputTokens: body.usage?.completion_tokens ?? null,
    };
  }

  public async *streamComplete(request: AiChatCompletionRequest): AsyncIterable<AiStreamChunk> {
    const response = await this.openStream(request);
    const reader = response.body?.getReader();
    if (!reader) throw new AiProviderUnavailableError();
    const decoder = new TextDecoder();
    let buffer = "";
    let inputTokens: number | null = null;
    let outputTokens: number | null = null;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let idx: number;
        while ((idx = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, idx).trim();
          buffer = buffer.slice(idx + 1);
          if (!line.startsWith("data:")) continue;
          const payload = line.slice("data:".length).trim();
          if (payload === "[DONE]") continue;
          let json: GroqChunk;
          try {
            json = JSON.parse(payload) as GroqChunk;
          } catch {
            continue;
          }
          const delta = json.choices?.[0]?.delta?.content;
          if (typeof delta === "string" && delta) yield { type: "delta", text: delta };
          if (json.usage) {
            inputTokens = json.usage.prompt_tokens ?? inputTokens;
            outputTokens = json.usage.completion_tokens ?? outputTokens;
          }
        }
      }
    } catch (error) {
      if (error instanceof AiProviderRateLimitError || error instanceof AiProviderTimeoutError || error instanceof AiProviderUnavailableError) throw error;
      throw this.mapError(error);
    } finally {
      reader.releaseLock();
    }
    yield { type: "done", inputTokens, outputTokens };
  }

  private async openStream(request: AiChatCompletionRequest): Promise<Response> {
    if (!this.config.groqApiKey) throw new AiProviderUnavailableError();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);
    try {
      const res = await fetch(GROQ_URL, {
        method: "POST",
        signal: controller.signal,
        headers: {
          authorization: `Bearer ${this.config.groqApiKey}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          model: request.model,
          messages: request.messages,
          max_tokens: request.maxOutputTokens,
          stream: true,
          stream_options: { include_usage: true },
        }),
      });
      if (res.status === 429) throw new AiProviderRateLimitError();
      if (!res.ok) throw new AiProviderUnavailableError();
      return res;
    } catch (error) {
      throw this.mapError(error);
    } finally {
      clearTimeout(timer);
    }
  }

  private async call(body: Record<string, unknown>): Promise<GroqCompletion> {
    if (!this.config.groqApiKey) throw new AiProviderUnavailableError();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);
    try {
      const res = await fetch(GROQ_URL, {
        method: "POST",
        signal: controller.signal,
        headers: {
          authorization: `Bearer ${this.config.groqApiKey}`,
          "content-type": "application/json",
        },
        body: JSON.stringify(body),
      });
      if (res.status === 429) throw new AiProviderRateLimitError();
      if (!res.ok) throw new AiProviderUnavailableError();
      return (await res.json()) as GroqCompletion;
    } catch (error) {
      throw this.mapError(error);
    } finally {
      clearTimeout(timer);
    }
  }

  private mapError(error: unknown): AiProviderUnavailableError | AiProviderTimeoutError | AiProviderRateLimitError {
    if (error instanceof AiProviderRateLimitError || error instanceof AiProviderTimeoutError || error instanceof AiProviderUnavailableError) return error;
    const name = error instanceof Error ? error.name : "";
    const message = error instanceof Error ? error.message : "";
    if (name === "AbortError" || /timed? ?out|abort/i.test(message)) return new AiProviderTimeoutError();
    return new AiProviderUnavailableError();
  }
}

interface GroqCompletion {
  choices?: Array<{ message?: { content?: string } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

interface GroqChunk {
  choices?: Array<{ delta?: { content?: string } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
}
