import { randomUUID } from "node:crypto";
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
  IncompleteTraceEventError,
  InvalidRouteDecisionError,
  ModelUnavailableError,
  RequestNotFoundError,
  UnknownStrategyError,
} from "../domain/errors.js";
import type {
  ChatMetrics,
  ReasoningStrategy,
  TraceEvent,
} from "../domain/types.js";
import type { SummarizeFn } from "../context/summarizer.js";
import { createModel } from "../llm/models.js";
import type { DistillFn } from "../memory/learning-reflector.js";
import type { MemoryStore } from "../memory/memory-store.js";
import { logEvent } from "../obs/logger.js";
import { aggregateStats, defaultSince, parseSince } from "../obs/stats.js";
import type { ConversationStore } from "../store/conversation-store.js";
import type { RequestStore } from "../store/request-store.js";
import type { ConversationSummaryStore } from "../store/summary-store.js";
import type { ReflectionOpts } from "../strategies/reflect.js";

import {
  chatRequestSchema,
  requestIdParamSchema,
  statsQuerySchema,
} from "./chat-schema.js";
import { runChat } from "./run-chat.js";

export const DEFAULT_TIMEOUT_MS = 180_000;

export interface ChatAppDeps {
  registry: StrategyRegistry;
  conversations: ConversationStore;
  summaries: ConversationSummaryStore;
  summarize: SummarizeFn;
  memories: MemoryStore;
  requests: RequestStore;
  timeoutMs?: number;
  reflectionOpts?: ReflectionOpts;
  distill?: DistillFn;
  router?: RouterFn;
  graph?: ProductionGraph;
  now?: () => number;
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

function requestIdOf(res: Response): string {
  const value = res.locals.requestId;
  return typeof value === "string" && value.length > 0 ? value : randomUUID();
}

function nowIso(): string {
  return new Date().toISOString();
}

async function persistRequest(
  store: RequestStore,
  input: {
    requestId: string;
    conversationId: string | null;
    status: number;
    metrics: ChatMetrics | null;
    trace: TraceEvent[];
  },
): Promise<void> {
  await store.save(
    {
      requestId: input.requestId,
      conversationId: input.conversationId,
      status: input.status,
      createdAt: new Date(),
      metrics: input.metrics,
    },
    input.trace,
  );
}

function logTrace(requestId: string, trace: TraceEvent[]): void {
  for (const event of trace) {
    if (event.node === undefined) {
      continue;
    }
    logEvent({
      ts: nowIso(),
      level: "info",
      event: "chat.trace",
      requestId,
      type: event.type,
      node: event.node,
    });
  }
}

function logFinish(
  requestId: string,
  status: number,
  conversationId: string | null,
  metrics: ChatMetrics | null,
): void {
  logEvent({
    ts: nowIso(),
    level: status >= 400 ? "error" : "info",
    event: "chat.finish",
    requestId,
    status,
    ...(conversationId === null ? {} : { conversationId }),
    ...(metrics === null
      ? {}
      : {
          llmCalls: metrics.llmCalls,
          latencyMs: metrics.latencyMs,
          promptTokens: metrics.promptTokens,
        }),
  });
}

export function createApp(deps: ChatAppDeps): Express {
  const app = express();
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const graph = graphFromDeps(deps);

  app.use((req: Request, res: Response, next: NextFunction) => {
    const requestId = randomUUID();
    res.locals.requestId = requestId;
    res.setHeader("x-request-id", requestId);
    if (req.method === "POST" && req.path === "/chat") {
      logEvent({
        ts: nowIso(),
        level: "info",
        event: "chat.start",
        requestId,
      });
    }
    next();
  });

  app.use(express.json());

  app.post("/chat", async (req: Request, res: Response, next: NextFunction) => {
    const requestId = requestIdOf(res);
    const parsed = chatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      try {
        await persistRequest(deps.requests, {
          requestId,
          conversationId: null,
          status: 400,
          metrics: null,
          trace: [],
        });
      } catch {
        // Falha ao gravar o registro de erro não troca o 400.
      }
      logFinish(requestId, 400, null, null);
      res.status(400).json({
        error: "validation_error",
        issues: parsed.error.issues,
        requestId,
      });
      return;
    }

    res.locals.conversationId = parsed.data.conversationId ?? null;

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
      try {
        await persistRequest(deps.requests, {
          requestId,
          conversationId: result.conversationId,
          status: 200,
          metrics: result.metrics,
          trace: result.trace,
        });
      } catch (persistError) {
        logEvent({
          ts: nowIso(),
          level: "error",
          event: "chat.persist_error",
          requestId,
          status: 200,
          conversationId: result.conversationId,
        });
        next(persistError);
        return;
      }
      logTrace(requestId, result.trace);
      logFinish(requestId, 200, result.conversationId, result.metrics);
      res.status(200).json({
        requestId,
        conversationId: result.conversationId,
        answer: result.answer,
        trace: result.trace,
        metrics: result.metrics,
      });
    } catch (error) {
      next(error);
    }
  });

  app.get("/stats", async (req: Request, res: Response, next: NextFunction) => {
    const sinceQuery =
      typeof req.query.since === "string"
        ? req.query.since
        : req.query.since === undefined
          ? undefined
          : "";
    const parsed = statsQuerySchema.safeParse({ since: sinceQuery });
    if (!parsed.success) {
      res.status(400).json({
        error: "validation_error",
        issues: parsed.error.issues,
      });
      return;
    }
    const since = parsed.data.since ?? defaultSince();
    const nowMs = (deps.now ?? Date.now)();
    const window = parseSince(since, nowMs);
    if (window === null) {
      res.status(400).json({
        error: "validation_error",
        issues: [
          {
            code: "custom",
            path: ["since"],
            message: "Invalid since",
          },
        ],
      });
      return;
    }
    try {
      const facts = await deps.requests.listSince(window.sinceMs);
      res.status(200).json(aggregateStats(facts, window.since));
    } catch (error) {
      next(error);
    }
  });

  app.get("/requests/:id", async (req: Request, res: Response, next: NextFunction) => {
    const parsed = requestIdParamSchema.safeParse({ id: req.params.id });
    if (!parsed.success) {
      res.status(400).json({
        error: "validation_error",
        issues: parsed.error.issues,
      });
      return;
    }
    try {
      const found = await deps.requests.get(parsed.data.id);
      if (found === null) {
        throw new RequestNotFoundError(parsed.data.id);
      }
      res.status(200).json(found);
    } catch (error) {
      next(error);
    }
  });

  app.use(
    async (error: unknown, req: Request, res: Response, _next: NextFunction) => {
      const requestId = requestIdOf(res);
      const skipPersist = req.method === "GET" && req.path === "/stats";
      const conversationId =
        typeof res.locals.conversationId === "string"
          ? res.locals.conversationId
          : error instanceof ConversationNotFoundError
            ? error.conversationId
            : null;

      const send = async (
        status: number,
        body: Record<string, unknown>,
      ): Promise<void> => {
        if (!skipPersist) {
          try {
            await persistRequest(deps.requests, {
              requestId,
              conversationId,
              status,
              metrics: null,
              trace: [],
            });
          } catch {
            // Falha ao gravar o registro de erro não troca o status original.
          }
        }
        logFinish(requestId, status, conversationId, null);
        res.status(status).json({ ...body, requestId });
      };

      if (error instanceof ZodError) {
        await send(400, {
          error: "validation_error",
          issues: error.issues,
        });
        return;
      }
      if (isInvalidJsonError(error)) {
        await send(400, {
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
        await send(422, {
          error: "unknown_strategy",
          strategy: error.strategy,
        });
        return;
      }
      if (error instanceof ConversationNotFoundError) {
        await send(404, {
          error: "conversation_not_found",
          conversationId: error.conversationId,
        });
        return;
      }
      if (error instanceof ChatTimeoutError) {
        await send(504, {
          error: "timeout",
          message: error.message,
        });
        return;
      }
      if (error instanceof InvalidRouteDecisionError) {
        await send(500, {
          error: "invalid_route",
        });
        return;
      }
      if (error instanceof ModelUnavailableError) {
        await send(503, {
          error: "model_unavailable",
        });
        return;
      }
      if (error instanceof RequestNotFoundError) {
        res.status(404).json({
          error: "request_not_found",
          requestId: error.requestId,
        });
        return;
      }
      if (error instanceof IncompleteTraceEventError) {
        logEvent({
          ts: nowIso(),
          level: "error",
          event: "chat.persist_error",
          requestId,
          status: 500,
        });
        await send(500, {
          error: "internal_error",
          message: error.message,
        });
        return;
      }

      const message = error instanceof Error ? error.message : "Internal error";
      await send(500, {
        error: "internal_error",
        message,
      });
    },
  );

  return app;
}

export function startServer(app: Express, port: number) {
  return app.listen(port, () => {
    console.log(`OpsPilot chat listening on ${port}`);
  });
}
