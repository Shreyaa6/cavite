import { createDbHandle, PgCaviteStore } from "@cavite/db";
import { buildApp } from "./app.js";

const port = Number(process.env.PORT ?? 3002);
const host = process.env.HOST ?? "127.0.0.1";

const dbHandle = await createDbHandle({
  pgliteDir: process.env.CAVITE_PGLITE_DIR ?? "memory://",
});
const store = new PgCaviteStore(dbHandle.db, process.env.AI_ENCRYPTION_KEY);
await store.seedDemoIfEmpty("demo-user");

const app = buildApp({ store });

app.listen({ port, host }, (err, address) => {
  if (err) {
    console.error(err);
    process.exit(1);
  }
  console.log(`Cavite API listening at ${address}`);
});
