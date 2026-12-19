import { SEED_JSON_PATH, readDocument } from "./json-document.js";
import type { IStore } from "./store.js";

export async function seedStore(store: IStore): Promise<void> {
  const doc = await readDocument(SEED_JSON_PATH);
  for (const service of doc.services) {
    await store.upsertService(service);
  }
  for (const alert of doc.alerts) {
    await store.upsertAlert(alert);
  }
}
