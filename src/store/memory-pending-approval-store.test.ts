import assert from "node:assert/strict";
import test from "node:test";

import { ApprovalAlreadyDecidedError } from "../domain/errors.js";
import { MemoryPendingApprovalStore } from "./pending-approval-store.js";

test("pending approval create and decide", async () => {
  const store = new MemoryPendingApprovalStore();
  const created = await store.create({
    conversationId: "conv-1",
    message: "abra incidente",
    userId: null,
    tool: "open_incident",
    toolArgs: { title: "t", service: "payments", severity: "high" },
    summary: "Abrir incidente",
    requestId: "req-1",
  });
  assert.equal(created.status, "pending");

  const approved = await store.markApproved(created.id);
  assert.equal(approved.status, "approved");
  await store.markConsumed(created.id);
  const consumed = await store.get(created.id);
  assert.equal(consumed?.status, "consumed");

  const denied = await store.create({
    conversationId: "conv-2",
    message: "negar",
    userId: null,
    tool: "resolve_incident",
    toolArgs: { id: "inc-1" },
    summary: "Resolver",
    requestId: "req-2",
  });
  await store.markDenied(denied.id);
  await assert.rejects(
    () => store.markApproved(denied.id),
    ApprovalAlreadyDecidedError,
  );
});