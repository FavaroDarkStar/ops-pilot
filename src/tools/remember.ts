import { tool } from "@langchain/core/tools";
import { z } from "zod";

import {
  InvalidMemoryFactError,
  SecretMemoryFactError,
} from "../domain/errors.js";
import type { MemoryStore } from "../memory/memory-store.js";
import { currentMemoryUserId } from "../memory/turn-context.js";

export const REMEMBER_TOOL_NAME = "remember";

export const REMEMBER_TOOL_DESCRIPTION =
  "Grava um fato estável na memória de longo prazo deste plantonista. Use quando o plantonista pedir para lembrar uma preferência, combinado ou detalhe que deve sobreviver à conversa. Não use para consultar alertas ou incidentes, gravar o histórico inteiro do turno, nem guardar senha, token, chave ou outro segredo.";

export const rememberSchema = z.object({
  fact: z
    .string()
    .min(1)
    .describe("Fato curto a guardar na memória deste plantonista."),
});

export function createRememberTool(store: MemoryStore) {
  return tool(
    async ({ fact }) => {
      const userId = currentMemoryUserId();
      if (userId === undefined) {
        return "Memória indisponível neste turno: informe userId.";
      }
      try {
        const memory = await store.remember(userId, fact);
        return `Memória gravada: [${memory.id}] ${memory.fact}`;
      } catch (error) {
        if (
          error instanceof InvalidMemoryFactError ||
          error instanceof SecretMemoryFactError
        ) {
          return `Error: ${error.message}`;
        }
        throw error;
      }
    },
    {
      name: REMEMBER_TOOL_NAME,
      description: REMEMBER_TOOL_DESCRIPTION,
      schema: rememberSchema,
    },
  );
}
