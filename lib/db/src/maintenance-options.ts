/** Parse maintenance flags without ever exposing connection credentials. */
export function maintenanceOptions(args: string[], connection: string) {
  const target = new URL(connection);
  const host = target.hostname, database = decodeURIComponent(target.pathname.slice(1));
  const apply = args.includes("--apply");
  if (apply && args.includes("--dry-run")) throw new Error("Choose --apply or --dry-run, not both");
  const expected = args.find(a => a.startsWith("--expect-host="))?.slice("--expect-host=".length);
  if (apply && expected !== host) throw new Error("Apply refused: --expect-host=<host> must match the printed target host");
  if (apply && !args.includes("--acknowledge-data-changes")) throw new Error("Apply requires --acknowledge-data-changes");
  for (const arg of args) if (!["--apply", "--dry-run", "--acknowledge-data-changes"].includes(arg) && !arg.startsWith("--expect-host=")) throw new Error("Unknown maintenance option");
  return { host, database, dryRun: !apply };
}
