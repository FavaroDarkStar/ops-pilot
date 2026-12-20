import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { IncidentNotFoundError } from "../domain/errors.js";

import { seedStore } from "./seed.js";
import { SqliteOpsStore } from "./sqlite-ops-store.js";

function count(store: SqliteOpsStore, sql: string): number {
  const row = store.database.prepare(sql).get() as { n: number } | undefined;
  return Number(row?.n ?? 0);
}

test("Mercadinho seed is idempotent: 5 services, 6 alerts (3/3), 3 runbooks", async () => {
  const store = new SqliteOpsStore(":memory:");
  try {
    await seedStore(store);
    await seedStore(store);

    assert.equal(count(store, "SELECT COUNT(*) AS n FROM services"), 5);
    assert.equal(count(store, "SELECT COUNT(*) AS n FROM alerts"), 6);
    assert.equal(count(store, "SELECT COUNT(*) AS n FROM runbooks"), 3);
    assert.equal((await store.getAlerts("firing")).length, 3);
    assert.equal((await store.getAlerts("resolved")).length, 3);

    const checkout = await store.getRunbook("checkout");
    const payments = await store.getRunbook("payments");
    const auth = await store.getRunbook("auth");
    assert.equal(checkout.service, "checkout");
    assert.equal(payments.service, "payments");
    assert.equal(auth.service, "auth");
    assert.ok(checkout.content.length > 0);
  } finally {
    store.close();
  }
});

test("createIncident → list open → resolve → list resolved with resolvedAt and summary", async () => {
  const store = new SqliteOpsStore(":memory:");
  try {
    await seedStore(store);
    const created = await store.createIncident({
      title: "Checkout fora do ar",
      service: "checkout",
      severity: "critical",
    });

    assert.match(created.id, /^inc-\d+-[0-9a-f]+$/);
    assert.equal(created.status, "open");
    assert.equal(created.resolvedAt, null);
    assert.equal(created.summary, null);
    assert.ok(created.createdAt instanceof Date);

    const open = await store.getIncidents("open");
    assert.equal(open.length, 1);
    assert.equal(open[0]?.id, created.id);

    const resolved = await store.resolveIncident(created.id, "pool drenado");
    assert.equal(resolved.status, "resolved");
    assert.ok(resolved.resolvedAt instanceof Date);
    assert.equal(resolved.summary, "pool drenado");

    const resolvedList = await store.getIncidents("resolved");
    assert.equal(resolvedList.length, 1);
    assert.equal(resolvedList[0]?.id, created.id);
    assert.equal((await store.getIncidents("open")).length, 0);
    assert.equal((await store.getIncidents()).length, 1);

    await assert.rejects(
      () => store.resolveIncident("inc-nao-existe"),
      IncidentNotFoundError,
    );
  } finally {
    store.close();
  }
});

test("getAlerts filters firing, resolved and all against Mercadinho seed", async () => {
  const store = new SqliteOpsStore(":memory:");
  try {
    await seedStore(store);

    const all = await store.getAlerts();
    const firing = await store.getAlerts("firing");
    const resolved = await store.getAlerts("resolved");

    assert.equal(all.length, 6);
    assert.equal(firing.length, 3);
    assert.equal(resolved.length, 3);
    assert.ok(firing.every((alert) => alert.status === "firing"));
    assert.ok(resolved.every((alert) => alert.status === "resolved"));
    assert.ok(all.some((alert) => alert.severity === "critical"));
  } finally {
    store.close();
  }
});

test("CHECK constraints reject invalid tier, severity and status", () => {
  const store = new SqliteOpsStore(":memory:");
  try {
    assert.throws(() => {
      store.database
        .prepare("INSERT INTO services (name, tier) VALUES (?, ?)")
        .run("broken", "gold");
    });
    assert.throws(() => {
      store.database
        .prepare(
          "INSERT INTO alerts (id, service, description, severity, status) VALUES (?, ?, ?, ?, ?)",
        )
        .run("alert-x", "payments", "x", "sev1", "firing");
    });
    assert.throws(() => {
      store.database
        .prepare(
          "INSERT INTO alerts (id, service, description, severity, status) VALUES (?, ?, ?, ?, ?)",
        )
        .run("alert-y", "payments", "x", "high", "closed");
    });
    assert.throws(() => {
      store.database
        .prepare(
          "INSERT INTO incidents (id, title, service, severity, status, created_at, resolved_at, summary) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .run("inc-x", "t", "payments", "sev2", "open", Date.now(), null, null);
    });
    assert.throws(() => {
      store.database
        .prepare(
          "INSERT INTO incidents (id, title, service, severity, status, created_at, resolved_at, summary) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .run("inc-y", "t", "payments", "high", "mitigated", Date.now(), null, null);
    });
  } finally {
    store.close();
  }
});

test("file persistence survives close and reopen on the same path", async () => {
  const dir = mkdtempSync(join(tmpdir(), "opspilot-"));
  const dbPath = join(dir, "ops.db");
  try {
    const first = new SqliteOpsStore(dbPath);
    await seedStore(first);
    const created = await first.createIncident({
      title: "Auth degradado",
      service: "auth",
      severity: "high",
    });
    first.close();

    const second = new SqliteOpsStore(dbPath);
    try {
      const incidents = await second.getIncidents();
      assert.equal(incidents.length, 1);
      assert.equal(incidents[0]?.id, created.id);
      assert.equal(incidents[0]?.status, "open");
      assert.equal((await second.getAlerts()).length, 6);
    } finally {
      second.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
