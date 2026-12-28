import { AsyncLocalStorage } from "node:async_hooks";

import type { ApprovalPendingError } from "./errors.js";

export interface ApprovalTurnContext {
  requestId: string;
  message: string;
  conversationId: string;
  userId?: string;
  grantedApprovalId?: string;
  pendingError?: ApprovalPendingError;
}

const storage = new AsyncLocalStorage<ApprovalTurnContext>();

export function runWithApprovalTurnContext<T>(
  context: ApprovalTurnContext,
  fn: () => Promise<T>,
): Promise<T> {
  return storage.run(context, fn);
}

export function getApprovalTurnContext(): ApprovalTurnContext | undefined {
  return storage.getStore();
}