import { pool } from "./index";
import { cleanupIntegrity } from "./integrity-cleanup";

// Deliberately never connected to an application startup or publish/build hook.
const apply = process.argv.includes("--apply");
if (apply && !process.argv.includes("--acknowledge-data-changes")) throw new Error("Apply requires --acknowledge-data-changes");
const client = await pool.connect();
try {
  const result = await cleanupIntegrity(client, { dryRun: !apply });
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
} finally { client.release(); await pool.end(); }
