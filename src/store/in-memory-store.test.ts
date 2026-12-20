import assert from "node:assert/strict";
import test from "node:test";

import { IncidentNotFoundError, RunbookNotFoundError } from "../domain/errors.js";

import { MemoryStore } from "./in-memory-store.js";
import { BENCH_SEED_PATH, SEED_DATA_PATH, seedStore } from "./seed.js";

test("seed JSON loads into MemoryStore: 6 alerts with 3 firing and 3 resolved", async () => {
  const store = new MemoryStore();
  await store.loadFromJsonFile(BENCH_SEED_PATH);

  const all = await store.getAlerts();
  const firing = await store.getAlerts("firing");
  const resolved = await store.getAlerts("resolved");

  assert.equal(all.length, 6);
  assert.equal(firing.length, 3);
  assert.equal(resolved.length, 3);
});

test("Mercadinho seed is idempotent and exposes runbooks", async () => {
  const store = new MemoryStore();
  await seedStore(store, SEED_DATA_PATH);
  await seedStore(store, SEED_DATA_PATH);

  const alerts = await store.getAlerts();
  const checkout = await store.getRunbook("checkout");
  assert.equal(alerts.length, 6);
  assert.equal(checkout.service, "checkout");
  await assert.rejects(() => store.getRunbook("inventory"), RunbookNotFoundError);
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
  assert.equal(first.summary, null);
});

test("resolveIncident sets status, resolvedAt and optional summary", async () => {
  const store = new MemoryStore();
  const created = await store.createIncident({
    title: "Alta taxa",
    service: "payment-api",
    severity: "critical",
  });

  const resolved = await store.resolveIncident(created.id, "mitigado");
  assert.equal(resolved.status, "resolved");
  assert.ok(resolved.resolvedAt instanceof Date);
  assert.equal(resolved.summary, "mitigado");
});

test("resolveIncident throws IncidentNotFoundError for unknown id", async () => {
  const store = new MemoryStore();
  await assert.rejects(
    () => store.resolveIncident("inc-nao-existe"),
    IncidentNotFoundError,
  );
});

test("getIncidents filters by status", async () => {
  const store = new MemoryStore();
  const open = await store.createIncident({
    title: "aberto",
    service: "payments",
    severity: "high",
  });
  const toResolve = await store.createIncident({
    title: "fechar",
    service: "auth",
    severity: "low",
  });
  await store.resolveIncident(toResolve.id);

  assert.equal((await store.getIncidents("open")).map((item) => item.id).includes(open.id), true);
  assert.equal((await store.getIncidents("resolved")).length, 1);
  assert.equal((await store.getIncidents()).length, 2);
});
