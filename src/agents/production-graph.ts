import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { z } from "zod";

import {
  buildContext,
  type AssembledPrompt,
} from "../context/context-builder.js";
import { promptTokensFromUsage } from "../context/tokens.js";
import {
  InvalidRouteDecisionError,
  ModelUnavailableError,
} from "../domain/errors.js";
import type { ResilientChatModel } from "../llm/models.js";
import { setCurrentModelNode } from "../llm/turn-context.js";
import type {
  ConversationMessage,
  GraphNode,
  ProductionRoute,
  ReasoningStrategy,
  RecallHit,
  StrategyResult,
  TraceEvent,
} from "../domain/types.js";
import {
  withReflection,
  type ReflectionOpts,
} from "../strategies/reflect.js";

export const PRODUCTION_ROUTES = [
  "react",
  "plan-and-execute",
  "reflect",
  "team",
] as const;

export const OVERRIDE_REASON = "override do cliente";

export const routeDecisionSchema = z.object({
  route: z.enum(PRODUCTION_ROUTES),
  reason: z.string().trim().min(1).describe("uma frase justificando a escolha"),
});

export const ROUTER_SYSTEM_PROMPT = [
  "Você é o roteador do OpsPilot. Escolha exatamente uma rota.",
  "",
  "| Tipo de pedido | Rota |",
  "| Consulta ou ação única | react |",
  "| Vários passos ou ordem explícita | plan-and-execute |",
  "| Alto impacto, ação destrutiva ou conferência da resposta | reflect |",
  "| Equipe: análise E plano E execução por papéis distintos no mesmo pedido | team |",
  "",
  "Não escolha team para consulta pontual (liste alertas, um incidente, um runbook).",
  "Devolva route e reason. reason é uma frase curta.",
].join("\n");

export type RouterDecision = z.infer<typeof routeDecisionSchema> & {
  promptTokens?: number;
};

export type RouterFn = (input: string) => Promise<RouterDecision>;

export interface ProductionGraphStrategies {
  react: ReasoningStrategy;
  "plan-and-execute": ReasoningStrategy;
}

export interface ProductionGraphDeps {
  strategies: ProductionGraphStrategies;
  router: RouterFn;
  reflectionOpts?: ReflectionOpts;
  team?: ReasoningStrategy;
}

export interface ProductionGraphInput {
  memories?: RecallHit[];
  summary?: string | null;
  window?: ConversationMessage[];
  message: string;
  strategy?: ProductionRoute;
  reflect?: boolean;
}

export interface ProductionGraph {
  run(input: ProductionGraphInput): Promise<StrategyResult>;
}

export function isProductionRoute(value: string): value is ProductionRoute {
  return (PRODUCTION_ROUTES as readonly string[]).includes(value);
}

export function stampNode(trace: TraceEvent[], node: GraphNode): TraceEvent[] {
  return trace.map((event) => ({ ...event, node }));
}

function structuredOutputParts(raw: unknown): {
  parsed: unknown;
  promptTokens: number;
} {
  if (typeof raw === "object" && raw !== null && "parsed" in raw && "raw" in raw) {
    return {
      parsed: (raw as { parsed: unknown }).parsed,
      promptTokens: promptTokensFromUsage(raw),
    };
  }
  return { parsed: raw, promptTokens: promptTokensFromUsage(raw) };
}

export function parseRouteDecision(value: unknown): z.infer<typeof routeDecisionSchema> {
  const parsed = routeDecisionSchema.safeParse(value);
  if (!parsed.success) {
    throw new InvalidRouteDecisionError();
  }
  return parsed.data;
}

export function createLlmRouter(
  modelFactory: () => ResilientChatModel,
): RouterFn {
  return async (input: string) => {
    try {
      setCurrentModelNode("router");
      const model = modelFactory().withStructuredOutput(routeDecisionSchema, {
        includeRaw: true,
      });
      const output = structuredOutputParts(
        await model.invoke([
          ["system", ROUTER_SYSTEM_PROMPT],
          ["user", input],
        ]),
      );
      const decision = parseRouteDecision(output.parsed);
      return { ...decision, promptTokens: output.promptTokens };
    } catch (error) {
      if (error instanceof ModelUnavailableError) {
        throw error;
      }
      if (error instanceof InvalidRouteDecisionError) {
        throw error;
      }
      throw new InvalidRouteDecisionError();
    }
  };
}

const GraphState = Annotation.Root({
  memories: Annotation<RecallHit[]>({
    reducer: (_state, update) => update,
    default: () => [],
  }),
  summary: Annotation<string | null>({
    reducer: (_state, update) => update,
    default: () => null,
  }),
  window: Annotation<ConversationMessage[]>({
    reducer: (_state, update) => update,
    default: () => [],
  }),
  message: Annotation<string>({
    reducer: (_state, update) => update,
    default: () => "",
  }),
  assembled: Annotation<AssembledPrompt | null>({
    reducer: (_state, update) => update,
    default: () => null,
  }),
  override: Annotation<ProductionRoute | null>({
    reducer: (_state, update) => update,
    default: () => null,
  }),
  reflectFlag: Annotation<boolean>({
    reducer: (_state, update) => update,
    default: () => false,
  }),
  route: Annotation<ProductionRoute | null>({
    reducer: (_state, update) => update,
    default: () => null,
  }),
  reason: Annotation<string>({
    reducer: (_state, update) => update,
    default: () => "",
  }),
  routeOverride: Annotation<boolean>({
    reducer: (_state, update) => update,
    default: () => false,
  }),
  routerCalled: Annotation<boolean>({
    reducer: (_state, update) => update,
    default: () => false,
  }),
  routerPromptTokens: Annotation<number>({
    reducer: (_state, update) => update,
    default: () => 0,
  }),
  answer: Annotation<string>({
    reducer: (_state, update) => update,
    default: () => "",
  }),
  trace: Annotation<TraceEvent[]>({
    reducer: (_state, update) => update,
    default: () => [],
  }),
  llmCalls: Annotation<number>({
    reducer: (_state, update) => update,
    default: () => 0,
  }),
  promptTokens: Annotation<number>({
    reducer: (_state, update) => update,
    default: () => 0,
  }),
});

function assembledInput(state: typeof GraphState.State): string {
  if (state.assembled === null) {
    throw new Error("Context node did not assemble the prompt");
  }
  return state.assembled.input;
}

function strategyForRoute(
  route: ProductionRoute,
  deps: ProductionGraphDeps,
  reflect: boolean,
): ReasoningStrategy {
  if (route === "team") {
    if (!deps.team) {
      throw new InvalidRouteDecisionError("team strategy is not configured");
    }
    return deps.team;
  }
  if (route === "reflect") {
    return withReflection(deps.strategies.react, deps.reflectionOpts ?? {});
  }
  const base = deps.strategies[route];
  if (reflect) {
    return withReflection(base, deps.reflectionOpts ?? {});
  }
  return base;
}

export function createProductionGraph(deps: ProductionGraphDeps): ProductionGraph {
  const contextNode = async (state: typeof GraphState.State) => {
    const assembled = buildContext({
      memories: state.memories,
      summary: state.summary,
      window: state.window,
      message: state.message,
    });
    return { assembled };
  };

  const routerNode = async (state: typeof GraphState.State) => {
    if (state.override !== null) {
      return {
        route: state.override,
        reason: OVERRIDE_REASON,
        routeOverride: true,
        routerCalled: false,
        routerPromptTokens: 0,
      };
    }

    const raw = await deps.router(assembledInput(state));
    const decision = parseRouteDecision(raw);
    return {
      route: decision.route,
      reason: decision.reason,
      routeOverride: false,
      routerCalled: true,
      routerPromptTokens: raw.promptTokens ?? 0,
    };
  };

  const runRoute = (route: ProductionRoute) => {
    return async (state: typeof GraphState.State) => {
      setCurrentModelNode(route);
      const strategy = strategyForRoute(route, deps, state.reflectFlag);
      const result = await strategy.run(assembledInput(state));
      return {
        answer: result.answer,
        trace: stampNode(result.trace, route),
        llmCalls: result.metrics.llmCalls,
        promptTokens: result.metrics.promptTokens ?? 0,
      };
    };
  };

  const responseNode = async (state: typeof GraphState.State) => {
    if (state.route === null) {
      throw new InvalidRouteDecisionError();
    }
    const routeEvent: TraceEvent = {
      type: "route",
      content: `${state.route} — ${state.reason}`,
      node: "router",
      route: state.route,
      reason: state.reason,
      override: state.routeOverride,
    };
    return {
      answer: state.answer,
      trace: [routeEvent, ...state.trace],
      llmCalls: state.llmCalls + (state.routerCalled ? 1 : 0),
      promptTokens: state.promptTokens + state.routerPromptTokens,
    };
  };

  const compiled = new StateGraph(GraphState)
    .addNode("context", contextNode)
    .addNode("router", routerNode)
    .addNode("react", runRoute("react"))
    .addNode("plan-and-execute", runRoute("plan-and-execute"))
    .addNode("reflect", runRoute("reflect"))
    .addNode("team", runRoute("team"))
    .addNode("response", responseNode)
    .addEdge(START, "context")
    .addEdge("context", "router")
    .addConditionalEdges("router", (state) => {
      if (state.route === null) {
        throw new InvalidRouteDecisionError();
      }
      return state.route;
    }, {
      react: "react",
      "plan-and-execute": "plan-and-execute",
      reflect: "reflect",
      team: "team",
    })
    .addEdge("react", "response")
    .addEdge("plan-and-execute", "response")
    .addEdge("reflect", "response")
    .addEdge("team", "response")
    .addEdge("response", END)
    .compile();

  return {
    async run(input: ProductionGraphInput): Promise<StrategyResult> {
      const started = Date.now();
      const finalState = await compiled.invoke({
        memories: input.memories ?? [],
        summary: input.summary ?? null,
        window: input.window ?? [],
        message: input.message,
        override: input.strategy ?? null,
        reflectFlag: input.reflect ?? false,
      });
      return {
        answer: finalState.answer,
        trace: finalState.trace,
        metrics: {
          llmCalls: finalState.llmCalls,
          latencyMs: Date.now() - started,
          promptTokens: finalState.promptTokens,
        },
      };
    },
  };
}
