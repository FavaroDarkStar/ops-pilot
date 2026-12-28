import { ApprovalPendingError } from "../domain/errors.js";
import { getApprovalTurnContext } from "../domain/approval-context.js";
import type { PendingApprovalStore } from "../store/pending-approval-store.js";

import { formatApprovalSummary } from "./approval-summary.js";
import { OPEN_INCIDENT_TOOL_NAME } from "./open-incident.js";
import { RESOLVE_INCIDENT_TOOL_NAME } from "./resolve-incident.js";

const MUTATING_TOOLS = new Set([
  OPEN_INCIDENT_TOOL_NAME,
  RESOLVE_INCIDENT_TOOL_NAME,
]);

export class ToolApprovalGate {
  constructor(private readonly store: PendingApprovalStore) {}

  isMutating(toolName: string): boolean {
    return MUTATING_TOOLS.has(toolName);
  }

  async beforeMutate(
    tool: string,
    toolArgs: Record<string, unknown>,
  ): Promise<void> {
    const ctx = getApprovalTurnContext();
    if (ctx === undefined) {
      return;
    }

    if (ctx.grantedApprovalId !== undefined) {
      const pending = await this.store.get(ctx.grantedApprovalId);
      if (
        pending !== null &&
        pending.status === "approved" &&
        pending.tool === tool
      ) {
        await this.store.markConsumed(ctx.grantedApprovalId);
        return;
      }
    }

    const created = await this.store.create({
      conversationId: ctx.conversationId,
      message: ctx.message,
      userId: ctx.userId ?? null,
      tool,
      toolArgs,
      summary: formatApprovalSummary(tool, toolArgs),
      requestId: ctx.requestId,
    });

    const pendingError = new ApprovalPendingError({
      pendingApprovalId: created.id,
      conversationId: ctx.conversationId,
      summary: created.summary,
      tool,
      toolArgs,
    });
    ctx.pendingError = pendingError;
    throw pendingError;
  }
}