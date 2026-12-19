import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import { RUNTIME_JSON_PATH, SEED_JSON_PATH, readDocument } from "../store/json-document.js";
import { JsonFileStore } from "../store/json-store.js";
import { seedStore } from "../store/seed.js";

async function main(): Promise<void> {
  const template = await readDocument(SEED_JSON_PATH);
  await mkdir(dirname(RUNTIME_JSON_PATH), { recursive: true });
  await writeFile(RUNTIME_JSON_PATH, `${JSON.stringify(template, null, 2)}\n`, "utf8");

  const store = new JsonFileStore(RUNTIME_JSON_PATH);
  await store.load();
  await seedStore(store);

  const all = await store.getAlerts();
  const firing = await store.getAlerts("firing");
  const resolved = await store.getAlerts("resolved");
  console.log(
    `Seed JSON ok: ${template.services.length} serviços, ${all.length} alertas (${firing.length} firing, ${resolved.length} resolved) em data/opspilot.json`,
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
