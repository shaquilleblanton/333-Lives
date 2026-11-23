/** Calendar keys use the device's current local timezone, never UTC slicing. */
const pad = (value: number) => String(value).padStart(2, "0");
export function localDay(date = new Date()): string {
  if (!Number.isFinite(date.getTime())) throw new RangeError("Invalid calendar date");
  return `${String(date.getFullYear()).padStart(4, "0")}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
export function parseLocalDay(value: string): Date | null {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!parts) return null;
  const y = Number(parts[1]), m = Number(parts[2]), d = Number(parts[3]);
  const result = new Date(0);
  result.setFullYear(y, m - 1, d);
  result.setHours(0, 0, 0, 0);
  return result.getFullYear() === y && result.getMonth() === m - 1 && result.getDate() === d ? result : null;
}
export function localDateTime(date = new Date()): string {
  return `${localDay(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
export function parseLocalDateTime(value: string): Date | null {
  const parts = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
  if (!parts) return null;
  const date = parseLocalDay(parts[1]);
  if (!date) return null;
  const h = Number(parts[2]), m = Number(parts[3]), s = Number(parts[4] ?? 0);
  if (h > 23 || m > 59 || s > 59) return null;
  date.setHours(h, m, s, 0);
  return date.getHours() === h && date.getMinutes() === m && date.getSeconds() === s ? date : null;
}
export function shiftLocalDay(value: string, days: number): string {
  const date = parseLocalDay(value);
  if (!date || !Number.isInteger(days)) throw new RangeError("Invalid calendar date");
  date.setDate(date.getDate() + days);
  return localDay(date);
}
