import { tool } from "@langchain/core/tools";
import { z } from "zod";

import { MemoryNotFoundError } from "../domain/errors.js";
import type { MemoryStore } from "../memory/memory-store.js";
import { currentMemoryUserId } from "../memory/turn-context.js";

export const FORGET_TOOL_NAME = "forget";

export const FORGET_TOOL_DESCRIPTION =
  "Apaga um fato da memória de longo prazo deste plantonista. Use quando o plantonista pedir para esquecer um fato e o recall tiver mostrado o identificador. Não use para resolver incidente, apagar conversa ou um id de outro plantonista.";

export const forgetSchema = z.object({
  id: z
    .string()
    .min(1)
    .describe(
      "Identificador da memória a apagar (Memory.id), como aparece no recall.",
    ),
});

export function createForgetTool(store: MemoryStore) {
  return tool(
    async ({ id }) => {
      const userId = currentMemoryUserId();
      if (userId === undefined) {
        return "Memória indisponível neste turno: informe userId.";
      }
      try {
        await store.forget(userId, id);
        return `Memória esquecida: ${id}`;
      } catch (error) {
        if (error instanceof MemoryNotFoundError) {
          return `Error: ${error.message}`;
        }
        throw error;
      }
    },
    {
      name: FORGET_TOOL_NAME,
      description: FORGET_TOOL_DESCRIPTION,
      schema: forgetSchema,
    },
  );
}
