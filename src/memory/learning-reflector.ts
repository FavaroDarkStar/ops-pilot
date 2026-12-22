import { z } from "zod";

import type { LearningDecision } from "../domain/types.js";
import type { ResilientChatModel } from "../llm/models.js";

import { DEDUP_MIN_SCORE, type MemoryStore } from "./memory-store.js";
import { looksLikeSecret } from "./secrets.js";

export const learningDecisionSchema = z.object({
  hasLearning: z.boolean(),
  fact: z.string(),
});

export type DistillFn = (message: string) => Promise<unknown>;

export const DISTILL_PROMPT = [
  "Voce destila fatos duraveis da ultima mensagem do plantonista.",
  "hasLearning=true somente se houver preferencia, combinado ou detalhe estavel que deve sobreviver a conversa.",
  "Pedido pontual (listar alertas, abrir incidente, status agora) deve devolver hasLearning=false.",
  "Nunca coloque senha, token, chave, credencial ou equivalente em fact.",
  "Escreva fact no mesmo idioma da mensagem do plantonista; nao traduza.",
  "Se nao houver fato duravel seguro, hasLearning=false e fact=\"\".",
].join(" ");

const pending = new Set<Promise<void>>();

export { looksLikeSecret } from "./secrets.js";

export function acceptLearning(raw: unknown): { fact: string } | null {
  const parsed = learningDecisionSchema.safeParse(raw);
  if (!parsed.success) {
    return null;
  }
  const decision: LearningDecision = parsed.data;
  if (!decision.hasLearning) {
    return null;
  }
  const fact = decision.fact.trim();
  if (fact.length === 0 || looksLikeSecret(fact)) {
    return null;
  }
  return { fact };
}

export async function learnFromTurn(input: {
  userId: string;
  message: string;
  memories: MemoryStore;
  distill: DistillFn;
}): Promise<void> {
  const raw = await input.distill(input.message);
  const accepted = acceptLearning(raw);
  if (accepted === null) {
    return;
  }
  const existing = await input.memories.recall(input.userId, input.message);
  if (existing.some((hit) => hit.score > DEDUP_MIN_SCORE)) {
    return;
  }
  await input.memories.remember(input.userId, accepted.fact);
}

export function scheduleLearning(work: Promise<void>): void {
  const tracked = work
    .catch(() => undefined)
    .finally(() => {
      pending.delete(tracked);
    });
  pending.add(tracked);
}

export async function waitForPendingLearning(): Promise<void> {
  while (pending.size > 0) {
    await Promise.all([...pending]);
  }
}

export function createLlmDistiller(
  modelFactory: () => ResilientChatModel,
): DistillFn {
  return async (message: string) => {
    return modelFactory()
      .withStructuredOutput(learningDecisionSchema)
      .invoke([
        ["system", DISTILL_PROMPT],
        ["user", message],
      ]);
  };
}
