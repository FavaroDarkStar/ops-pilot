import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { createRegistry } from "./agents/index.js";
import { ConfigError } from "./domain/errors.js";
import { createApp, startServer } from "./http/server.js";
import { createModel } from "./llm/factory.js";
import { RUNTIME_JSON_PATH, SEED_JSON_PATH } from "./store/json-document.js";
import { JsonFileStore } from "./store/json-store.js";
import { MemoryStore } from "./store/in-memory-store.js";
import type { IStore } from "./store/store.js";
import { PlanExecuteStrategy } from "./strategies/plan-execute.js";
import { ReactStrategy } from "./strategies/react.js";
import { createTools } from "./tools/index.js";

export { createModel } from "./llm/factory.js";
export { ReactStrategy } from "./strategies/react.js";
export { PlanExecuteStrategy } from "./strategies/plan-execute.js";
export { createTools } from "./tools/index.js";
export { createApp, startServer } from "./http/server.js";
export { createRegistry, resolveStrategy } from "./agents/index.js";

const DEFAULT_MAX_ITERATIONS = 10;

export function assertLlmConfig(): void {
  if (!process.env.OPENROUTER_API_KEY || !process.env.OPENROUTER_MODEL) {
    throw new ConfigError(
      "OPENROUTER_API_KEY and OPENROUTER_MODEL environment variables are required",
    );
  }
}

async function createStore(): Promise<IStore> {
  try {
    const store = new JsonFileStore(RUNTIME_JSON_PATH);
    await store.load();
    return store;
  } catch {
    const store = new MemoryStore();
    await store.loadFromJsonFile(SEED_JSON_PATH);
    return store;
  }
}

export async function main(): Promise<void> {
  assertLlmConfig();

  const store = await createStore();
  const tools = createTools(store);
  const registry = createRegistry({
    react: new ReactStrategy({
      modelFactory: createModel,
      tools,
      maxIterations: DEFAULT_MAX_ITERATIONS,
    }),
    "plan-and-execute": new PlanExecuteStrategy({
      modelFactory: createModel,
      tools,
      maxIterations: DEFAULT_MAX_ITERATIONS,
    }),
  });

  const app = createApp({
    registry,
    reflectionOpts: { modelFactory: createModel },
  });
  const port = Number(process.env.PORT ?? 3000);
  startServer(app, port);
}

const currentFile = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === resolve(currentFile)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
