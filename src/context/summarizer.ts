import { z } from "zod";

import type { ConversationMessage } from "../domain/types.js";
import type { ResilientChatModel } from "../llm/models.js";
import { setCurrentModelNode } from "../llm/turn-context.js";

export const SUMMARIZER_PROMPT = `
Comprima o trecho de conversa a seguir em no maximo 150 tokens, preservando obrigatoriamente: decisoes tomadas, fatos estabelecidos(nomes, datas, prazos,preferencias), incidentes abertos/resolvidos e pendencias abertas. Descarte cumprimentos e conversa social. Se houver um resumo anterior, incorpore. Responda só o resumo em topicos telegraficos
`;

export const summaryOutputSchema = z.object({
  summary: z.string().trim().min(1),
});

export interface SummarizeInput {
  previousSummary: string | null;
  batch: ConversationMessage[];
}

export type SummarizeFn = (input: SummarizeInput) => Promise<string>;

export function parseSummaryOutput(raw: unknown): string | null {
  if (typeof raw === "string") {
    const parsed = summaryOutputSchema.safeParse({ summary: raw });
    return parsed.success ? parsed.data.summary : null;
  }
  const parsed = summaryOutputSchema.safeParse(raw);
  return parsed.success ? parsed.data.summary : null;
}

function formatBatch(batch: ConversationMessage[]): string {
  return batch.map((entry) => `${entry.role}: ${entry.content}`).join("\n");
}

function buildUserPrompt(input: SummarizeInput): string {
  const previous =
    input.previousSummary && input.previousSummary.trim().length > 0
      ? `Resumo anterior:\n${input.previousSummary.trim()}\n\n`
      : "";
  return `${previous}Trecho:\n${formatBatch(input.batch)}`;
}

function contentToText(content: unknown): string {
  if (typeof content === "string") {
    return content;
  }
  if (Array.isArray(content)) {
    return content
      .map((item) => {
        if (typeof item === "string") {
          return item;
        }
        if (
          item &&
          typeof item === "object" &&
          "text" in item &&
          typeof item.text === "string"
        ) {
          return item.text;
        }
        return "";
      })
      .join(" ")
      .trim();
  }
  return String(content ?? "");
}

export function createLlmSummarizer(
  modelFactory: () => ResilientChatModel,
): SummarizeFn {
  return async (input: SummarizeInput) => {
    setCurrentModelNode("context");
    const response = (await modelFactory().invoke([
      ["system", SUMMARIZER_PROMPT],
      ["user", buildUserPrompt(input)],
    ])) as { content?: unknown };
    const summary = parseSummaryOutput(contentToText(response.content));
    if (summary === null) {
      throw new Error("summarizer returned empty summary");
    }
    return summary;
  };
}
