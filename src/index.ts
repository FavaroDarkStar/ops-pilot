import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { createRegistry } from "./agents/index.js";
import { createLlmRouter } from "./agents/production-graph.js";
import { createLlmSummarizer } from "./context/summarizer.js";
import { ConfigError } from "./domain/errors.js";
import { createApp, startServer } from "./http/server.js";
import { createModel } from "./llm/models.js";
import { createLlmDistiller } from "./memory/learning-reflector.js";
import { SqliteMemoryStore } from "./memory/memory-store.js";
import { seedStore } from "./store/seed.js";
import { SqliteConversationStore } from "./store/sqlite-conversation-store.js";
import { SqliteOpsStore } from "./store/sqlite-ops-store.js";
import { SqliteConversationSummaryStore } from "./store/sqlite-summary-store.js";
import { MemoryPendingApprovalStore } from "./store/pending-approval-store.js";
import { SqliteRequestStore } from "./store/sqlite-request-store.js";
import type { OpsStore } from "./store/store.js";
import { PlanExecuteStrategy } from "./strategies/plan-execute.js";
import { ReactStrategy } from "./strategies/react.js";
import { createTeamGraph } from "./team/graph.js";
import { createForgetTool } from "./tools/forget.js";
import { createForgetPreferenceTool } from "./tools/forget-preference.js";
import { createTools } from "./tools/index.js";
import { createRememberTool } from "./tools/remember.js";

export { createModel } from "./llm/models.js";
export { ReactStrategy } from "./strategies/react.js";
export { PlanExecuteStrategy } from "./strategies/plan-execute.js";
export { createTools } from "./tools/index.js";
export { createApp, startServer } from "./http/server.js";
export { createRegistry, resolveStrategy } from "./agents/index.js";

const DEFAULT_MAX_ITERATIONS = 10;

export function assertLlmConfig(): void {
  if (
    !process.env.OPENROUTER_API_KEY ||
    !process.env.OPENROUTER_MODEL ||
    !process.env.OPENROUTER_MODEL_FALLBACK
  ) {
    throw new ConfigError(
      "OPENROUTER_API_KEY, OPENROUTER_MODEL and OPENROUTER_MODEL_FALLBACK environment variables are required",
    );
  }
}

function opspilotDbPath(): string {
  return process.env.OPSPILOT_DB ?? "./data/opspilot.db";
}

async function createStore(): Promise<OpsStore> {
  const store = new SqliteOpsStore(opspilotDbPath());
  await seedStore(store);
  return store;
}

export async function main(): Promise<void> {
  assertLlmConfig();

  const store = await createStore();
  const conversations = new SqliteConversationStore(opspilotDbPath());
  const summaries = new SqliteConversationSummaryStore(opspilotDbPath());
  const memories = new SqliteMemoryStore(opspilotDbPath());
  const requests = new SqliteRequestStore(opspilotDbPath());
  const pendingApprovals = new MemoryPendingApprovalStore();
  const tools = [
    ...createTools(store, { approvals: pendingApprovals }),
    createRememberTool(memories),
    createForgetTool(memories),
    createForgetPreferenceTool(memories),
  ];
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
    conversations,
    summaries,
    summarize: createLlmSummarizer(createModel),
    memories,
    requests,
    pendingApprovals,
    reflectionOpts: { modelFactory: createModel },
    distill: createLlmDistiller(createModel),
    router: createLlmRouter(createModel),
    team: createTeamGraph({
      modelFactory: createModel,
      tools,
    }),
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
