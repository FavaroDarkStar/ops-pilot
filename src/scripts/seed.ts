import { seedStore } from "../store/seed.js";
import { SqliteOpsStore } from "../store/sqlite-ops-store.js";

async function main(): Promise<void> {
  const store = new SqliteOpsStore(process.env.OPSPILOT_DB ?? "./data/opspilot.db");
  try {
    await seedStore(store);
    const services = store.database.prepare("SELECT COUNT(*) AS n FROM services").get() as {
      n: number;
    };
    const runbooks = store.database.prepare("SELECT COUNT(*) AS n FROM runbooks").get() as {
      n: number;
    };
    const all = await store.getAlerts();
    const firing = await store.getAlerts("firing");
    const resolved = await store.getAlerts("resolved");
    console.log(
      `Seed SQLite ok: ${services.n} serviços, ${all.length} alertas (${firing.length} firing, ${resolved.length} resolved), ${runbooks.n} runbooks em ${process.env.OPSPILOT_DB ?? "./data/opspilot.db"}`,
    );
  } finally {
    store.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
