/**
 * The `accounting-period` line-item tag: `value` is "YYYY/M" (month without a
 * leading zero) and `label` the month in words, e.g. "March 2025".
 */
export type AccountingPeriodTag = { value: string; label: string };

/**
 * Reads the period from a date picker value ("YYYY-MM-DD" or
 * "YYYY-MM-DDT00:00:00.000Z"). Uses the calendar date as written, never the
 * local time zone, so 1 March stays March everywhere.
 *
 * @returns the tag, `null` when the value was cleared, or `undefined` while
 * it is not a complete date yet.
 */
export function accountingPeriodFromDate(
  dateValue: string,
): AccountingPeriodTag | null | undefined {
  const trimmed = dateValue.trim();
  if (trimmed === "") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (!match) return undefined;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return undefined;
  const label = new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString(
    "en-US",
    { year: "numeric", month: "long", timeZone: "UTC" },
  );
  return { value: `${year}/${month}`, label };
}
