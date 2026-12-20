import { tool } from "@langchain/core/tools";
import { z } from "zod";

import type { MemoryStore } from "../memory/memory-store.js";
import { currentMemoryUserId } from "../memory/turn-context.js";

export const FORGET_PREFERENCE_TOOL_NAME = "forget_preference";

export const FORGET_PREFERENCE_TOOL_DESCRIPTION =
  "Esquece uma preferencia ou fato aprendido deste plantonista a partir da descricao, sem exigir o identificador. Use quando o plantonista pedir para esquecer uma preferencia e o recall nao tiver mostrado o Memory.id. Nao use para resolver incidente, apagar conversa, turno sem userId, ou quando o id ja estiver visivel e forget bastar.";

export const forgetPreferenceSchema = z.object({
  preference: z
    .string()
    .min(1)
    .refine((value) => value.trim().length > 0)
    .describe(
      "Descricao da preferencia ou fato a esquecer, em linguagem natural. Nao e o Memory.id.",
    ),
});

export function createForgetPreferenceTool(store: MemoryStore) {
  return tool(
    async ({ preference }) => {
      const userId = currentMemoryUserId();
      if (userId === undefined) {
        return "Memória indisponível neste turno: informe userId.";
      }
      const description = preference.trim();
      if (description.length === 0) {
        return "Error: preferência vazia.";
      }
      const hits = await store.recall(userId, description);
      const best = hits[0];
      if (best === undefined) {
        return "Preferência não encontrada";
      }
      await store.forget(userId, best.id);
      return `Memória esquecida: ${best.id}`;
    },
    {
      name: FORGET_PREFERENCE_TOOL_NAME,
      description: FORGET_PREFERENCE_TOOL_DESCRIPTION,
      schema: forgetPreferenceSchema,
    },
  );
}
