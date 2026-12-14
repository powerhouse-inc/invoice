import { describe, expect, it } from "vitest";
import { changedFields } from "./useStoredFieldsDraft.js";

describe("changedFields", () => {
  it("lists only the fields whose stored value changed", () => {
    expect(
      changedFields(
        { name: "Acme", city: "", memo: "" },
        { name: "Acme", city: "Zurich", memo: "" },
      ),
    ).toEqual(["city"]);
  });

  it("finds nothing for an equal object with a new identity", () => {
    expect(changedFields({ name: "Acme" }, { name: "Acme" })).toEqual([]);
  });
});
