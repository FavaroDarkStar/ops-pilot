import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { parseArgs, SCENARIOS } from "./bench.js";
import { CliParseError } from "./domain/errors.js";
import { MemoryStore } from "./store/in-memory-store.js";
import { BENCH_SEED_PATH } from "./store/seed.js";

test("bench stays on MemoryStore and bench-seed.json", () => {
  const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "bench.ts"), "utf8");
  assert.match(source, /new MemoryStore\(\)/);
  assert.match(source, /BENCH_SEED_PATH/);
  assert.doesNotMatch(source, /SqliteOpsStore/);
  assert.match(BENCH_SEED_PATH, /bench-seed\.json$/);
});


test("parseArgs defaults to C1 C2 C3 and replanner on", () => {
  const args = parseArgs([]);
  assert.deepEqual(args.scenarios, ["C1", "C2", "C3"]);
  assert.equal(args.noReplanner, false);
  assert.equal(args.maxIterations, 10);
});

test("parseArgs --scenario C2 and --no-replanner", () => {
  const args = parseArgs(["--scenario", "C2", "--no-replanner"]);
  assert.deepEqual(args.scenarios, ["C2"]);
  assert.equal(args.noReplanner, true);
});

test("parseArgs rejects unknown --scenario", () => {
  assert.throws(() => parseArgs(["--scenario", "C9"]), CliParseError);
});

test("C1 check: seed + answer with 2 is a hit; opening an incident is a miss", async () => {
  const c1 = SCENARIOS.find((s) => s.id === "C1")!;
  const store = new MemoryStore();
  await store.loadFromJsonFile(BENCH_SEED_PATH);
  assert.equal(await c1.check(store, "Ha 2 alertas criticos disparando."), true);

  await store.createIncident({
    title: "x",
    service: "payment-api",
    severity: "critical",
  });
  assert.equal(await c1.check(store, "Ha 2 alertas criticos disparando."), false);
});

test("C2 check: three sev2 incidents in order, first resolved", async () => {
  const c2 = SCENARIOS.find((s) => s.id === "C2")!;
  const store = new MemoryStore();
  const wait = () => new Promise((resolve) => setTimeout(resolve, 5));
  const checkout = await store.createIncident({
    title: "a",
    service: "checkout",
    severity: "high",
  });
  await wait();
  await store.createIncident({ title: "b", service: "payment", severity: "high" });
  await wait();
  await store.createIncident({ title: "c", service: "catalog", severity: "high" });
  assert.equal(await c2.check(store, ""), false);
  await store.resolveIncident(checkout.id);
  assert.equal(await c2.check(store, ""), true);
});

test("C3 check: one open incident for oldest firing (payment-api) and remaining count", async () => {
  const c3 = SCENARIOS.find((s) => s.id === "C3")!;
  const store = new MemoryStore();
  await store.loadFromJsonFile(BENCH_SEED_PATH);
  await store.createIncident({
    title: "oldest",
    service: "payment-api",
    severity: "critical",
  });
  assert.equal(await c3.check(store, "sobraram 2"), true);
  assert.equal(await c3.check(store, "sobraram 9"), false);
});
