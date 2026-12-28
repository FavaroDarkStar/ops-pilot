import assert from "node:assert/strict";
import test from "node:test";

import {
  applyRoleOutput,
  blackboardAsText,
  emptyBlackboard,
} from "./blackboard.js";

test("US1: blackboardAsText includes non-empty fields", () => {
  const text = blackboardAsText({
    pedido: "coordene o checkout",
    findings: "alerta firing em checkout",
    plan: "",
    results: "",
    notes: "",
  });
  assert.match(text, /Pedido: coordene o checkout/);
  assert.match(text, /Achados:/);
  assert.match(text, /alerta firing em checkout/);
  assert.equal(text.includes("Plano:"), false);
});

test("US1: applyRoleOutput writes findings for analista", () => {
  const next = applyRoleOutput(emptyBlackboard("pedido"), "analista", "  achado  ");
  assert.equal(next.findings, "achado");
});
