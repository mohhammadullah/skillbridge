import { AiProviderUnavailableError, type AiProvider } from "./ai-provider.interface";
import { mockAllowed, type AiConfig } from "./ai.config";
import { MockAiProvider } from "./mock-ai.provider";
import { OpenAiAiProvider } from "./openai-ai.provider";

/** Selects the provider implementation for the current config. The mock is unreachable in production. */
export function createAiProvider(cfg: AiConfig, env: NodeJS.ProcessEnv = process.env): AiProvider {
  if (cfg.provider === "mock") {
    if (!mockAllowed(env)) throw new AiProviderUnavailableError();
    return new MockAiProvider();
  }
  if (!cfg.apiKey) throw new AiProviderUnavailableError();
  return new OpenAiAiProvider(cfg);
}
