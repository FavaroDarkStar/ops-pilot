import { ChatOpenAI } from "@langchain/openai";

import { ConfigError } from "../domain/errors.js";

export function createModel() {
  const model = process.env.OPENROUTER_MODEL ?? "";
  const apiKey = process.env.OPENROUTER_API_KEY ?? "";

  if (!apiKey) {
    throw new ConfigError("OPENROUTER_API_KEY environment variable is required");
  }
  if (!model) {
    throw new ConfigError("OPENROUTER_MODEL environment variable is required");
  }

  return new ChatOpenAI({
    model,
    apiKey,
    temperature: 0,
    configuration: {
      baseURL: "https://openrouter.ai/api/v1",
    },
  });
}
