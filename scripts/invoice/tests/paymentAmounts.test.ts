import { describe, expect, it } from "vitest";
import {
  amountToUnits,
  executeTransferProposal,
} from "../gnosisTransactionBuilder.js";

describe("amountToUnits", () => {
  it.each([
    [60.599999999999994, 6, 60_600_000n],
    [3.3000000000000003, 6, 3_300_000n],
    [1e-7, 8, 10n],
    ["1e-7", 6, 0n],
    ["5e-7", 6, 1n],
    ["1.234567890123456789", 18, 1_234_567_890_123_456_789n],
    ["1.2345678901234567895", 18, 1_234_567_890_123_456_790n],
  ])("converts %s with %i decimals to %s units", (amount, decimals, units) => {
    expect(amountToUnits(amount, decimals)).toBe(units);
  });

  it.each([0, -1, "-0.1", NaN, Infinity, "1e309", "", "0x1"])(
    "rejects %s as a payment amount",
    (amount) => {
      expect(() => amountToUnits(amount, 6)).toThrow("finite positive number");
    },
  );

  it("rejects fractional and out-of-range token decimals", () => {
    for (const decimals of [-1, 1.5, 256]) {
      expect(() => amountToUnits(1, decimals)).toThrow("Token decimals");
    }
  });
});

it.each(["Polygon", "constructor"])(
  "rejects unsupported chain %s",
  async (chainName) => {
    await expect(executeTransferProposal(chainName, [])).rejects.toThrow(
      "Unsupported payment chain",
    );
  },
);
