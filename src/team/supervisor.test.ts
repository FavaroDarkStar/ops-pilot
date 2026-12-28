import assert from "node:assert/strict";
import test from "node:test";

import { InvalidSupervisorDecisionError } from "../domain/errors.js";

import { nextSchema, parseSupervisorDecision, SUPERVISOR_PROMPT } from "./supervisor.js";

test("US1: nextSchema accepts Portuguese role names and done", () => {
  assert.equal(
    nextSchema.safeParse({ next: "analista", brief: "diagnostique" }).success,
    true,
  );
  assert.equal(
    nextSchema.safeParse({ next: "planejador", brief: "planeje" }).success,
    true,
  );
  assert.equal(
    nextSchema.safeParse({ next: "executor", brief: "abra incidente" }).success,
    true,
  );
  assert.equal(nextSchema.safeParse({ next: "done", brief: "resumo" }).success, true);
});

test("US1: parseSupervisorDecision rejects empty brief for a role", () => {
  assert.throws(
    () => parseSupervisorDecision({ next: "analista", brief: "   " }),
    InvalidSupervisorDecisionError,
  );
});

test("US1: parseSupervisorDecision rejects unknown next", () => {
  assert.throws(
    () => parseSupervisorDecision({ next: "analyst", brief: "x" }),
    InvalidSupervisorDecisionError,
  );
});

test("US1: supervisor prompt lists roles and sequence", () => {
  assert.match(SUPERVISOR_PROMPT, /analista/);
  assert.match(SUPERVISOR_PROMPT, /planejador/);
  assert.match(SUPERVISOR_PROMPT, /executor/);
  assert.match(SUPERVISOR_PROMPT, /done/);
  assert.match(SUPERVISOR_PROMPT, /Prefira done cedo/);
});
