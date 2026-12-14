import { afterEach, describe, expect, it } from "vitest";
import { accountingPeriodFromDate } from "./accountingPeriod.js";

const originalTimeZone = process.env.TZ;

describe("accountingPeriodFromDate", () => {
  afterEach(() => {
    process.env.TZ = originalTimeZone;
  });

  it("keeps the picked month west of UTC", () => {
    process.env.TZ = "America/New_York";
    expect(accountingPeriodFromDate("2025-03-01T00:00:00.000Z")).toEqual({
      value: "2025/3",
      label: "March 2025",
    });
  });

  it("keeps the picked month east of UTC", () => {
    process.env.TZ = "Asia/Tokyo";
    expect(accountingPeriodFromDate("2024-12-31")).toEqual({
      value: "2024/12",
      label: "December 2024",
    });
  });

  it("clears on an empty value and waits for a complete date", () => {
    expect(accountingPeriodFromDate("")).toBeNull();
    expect(accountingPeriodFromDate("2025-0")).toBeUndefined();
    expect(accountingPeriodFromDate("2025-13-01")).toBeUndefined();
  });
});
