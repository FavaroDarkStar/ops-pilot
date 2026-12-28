import type { StructuredToolInterface } from "@langchain/core/tools";
import { Annotation, END, START, StateGraph } from "@langchain/langgraph";

import { InvalidSupervisorDecisionError } from "../domain/errors.js";
import type {
  ReasoningStrategy,
  SupervisorNext,
  TeamRole,
  TraceEvent,
} from "../domain/types.js";
import type { ResilientChatModel } from "../llm/models.js";

import {
  answerFromBlackboard,
  applyRoleOutput,
  emptyBlackboard,
  type Blackboard,
} from "./blackboard.js";
import {
  createAnalystRole,
  createExecutorRole,
  createPlannerRole,
  type RoleFn,
} from "./roles.js";
import {
  createLlmSupervisor,
  isSupervisorNext,
  isTeamRole,
  type SupervisorFn,
} from "./supervisor.js";

export const TEAM_HANDOFF_CAP = 8;
export const TEAM_TIME_BUDGET_MS = 90_000;
export const TEAM_ROLE_TIMEOUT_MS = 25_000;
export const TEAM_SUPERVISOR_TIMEOUT_MS = 45_000;

const TeamState = Annotation.Root({
  input: Annotation<string>(),
  blackboard: Annotation<Blackboard>({
    reducer: (_state, update) => update,
    default: () => emptyBlackboard(""),
  }),
  next: Annotation<SupervisorNext | null>({
    reducer: (_state, update) => update,
    default: () => null,
  }),
  brief: Annotation<string>({
    reducer: (_state, update) => update,
    default: () => "",
  }),
  handoffCount: Annotation<number>({
    reducer: (_state, update) => update,
    default: () => 0,
  }),
  answer: Annotation<string>({
    reducer: (_state, update) => update,
    default: () => "",
  }),
  trace: Annotation<TraceEvent[]>({
    reducer: (a, b) => a.concat(b),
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
  startedAt: Annotation<number>({
    reducer: (_state, update) => update,
    default: () => Date.now(),
  }),
});

export interface TeamGraphDeps {
  supervisor?: SupervisorFn;
  roles?: Partial<Record<TeamRole, RoleFn>>;
  modelFactory?: () => ResilientChatModel;
  tools?: StructuredToolInterface[];
}

function missingRole(name: TeamRole): RoleFn {
  return async () => {
    throw new Error(`Team role not configured: ${name}`);
  };
}

function resolveRoles(deps: TeamGraphDeps): Record<TeamRole, RoleFn> {
  const tools = deps.tools ?? [];
  return {
    analista:
      deps.roles?.analista ??
      (deps.modelFactory
        ? createAnalystRole(tools, deps.modelFactory)
        : missingRole("analista")),
    planejador:
      deps.roles?.planejador ??
      (deps.modelFactory
        ? createPlannerRole(deps.modelFactory)
        : missingRole("planejador")),
    executor:
      deps.roles?.executor ??
      (deps.modelFactory
        ? createExecutorRole(tools, deps.modelFactory)
        : missingRole("executor")),
  };
}

async function withTimeout<T>(
  ms: number,
  run: () => Promise<T>,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      run(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`team role exceeded ${ms}ms`));
        }, ms);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

function handoffEvent(to: SupervisorNext, brief: string): TraceEvent {
  return {
    type: "handoff",
    content: brief,
    from: "supervisor",
    to,
    brief,
  };
}

export function createTeamGraph(deps: TeamGraphDeps = {}): ReasoningStrategy {
  const roles = resolveRoles(deps);
  const supervisor: SupervisorFn = deps.supervisor
    ?? (deps.modelFactory
      ? createLlmSupervisor(deps.modelFactory)
      : async () => {
          throw new InvalidSupervisorDecisionError("Supervisor not configured");
        });

  const supervisorNode = async (state: typeof TeamState.State) => {
    const overTime = Date.now() - state.startedAt >= TEAM_TIME_BUDGET_MS;
    if (state.handoffCount >= TEAM_HANDOFF_CAP || overTime) {
      const brief = answerFromBlackboard(state.blackboard, state.brief);
      return {
        next: "done" as const,
        brief,
        trace: [handoffEvent("done", brief)],
        llmCalls: state.llmCalls,
        promptTokens: state.promptTokens,
      };
    }

    let verdict: Awaited<ReturnType<SupervisorFn>>;
    try {
      verdict = await withTimeout(TEAM_SUPERVISOR_TIMEOUT_MS, () =>
        supervisor({
          blackboard: state.blackboard,
          handoffCount: state.handoffCount,
        }),
      );
    } catch {
      const brief = answerFromBlackboard(state.blackboard, state.brief);
      return {
        next: "done" as const,
        brief: brief || "turno encerrado: o supervisor excedeu o tempo",
        trace: [
          handoffEvent(
            "done",
            brief || "turno encerrado: o supervisor excedeu o tempo",
          ),
        ],
        llmCalls: state.llmCalls,
        promptTokens: state.promptTokens,
      };
    }
    if (!isSupervisorNext(verdict.next)) {
      throw new InvalidSupervisorDecisionError();
    }

    const roleHandoff = isTeamRole(verdict.next);
    if (
      roleHandoff &&
      state.blackboard.notes.includes(`${verdict.next} excedeu o tempo do turno`)
    ) {
      const brief = answerFromBlackboard(state.blackboard, verdict.brief);
      return {
        next: "done" as const,
        brief,
        trace: [handoffEvent("done", brief)],
        llmCalls: state.llmCalls + 1,
        promptTokens: state.promptTokens + (verdict.promptTokens ?? 0),
      };
    }
    return {
      next: verdict.next,
      brief: verdict.brief,
      handoffCount: roleHandoff ? state.handoffCount + 1 : state.handoffCount,
      trace: [handoffEvent(verdict.next, verdict.brief)],
      llmCalls: state.llmCalls + 1,
      promptTokens: state.promptTokens + (verdict.promptTokens ?? 0),
    };
  };

  const runRole = (role: TeamRole) => {
    return async (state: typeof TeamState.State) => {
      try {
        const result = await withTimeout(TEAM_ROLE_TIMEOUT_MS, () =>
          roles[role]({
            input: state.input,
            brief: state.brief,
            blackboard: state.blackboard,
          }),
        );
        return {
          blackboard: applyRoleOutput(state.blackboard, role, result.text),
          trace: result.trace,
          llmCalls: state.llmCalls + result.llmCalls,
          promptTokens: state.promptTokens + result.promptTokens,
        };
      } catch {
        return {
          blackboard: {
            ...state.blackboard,
            notes: state.blackboard.notes
              ? `${state.blackboard.notes}\n${role} excedeu o tempo do turno`
              : `${role} excedeu o tempo do turno`,
          },
          trace: [
            {
              type: "observation" as const,
              content: `${role} excedeu o tempo do turno`,
            },
          ],
          llmCalls: state.llmCalls,
          promptTokens: state.promptTokens,
        };
      }
    };
  };

  const doneNode = async (state: typeof TeamState.State) => {
    return {
      answer: answerFromBlackboard(state.blackboard, state.brief),
    };
  };

  const compiled = new StateGraph(TeamState)
    .addNode("supervisor", supervisorNode)
    .addNode("analista", runRole("analista"))
    .addNode("planejador", runRole("planejador"))
    .addNode("executor", runRole("executor"))
    .addNode("done", doneNode)
    .addEdge(START, "supervisor")
    .addConditionalEdges(
      "supervisor",
      (state) => {
        if (state.next === null || !isSupervisorNext(state.next)) {
          throw new InvalidSupervisorDecisionError();
        }
        return state.next;
      },
      {
        analista: "analista",
        planejador: "planejador",
        executor: "executor",
        done: "done",
      },
    )
    .addEdge("analista", "supervisor")
    .addEdge("planejador", "supervisor")
    .addEdge("executor", "supervisor")
    .addEdge("done", END)
    .compile();

  return {
    name: "team",
    async run(input: string) {
      const started = Date.now();
      const finalState = await compiled.invoke(
        {
          input,
          blackboard: emptyBlackboard(input),
          startedAt: started,
        },
        { recursionLimit: TEAM_HANDOFF_CAP * 2 + 4 },
      );
      return {
        answer: finalState.answer,
        trace: finalState.trace.map((event) => ({ ...event, node: "team" as const })),
        metrics: {
          llmCalls: finalState.llmCalls,
          latencyMs: Date.now() - started,
          promptTokens: finalState.promptTokens,
        },
      };
    },
  };
}
