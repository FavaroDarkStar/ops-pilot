import { chatSuccessSchema, type ChatSuccess } from "./schemas.js";
import { apiFetch, readJson } from "./client.js";

export async function decideApproval(
  baseUrl: string,
  pendingApprovalId: string,
  decision: "approve" | "deny",
): Promise<ChatSuccess> {
  const response = await apiFetch(
    baseUrl,
    `/approvals/${encodeURIComponent(pendingApprovalId)}/decide`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ decision }),
    },
  );
  const json = await readJson(response);
  if (!response.ok) {
    throw new Error(
      typeof json === "object" &&
        json !== null &&
        "error" in json &&
        typeof (json as { error: unknown }).error === "string"
        ? (json as { error: string }).error
        : `Erro HTTP ${response.status}`,
    );
  }
  const parsed = chatSuccessSchema.safeParse(json);
  if (!parsed.success) {
    throw new Error("Resposta inesperada ao decidir aprovação.");
  }
  return parsed.data;
}