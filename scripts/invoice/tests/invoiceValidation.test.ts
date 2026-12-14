import { describe, expect, it } from "vitest";
import { validateEthAddress } from "../invoiceValidation.js";

const checksummed = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed";
const hex = checksummed.slice(2);

describe("validateEthAddress", () => {
  it.each([checksummed, `0x${hex.toLowerCase()}`, `0x${hex.toUpperCase()}`])(
    "accepts and normalizes %s",
    (address) => {
      expect(validateEthAddress(address)).toEqual({
        valid: true,
        normalized: checksummed,
      });
    },
  );

  it("rejects a mixed-case address with an invalid checksum", () => {
    const address = "0x5AAeb6053F3E94C9b9A09f33669435E7Ef1BeAed";
    expect(validateEthAddress(address)).toEqual({
      valid: false,
      reason: "checksum",
      normalized: address,
    });
  });
});
