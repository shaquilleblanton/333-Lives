import { pool } from "./index";
import { cleanupIntegrity } from "./integrity-cleanup";
import { maintenanceOptions } from "./maintenance-options";

// Deliberately never connected to an application startup or publish/build hook.
const target = new URL(process.env.DATABASE_URL!);
process.stdout.write(`${JSON.stringify({ host: target.hostname, database: decodeURIComponent(target.pathname.slice(1)) })}\n`);
const options = maintenanceOptions(process.argv.slice(2), process.env.DATABASE_URL!);
const client = await pool.connect();
try {
  const result = await cleanupIntegrity(client, { dryRun: options.dryRun });
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
} finally { client.release(); await pool.end(); }
