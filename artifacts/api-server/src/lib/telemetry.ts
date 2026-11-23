/** Applies to errors, transaction names, span descriptions/data and breadcrumbs. */
export function redactTelemetry<T>(value: T): T {
  if (typeof value === "string") return value.replace(/(https?:\/\/[^\s"'<>?]+|\/[A-Za-z0-9_./%:-]+)\?[^\s"'<>]*/g, "$1") as T;
  if (Array.isArray(value)) return value.map(redactTelemetry) as T;
  if (!value || typeof value !== "object" || value instanceof Date) return value;
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [
    key, /(?:^|[._])(?:query_string|query)$/.test(key) ? undefined : key === "token" ? "[Filtered]" : redactTelemetry(entry),
  ])) as T;
}
