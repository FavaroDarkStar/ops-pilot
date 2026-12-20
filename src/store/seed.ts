import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { z } from "zod";

import type { SeedPayload } from "../domain/types.js";

import type { OpsStore } from "./store.js";

const STORE_DIR = dirname(fileURLToPath(import.meta.url));

export const SEED_DATA_PATH = join(STORE_DIR, "seed-data.json");
export const BENCH_SEED_PATH = join(STORE_DIR, "bench-seed.json");

const serviceSchema = z.object({
  name: z.string().min(1),
  tier: z.enum(["critical", "high", "standard"]),
});

const alertSchema = z.object({
  id: z.string().min(1),
  service: z.string().min(1),
  description: z.string().min(1),
  severity: z.enum(["critical", "high", "medium", "low"]),
  status: z.enum(["firing", "resolved"]),
});

const runbookSchema = z.object({
  service: z.string().min(1),
  content: z.string().min(1),
});

export const seedPayloadSchema = z.object({
  services: z.array(serviceSchema),
  alerts: z.array(alertSchema),
  runbooks: z.array(runbookSchema).default([]),
});

export async function readSeedPayload(path: string): Promise<SeedPayload> {
  const raw = await readFile(path, "utf8");
  return seedPayloadSchema.parse(JSON.parse(raw));
}

export async function seedStore(
  store: OpsStore,
  path: string = SEED_DATA_PATH,
): Promise<SeedPayload> {
  const payload = await readSeedPayload(path);
  for (const service of payload.services) {
    await store.upsertService(service);
  }
  for (const alert of payload.alerts) {
    await store.upsertAlert(alert);
  }
  for (const runbook of payload.runbooks) {
    await store.upsertRunbook(runbook);
  }
  return payload;
}
