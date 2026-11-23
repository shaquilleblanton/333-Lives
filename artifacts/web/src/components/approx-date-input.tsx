export type DatePrecision = "day" | "month" | "year";

export function precisionOf(value: string, approximate: boolean): DatePrecision {
  if (!approximate) return "day";
  if (/^\d{4}$/.test(value)) return "year";
  return "month";
}

/** Convert a value when the user switches precision so nothing is lost
 *  unnecessarily and the result is always a valid stored format. */
export function convertPrecision(value: string, to: DatePrecision, fallbackYear = new Date().getFullYear()): string {
  const y = value.match(/^(\d{4})/)?.[1] ?? String(fallbackYear);
  const m = value.match(/^\d{4}-(\d{2})/)?.[1] ?? "01";
  const d = value.match(/^\d{4}-\d{2}-(\d{2})/)?.[1] ?? "01";
  if (to === "year") return y;
  if (to === "month") return `${y}-${m}`;
  return `${y}-${m}-${d}`;
}

export function ApproxDateInput({
  value, approximate, onChange,
}: {
  value: string;
  approximate: boolean;
  onChange: (value: string, approximate: boolean) => void;
}) {
  const precision = precisionOf(value, approximate);
  const thisYear = new Date().getFullYear();
  const years = Array.from({ length: thisYear - 1899 }, (_, i) => String(thisYear - i));
  const field = "flex-1 min-h-11 rounded-md border border-border bg-card px-3 text-sm text-foreground";
  return (
    <div className="flex flex-col sm:flex-row gap-3">
      <select aria-label="Date precision" value={precision} data-testid="select-date-precision"
        onChange={(e) => {
          const to = e.target.value as DatePrecision;
          onChange(value ? convertPrecision(value, to) : "", to !== "day");
        }}
        className="min-h-11 rounded-md border border-border bg-card px-3 text-sm text-foreground">
        <option value="day">Exact date</option>
        <option value="month">Month and year</option>
        <option value="year">Year only</option>
      </select>
      {precision === "day" && (
        <input type="date" required aria-label="Date" value={value} data-testid="input-date"
          onChange={(e) => onChange(e.target.value, false)} className={field} />
      )}
      {precision === "month" && (
        <input type="month" required aria-label="Month and year" value={value} data-testid="input-month"
          onChange={(e) => onChange(e.target.value, true)} className={field} />
      )}
      {precision === "year" && (
        <select required aria-label="Year" value={value} data-testid="select-year"
          onChange={(e) => onChange(e.target.value, true)} className={field}>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
      )}
    </div>
  );
}
