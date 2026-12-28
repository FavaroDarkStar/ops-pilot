import { z } from "zod";

import { promptTokensFromUsage } from "../context/tokens.js";
import { InvalidSupervisorDecisionError } from "../domain/errors.js";
import type { SupervisorNext } from "../domain/types.js";
import { ModelUnavailableError } from "../domain/errors.js";
import type { ResilientChatModel } from "../llm/models.js";

import { blackboardAsText, type Blackboard } from "./blackboard.js";

export const TEAM_ROLES = ["analista", "planejador", "executor"] as const;

export const nextSchema = z.object({
  next: z
    .string()
    .describe("analista | planejador | executor | done"),
  brief: z
    .string()
    .describe(
      "instrução de trabalho para o próximo papel(nó) ou resumo final se done",
    ),
});

export const SUPERVISOR_PROMPT = [
  "Você é o SUPERVISOR do plantão OpsPilot. Escolha exatamente um próximo passo.",
  "Papéis:",
  "- analista: só leitura. Diagnóstico factual com ferramentas de consulta. Não propõe solução. Não abre nem resolve incidente.",
  "- planejador: monta o plano a partir do quadro. Sem ferramentas.",
  "- executor: executa o plano, inclusive abrir/resolver incidente. Mutações passam por aprovação humana.",
  "- done: encerra o turno com um resumo final no brief.",
  "Sequência típica: analista → planejador → executor → done.",
  "Não pule o analista se o quadro ainda não tem achados. Não envie o planejador a usar tools. Não peça mutação ao analista.",
  "Não repita um papel se o quadro já tem o resultado dele.",
  "Se o pedido pede só diagnóstico e plano, use analista → planejador → done. Só chame o executor quando o pedido pedir abrir ou resolver incidente.",
  "Prefira done cedo. O teto é 8 handoffs, mas 2 a 4 bastam na maioria dos turnos.",
  "Devolva next e brief.",
].join("\n");

export type SupervisorDecision = z.infer<typeof nextSchema> & {
  promptTokens?: number;
};

export type SupervisorFn = (input: {
  blackboard: Blackboard;
  handoffCount: number;
}) => Promise<SupervisorDecision>;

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

export function parseSupervisorDecision(value: unknown): {
  next: SupervisorNext;
  brief: string;
} {
  const parsed = nextSchema.safeParse(value);
  if (!parsed.success) {
    throw new InvalidSupervisorDecisionError();
  }
  const next = parsed.data.next.trim();
  if (!isSupervisorNext(next)) {
    throw new InvalidSupervisorDecisionError();
  }
  const brief = parsed.data.brief.trim();
  if (next !== "done" && brief.length === 0) {
    throw new InvalidSupervisorDecisionError();
  }
  return { next, brief: parsed.data.brief };
}

export function isTeamRole(value: string): value is (typeof TEAM_ROLES)[number] {
  return (TEAM_ROLES as readonly string[]).includes(value);
}

export function isSupervisorNext(value: string): value is SupervisorNext {
  return value === "done" || isTeamRole(value);
}

export function createLlmSupervisor(
  modelFactory: () => ResilientChatModel,
): SupervisorFn {
  return async ({ blackboard }) => {
    try {
      const model = modelFactory().withStructuredOutput(nextSchema, {
        includeRaw: true,
      });
      const output = structuredOutputParts(
        await model.invoke([
          ["system", SUPERVISOR_PROMPT],
          ["user", blackboardAsText(blackboard)],
        ]),
      );
      const decision = parseSupervisorDecision(output.parsed);
      return { ...decision, promptTokens: output.promptTokens };
    } catch (error) {
      if (error instanceof ModelUnavailableError) {
        throw error;
      }
      if (error instanceof InvalidSupervisorDecisionError) {
        throw error;
      }
      throw new InvalidSupervisorDecisionError();
    }
  };
}
