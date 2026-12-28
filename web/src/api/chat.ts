import {
  chatPendingSchema,
  chatSuccessSchema,
  type ChatPending,
  type ChatSuccess,
} from "./schemas.js";
import { apiFetch, readJson } from "./client.js";

export type ChatResponse =
  | { kind: "success"; data: ChatSuccess }
  | { kind: "pending"; data: ChatPending };

export async function postChat(
  baseUrl: string,
  body: {
    message: string;
    conversationId?: string;
    grantedApprovalId?: string;
  },
): Promise<ChatResponse> {
  const response = await apiFetch(baseUrl, "/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await readJson(response);

  if (response.status === 200) {
    const parsed = chatSuccessSchema.safeParse(json);
    if (!parsed.success) {
      throw new Error("Resposta inesperada do servidor (200).");
    }
    return { kind: "success", data: parsed.data };
  }

  if (response.status === 202) {
    const parsed = chatPendingSchema.safeParse(json);
    if (!parsed.success) {
      throw new Error("Resposta inesperada do servidor (202).");
    }
    return { kind: "pending", data: parsed.data };
  }

  throw new Error(humanizeChatError(response.status, json));
}

export function humanizeChatError(status: number, json: unknown): string {
  const code =
    typeof json === "object" &&
    json !== null &&
    "error" in json &&
    typeof (json as { error: unknown }).error === "string"
      ? (json as { error: string }).error
      : undefined;
  if (code === "timeout" || status === 504) {
    return "O agente demorou demais para responder. Tente novamente ou simplifique o pedido.";
  }
  if (code === "model_unavailable" || status === 503) {
    return "O modelo está indisponível no momento. Tente novamente em instantes.";
  }
  if (code === "validation_error") {
    return "Pedido inválido. Revise a mensagem e tente de novo.";
  }
  if (code === "unknown_strategy") {
    return "Estratégia desconhecida. Ajuste nas configurações ou envie sem override.";
  }
  return code ?? `Erro HTTP ${status}`;
}