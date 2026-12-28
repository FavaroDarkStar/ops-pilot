import { randomUUID } from "node:crypto";

import {
  ApprovalAlreadyDecidedError,
  ApprovalNotFoundError,
} from "../domain/errors.js";
import type {
  PendingApproval,
  PendingApprovalCreate,
} from "../domain/types.js";

export interface PendingApprovalStore {
  create(input: PendingApprovalCreate): Promise<PendingApproval>;
  get(id: string): Promise<PendingApproval | null>;
  markApproved(id: string): Promise<PendingApproval>;
  markDenied(id: string): Promise<PendingApproval>;
  markConsumed(id: string): Promise<void>;
}

export class MemoryPendingApprovalStore implements PendingApprovalStore {
  private readonly map = new Map<string, PendingApproval>();

  async create(input: PendingApprovalCreate): Promise<PendingApproval> {
    const record: PendingApproval = {
      id: randomUUID(),
      conversationId: input.conversationId,
      message: input.message,
      userId: input.userId,
      tool: input.tool,
      toolArgs: input.toolArgs,
      summary: input.summary,
      status: "pending",
      requestId: input.requestId,
      createdAt: new Date(),
    };
    this.map.set(record.id, record);
    return record;
  }

  async get(id: string): Promise<PendingApproval | null> {
    return this.map.get(id) ?? null;
  }

  async markApproved(id: string): Promise<PendingApproval> {
    const current = await this.requirePending(id);
    const next: PendingApproval = { ...current, status: "approved" };
    this.map.set(id, next);
    return next;
  }

  async markDenied(id: string): Promise<PendingApproval> {
    const current = await this.requirePending(id);
    const next: PendingApproval = { ...current, status: "denied" };
    this.map.set(id, next);
    return next;
  }

  async markConsumed(id: string): Promise<void> {
    const current = this.map.get(id);
    if (current === undefined) {
      throw new ApprovalNotFoundError(id);
    }
    this.map.set(id, { ...current, status: "consumed" });
  }

  private async requirePending(id: string): Promise<PendingApproval> {
    const current = this.map.get(id);
    if (current === undefined) {
      throw new ApprovalNotFoundError(id);
    }
    if (current.status !== "pending") {
      throw new ApprovalAlreadyDecidedError(id);
    }
    return current;
  }
}