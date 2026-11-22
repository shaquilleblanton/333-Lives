/** Pure civil-day math. Bad legacy rows are skipped, never allowed to break a list. */
export function daysUntilAnnual(value: unknown, today: string): number {
  if (typeof value !== "string" || !/^(?:\d{4}-)?\d{2}-\d{2}$/.test(value)) return Infinity;
  const [month, day] = value.slice(-5).split("-").map(Number);
  const proof = new Date(Date.UTC(2000, month - 1, day));
  if (proof.getUTCMonth() !== month - 1 || proof.getUTCDate() !== day) return Infinity;
  const y = Number(today.slice(0, 4)), now = Date.parse(`${today}T12:00:00Z`);
  const occurrence = (year: number) => {
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    return Date.UTC(year, month - 1, month === 2 && day === 29 && !leap ? 28 : day, 12);
  };
  const thisYear = occurrence(y);
  return Math.round(((thisYear >= now ? thisYear : occurrence(y + 1)) - now) / 86400000);
}
