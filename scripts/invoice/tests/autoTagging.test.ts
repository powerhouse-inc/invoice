import { describe, expect, it } from "vitest";
import { autoTagLineItem } from "../autoTagging.js";

describe("autoTagLineItem", () => {
  it.each([
    "Capital markets",
    "Current month retainer",
    "Flaw remediation",
    "Uploads pipeline",
    "bookingXcom charge",
    "Delta variation analysis",
  ])("does not apply an unrelated rule to %s", (description) => {
    expect(autoTagLineItem(description, 100)).toBeNull();
  });

  it("tags Consulting services - United Kingdom as consulting", () => {
    expect(
      autoTagLineItem(
        "Consulting services - United Kingdom",
        100,
        "United Kingdom",
      ),
    ).toMatchObject({
      tag: { value: "4009" },
      method: "keyword",
    });
  });

  it.each([
    ["API access", "701", "keyword"],
    ["Law services", "4001", "keyword"],
    ["Office rent", "469", "keyword"],
    ["Paid ads", "400", "keyword"],
    ["Annual subscription", "485", "keyword"],
    ["Software subscription", "701", "keyword"],
    ["Booking.com reservation", "3003", "vendor"],
    ["United Airlines booking", "3002", "vendor"],
    ["Delta flight to New York", "3002", "vendor"],
  ])("tags %s as %s", (description, account, method) => {
    expect(autoTagLineItem(description, 100)).toMatchObject({
      tag: { value: account },
      method,
    });
  });
});
