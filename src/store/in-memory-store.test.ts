import assert from "node:assert/strict";
import test from "node:test";

import { IncidentNotFoundError } from "../domain/errors.js";

import { SEED_JSON_PATH } from "./json-document.js";
import { MemoryStore } from "./in-memory-store.js";

test("seed JSON loads into MemoryStore: 6 alerts with 3 firing and 3 resolved", async () => {
  const store = new MemoryStore();
  await store.loadFromJsonFile(SEED_JSON_PATH);

  const all = await store.getAlerts();
  const firing = await store.getAlerts("firing");
  const resolved = await store.getAlerts("resolved");

  assert.equal(all.length, 6);
  assert.equal(firing.length, 3);
  assert.equal(resolved.length, 3);
});

test("createIncident generates unique inc- ids", async () => {
  const store = new MemoryStore();
  const first = await store.createIncident({
    title: "Alta taxa",
    service: "payment-api",
    severity: "critical",
  });
  const second = await store.createIncident({
    title: "Outro",
    service: "auth-service",
    severity: "high",
  });

  assert.match(first.id, /^inc-\d+-[0-9a-f]+$/);
  assert.notEqual(first.id, second.id);
  assert.equal(first.status, "open");
  assert.equal(first.resolvedAt, null);
});

test("resolveIncident sets status and resolvedAt", async () => {
  const store = new MemoryStore();
  const created = await store.createIncident({
    title: "Alta taxa",
    service: "payment-api",
    severity: "critical",
  });

  const resolved = await store.resolveIncident(created.id);
  assert.equal(resolved.status, "resolved");
  assert.ok(resolved.resolvedAt instanceof Date);
});

test("resolveIncident throws IncidentNotFoundError for unknown id", async () => {
  const store = new MemoryStore();
  await assert.rejects(
    () => store.resolveIncident("inc-nao-existe"),
    IncidentNotFoundError,
  );
});
