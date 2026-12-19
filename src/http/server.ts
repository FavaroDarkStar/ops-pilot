import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from "express";
import { ZodError } from "zod";

import {
  resolveStrategy,
  type StrategyRegistry,
} from "../agents/index.js";
import { ChatTimeoutError, UnknownStrategyError } from "../domain/errors.js";
import type { StrategyResult } from "../domain/types.js";
import type { ReflectionOpts } from "../strategies/reflect.js";

import { chatRequestSchema } from "./chat-schema.js";

export const DEFAULT_TIMEOUT_MS = 180_000;

export interface ChatAppDeps {
  registry: StrategyRegistry;
  timeoutMs?: number;
  reflectionOpts?: ReflectionOpts;
}

function isInvalidJsonError(error: unknown): boolean {
  return (
    error instanceof SyntaxError &&
    "status" in error &&
    (error as { status?: number }).status === 400
  );
}

async function runWithTimeout(
  run: () => Promise<StrategyResult>,
  timeoutMs: number,
): Promise<StrategyResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      run(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new ChatTimeoutError(timeoutMs));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

export function createApp(deps: ChatAppDeps): Express {
  const app = express();
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;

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
      const strategy = resolveStrategy(
        deps.registry,
        parsed.data.strategy,
        parsed.data.reflect,
        deps.reflectionOpts,
      );
      const result = await runWithTimeout(
        () => strategy.run(parsed.data.message),
        timeoutMs,
      );
      res.status(200).json({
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
    if (error instanceof ChatTimeoutError) {
      res.status(504).json({
        error: "timeout",
        message: error.message,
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
