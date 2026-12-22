import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from "express";
import { ZodError } from "zod";

import { type StrategyRegistry } from "../agents/index.js";
import {
  createLlmRouter,
  createProductionGraph,
  isProductionRoute,
  type ProductionGraph,
  type RouterFn,
} from "../agents/production-graph.js";
import {
  ChatTimeoutError,
  ConversationNotFoundError,
  InvalidRouteDecisionError,
  ModelUnavailableError,
  UnknownStrategyError,
} from "../domain/errors.js";
import type { ReasoningStrategy } from "../domain/types.js";
import type { SummarizeFn } from "../context/summarizer.js";
import { createModel } from "../llm/models.js";
import type { DistillFn } from "../memory/learning-reflector.js";
import type { MemoryStore } from "../memory/memory-store.js";
import type { ConversationStore } from "../store/conversation-store.js";
import type { ConversationSummaryStore } from "../store/summary-store.js";
import type { ReflectionOpts } from "../strategies/reflect.js";

import { chatRequestSchema } from "./chat-schema.js";
import { runChat } from "./run-chat.js";

export const DEFAULT_TIMEOUT_MS = 180_000;

export interface ChatAppDeps {
  registry: StrategyRegistry;
  conversations: ConversationStore;
  summaries: ConversationSummaryStore;
  summarize: SummarizeFn;
  memories: MemoryStore;
  timeoutMs?: number;
  reflectionOpts?: ReflectionOpts;
  distill?: DistillFn;
  router?: RouterFn;
  graph?: ProductionGraph;
}

function isInvalidJsonError(error: unknown): boolean {
  return (
    error instanceof SyntaxError &&
    "status" in error &&
    (error as { status?: number }).status === 400
  );
}

function missingStrategy(name: string): ReasoningStrategy {
  return {
    name,
    async run() {
      throw new UnknownStrategyError(name);
    },
  };
}

function graphFromDeps(deps: ChatAppDeps): ProductionGraph {
  if (deps.graph) {
    return deps.graph;
  }
  return createProductionGraph({
    strategies: {
      react: deps.registry.get("react") ?? missingStrategy("react"),
      "plan-and-execute":
        deps.registry.get("plan-and-execute") ??
        missingStrategy("plan-and-execute"),
    },
    router: deps.router ?? createLlmRouter(createModel),
    reflectionOpts: deps.reflectionOpts,
  });
}

export function createApp(deps: ChatAppDeps): Express {
  const app = express();
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const graph = graphFromDeps(deps);

  app.use(express.json());

  app.post("/chat", async (req: Request, res: Response, next: NextFunction) => {
    const parsed = chatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "validation_error",
        issues: parsed.error.issues,
      });
      return;
    }

    try {
      const strategy = parsed.data.strategy;
      if (strategy !== undefined && !isProductionRoute(strategy)) {
        throw new UnknownStrategyError(strategy);
      }
      const result = await runChat({
        message: parsed.data.message,
        conversationId: parsed.data.conversationId,
        userId: parsed.data.userId,
        strategy,
        reflect: parsed.data.reflect,
        graph,
        conversations: deps.conversations,
        summaries: deps.summaries,
        summarize: deps.summarize,
        memories: deps.memories,
        timeoutMs,
        distill: deps.distill,
      });
      res.status(200).json({
        conversationId: result.conversationId,
        answer: result.answer,
        trace: result.trace,
        metrics: result.metrics,
      });
    } catch (error) {
      next(error);
    }
  });

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof ZodError) {
      res.status(400).json({
        error: "validation_error",
        issues: error.issues,
      });
      return;
    }
    if (isInvalidJsonError(error)) {
      res.status(400).json({
        error: "validation_error",
        issues: [
          {
            code: "custom",
            path: [],
            message: "Invalid JSON body",
          },
        ],
      });
      return;
    }
    if (error instanceof UnknownStrategyError) {
      res.status(422).json({
        error: "unknown_strategy",
        strategy: error.strategy,
      });
      return;
    }
    if (error instanceof ConversationNotFoundError) {
      res.status(404).json({
        error: "conversation_not_found",
        conversationId: error.conversationId,
      });
      return;
    }
    if (error instanceof ChatTimeoutError) {
      res.status(504).json({
        error: "timeout",
        message: error.message,
      });
      return;
    }
    if (error instanceof InvalidRouteDecisionError) {
      res.status(500).json({
        error: "invalid_route",
      });
      return;
    }
    if (error instanceof ModelUnavailableError) {
      res.status(503).json({
        error: "model_unavailable",
      });
      return;
    }

    const message = error instanceof Error ? error.message : "Internal error";
    res.status(500).json({
      error: "internal_error",
      message,
    });
  });

  return app;
}

export function startServer(app: Express, port: number) {
  return app.listen(port, () => {
    console.log(`OpsPilot chat listening on ${port}`);
  });
}
