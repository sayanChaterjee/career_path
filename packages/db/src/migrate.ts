import { config } from "dotenv";
import { fileURLToPath } from "node:url";
import { createDb } from "./client";
import { runMigrations } from "./migrations";

config({ path: fileURLToPath(new URL("../../../.env", import.meta.url)) });

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set (see .env.example)");

const { db, close } = createDb(url, { max: 1 });
try {
  await runMigrations(db);
  console.log("migrations applied");
} finally {
  await close();
}
