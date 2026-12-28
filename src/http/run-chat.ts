import {
  getApprovalTurnContext,
  runWithApprovalTurnContext,
} from "../domain/approval-context.js";
import { buildContext } from "../context/context-builder.js";
import {
  PRUNE_BATCH,
  RECENT_WINDOW,
  selectHistoryWindow,
} from "../context/prune.js";
import { parseSummaryOutput, type SummarizeFn } from "../context/summarizer.js";
import { estimateTokens } from "../context/tokens.js";
import type { ProductionGraph } from "../agents/production-graph.js";
import {
  ApprovalPendingError,
  ChatTimeoutError,
  ModelUnavailableError,
} from "../domain/errors.js";
import { defaultModelUsed } from "../llm/models.js";
import {
  currentModelTurn,
  runWithModelTurn,
  setCurrentModelNode,
} from "../llm/turn-context.js";
import type {
  ChatMetrics,
  ConversationMessage,
  ConversationSummary,
  ProductionRoute,
  StrategyResult,
  TraceEvent,
} from "../domain/types.js";
import {
  learnFromTurn,
  scheduleLearning,
  type DistillFn,
} from "../memory/learning-reflector.js";
import type { MemoryStore } from "../memory/memory-store.js";
import { runWithMemoryTurn } from "../memory/turn-context.js";
import type { ConversationStore } from "../store/conversation-store.js";
import type { ConversationSummaryStore } from "../store/summary-store.js";

export const HISTORY_WINDOW = RECENT_WINDOW;

export interface ChatTurnInput {
  requestId: string;
  message: string;
  conversationId?: string;
  userId?: string;
  grantedApprovalId?: string;
  strategy?: ProductionRoute;
  reflect?: boolean;
  graph: ProductionGraph;
  conversations: ConversationStore;
  summaries: ConversationSummaryStore;
  summarize: SummarizeFn;
  memories: MemoryStore;
  timeoutMs: number;
  distill?: DistillFn;
}

export interface ChatTurnResult {
  conversationId: string;
  answer: string;
  trace: TraceEvent[];
  metrics: ChatMetrics;
}

async function runWithTimeout(
  run: () => Promise<StrategyResult>,
  timeoutMs: number,
): Promise<StrategyResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let poll: ReturnType<typeof setInterval> | undefined;
  try {
    return await Promise.race([
      run(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new ChatTimeoutError(timeoutMs));
        }, timeoutMs);
      }),
      new Promise<never>((_, reject) => {
        poll = setInterval(() => {
          const pending = getApprovalTurnContext()?.pendingError;
          if (pending !== undefined) {
            reject(pending);
          }
        }, 25);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
    if (poll !== undefined) {
      clearInterval(poll);
    }
  }
}

async function summarizeBatch(input: {
  conversationId: string;
  previousSummary: string | null;
  batch: ConversationMessage[];
  coveredCount: number;
  summarize: SummarizeFn;
}): Promise<ConversationSummary | null> {
  try {
    const raw = await input.summarize({
      previousSummary: input.previousSummary,
      batch: input.batch,
    });
    const summary = parseSummaryOutput(raw);
    if (summary === null) {
      return null;
    }
    return {
      conversationId: input.conversationId,
      summary,
      coveredCount: input.coveredCount + PRUNE_BATCH,
      updatedAt: new Date(),
    };
  } catch (error) {
    if (error instanceof ModelUnavailableError) {
      throw error;
    }
    return null;
  }
}

function withFallbackEvent(trace: TraceEvent[]): TraceEvent[] {
  const usage = currentModelTurn();
  if (!usage?.fallbackUsed) {
    return trace;
  }
  const event: TraceEvent = {
    type: "fallback",
    content: `${usage.primaryId} → ${usage.fallbackId}`,
    node: usage.fallbackNode ?? "react",
    from: usage.primaryId,
    to: usage.fallbackId,
  };
  const routeIndex = trace.findIndex((item) => item.type === "route");
  if (routeIndex >= 0) {
    return [
      ...trace.slice(0, routeIndex + 1),
      event,
      ...trace.slice(routeIndex + 1),
    ];
  }
  return [event, ...trace];
}

export async function runChat(input: ChatTurnInput): Promise<ChatTurnResult> {
  const conversationId =
    input.conversationId ?? (await input.conversations.create());

  return runWithApprovalTurnContext(
    {
      requestId: input.requestId,
      message: input.message,
      conversationId,
      userId: input.userId,
      grantedApprovalId: input.grantedApprovalId,
    },
    () => runChatTurn(input, conversationId),
  );
}

async function runChatTurn(
  input: ChatTurnInput,
  conversationId: string,
): Promise<ChatTurnResult> {
  return runWithModelTurn(async () => {
    const messages = await input.conversations.listMessages(conversationId);
    const stored = await input.summaries.get(conversationId);
    const coveredCount = stored?.coveredCount ?? 0;
    const window = selectHistoryWindow(messages, coveredCount);

    let summaryText = stored?.summary ?? null;
    let pendingSummary: ConversationSummary | null = null;
    let verbatim = window.verbatim;

    if (window.batch !== null) {
      setCurrentModelNode("context");
      pendingSummary = await summarizeBatch({
        conversationId,
        previousSummary: summaryText,
        batch: window.batch,
        coveredCount,
        summarize: input.summarize,
      });
      if (pendingSummary !== null) {
        summaryText = pendingSummary.summary;
        verbatim = [...window.overflow, ...window.recent];
      } else {
        verbatim = [...window.overflow, ...window.batch, ...window.recent];
      }
    }

    const hits =
      input.userId === undefined
        ? []
        : await input.memories.recall(input.userId, input.message);
    const sources = buildContext({
      memories: hits,
      summary: summaryText,
      window: verbatim,
      message: input.message,
    });
    const result = await runWithTimeout(
      () =>
        runWithMemoryTurn(input.userId, () =>
          input.graph.run({
            memories: hits,
            summary: summaryText,
            window: verbatim,
            message: input.message,
            strategy: input.strategy,
            reflect: input.reflect ?? false,
          }),
        ),
      input.timeoutMs,
    );

    const pendingError = getApprovalTurnContext()?.pendingError;
    if (pendingError !== undefined) {
      throw new ApprovalPendingError({
        pendingApprovalId: pendingError.pendingApprovalId,
        conversationId: pendingError.conversationId,
        summary: pendingError.summary,
        tool: pendingError.tool,
        toolArgs: pendingError.toolArgs,
        partialTrace: result.trace,
      });
    }

    await input.conversations.append(conversationId, "user", input.message);
    await input.conversations.append(conversationId, "assistant", result.answer);

    if (pendingSummary !== null) {
      await input.summaries.upsert(pendingSummary);
    }

    if (input.userId !== undefined && input.distill !== undefined) {
      scheduleLearning(
        learnFromTurn({
          userId: input.userId,
          message: input.message,
          memories: input.memories,
          distill: input.distill,
        }),
      );
    }

    const trace = withFallbackEvent(
      pendingSummary === null
        ? result.trace
        : [
            {
              type: "summarize" as const,
              content: pendingSummary.summary,
              node: "context" as const,
            },
            ...result.trace,
          ],
    );

    return {
      conversationId,
      answer: result.answer,
      trace,
      metrics: {
        ...result.metrics,
        historyMessages: sources.historyMessages,
        promptTokens: result.metrics.promptTokens ?? 0,
        modelUsed: defaultModelUsed(),
        contextBreakdown: {
          currentMessage: estimateTokens(sources.currentMessage),
          history: estimateTokens(sources.history),
          memories: estimateTokens(sources.memories),
        },
      },
    };
  });
}
