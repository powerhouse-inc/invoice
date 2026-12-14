/**
 * The row sends what the user typed and the reducer prices the line. These
 * tests check that the row's preview is what the reducer stores, for the
 * sequences a user types, and that a version 1 invoice still accepts the full
 * set of prices the row sends it.
 */
import { generateId } from "document-model";
import * as v1 from "document-models/invoice/v1";
import * as v2 from "document-models/invoice/v2";
import { describe, expect, it } from "vitest";
import {
  applyPriceEdit,
  EMPTY_PRICE_DRAFT,
  isAllowedNumberText,
  isAllowedTaxText,
  lineItemDisplayValues,
  normalizeTypedField,
  previewLineItemPrices,
  type LineItemNumericField,
  type LineItemPriceDraft,
  type LineItemPrices,
} from "./lineItemPricing.js";

const stored: LineItemPrices = {
  quantity: 3,
  taxPercent: 19,
  unitPriceTaxExcl: 50,
  unitPriceTaxIncl: 59.5,
  totalPriceTaxExcl: 150,
  totalPriceTaxIncl: 178.5,
};

function typed(...edits: [LineItemNumericField, string][]): LineItemPriceDraft {
  return edits.reduce<LineItemPriceDraft>(
    (draft, [field, raw]) => applyPriceEdit(draft, field, raw),
    EMPTY_PRICE_DRAFT,
  );
}

/** Stores `stored` in a version 2 invoice, sends `changes`, reads the line back. */
function savedByReducer(changes: Partial<LineItemPrices>) {
  const id = generateId();
  let doc = v2.utils.createDocument();
  doc = v2.reducer(
    doc,
    v2.addLineItem({
      id,
      description: "Line",
      currency: "EUR",
      quantity: stored.quantity,
      taxPercent: stored.taxPercent,
      unitPriceTaxExcl: stored.unitPriceTaxExcl,
    }),
  );
  doc = v2.reducer(doc, v2.editLineItem({ id, ...changes }));
  expect(doc.operations.global[1].error).toBeUndefined();
  const line = doc.state.global.lineItems[0];
  return {
    quantity: line.quantity,
    taxPercent: line.taxPercent,
    unitPriceTaxExcl: line.unitPriceTaxExcl,
    unitPriceTaxIncl: line.unitPriceTaxIncl,
    totalPriceTaxExcl: line.totalPriceTaxExcl,
    totalPriceTaxIncl: line.totalPriceTaxIncl,
  };
}

describe("the row preview is what the reducer stores", () => {
  const sequences: Record<string, [LineItemNumericField, string][]> = {
    "nothing typed": [],
    "a unit price after a total excl. tax": [
      ["totalPriceTaxExcl", "3000"],
      ["unitPriceTaxExcl", "50"],
    ],
    "a total incl. tax, then a quantity": [
      ["totalPriceTaxIncl", "1000"],
      ["quantity", "4"],
    ],
    "a quantity alone": [["quantity", "7"]],
    "a tax rate after a unit price": [
      ["unitPriceTaxExcl", "12.5"],
      ["taxPercent", "8.1"],
    ],
    "a total excl. tax with a new tax rate": [
      ["taxPercent", "7"],
      ["totalPriceTaxExcl", "0.5"],
    ],
  };

  for (const [name, edits] of Object.entries(sequences)) {
    it(name, () => {
      const preview = previewLineItemPrices(stored, typed(...edits), 2);
      expect(preview.error).toBeNull();
      expect(preview.prices).toEqual(savedByReducer(preview.changes));
    });
  }

  it("sends only the fields typed, with the last price typed", () => {
    const preview = previewLineItemPrices(
      stored,
      typed(["totalPriceTaxExcl", "3000"], ["unitPriceTaxExcl", "50"]),
      2,
    );
    expect(preview.changes).toEqual({ unitPriceTaxExcl: 50 });
  });

  it("keeps a typed total exactly when the quantity changes", () => {
    const preview = previewLineItemPrices(
      stored,
      typed(["totalPriceTaxIncl", "1000"], ["quantity", "4"]),
      2,
    );
    expect(preview.prices).toMatchObject({
      quantity: 4,
      totalPriceTaxIncl: 1000,
      unitPriceTaxIncl: 250,
    });
  });

  it("keeps six decimals for a six-decimal currency", () => {
    const preview = previewLineItemPrices(
      stored,
      typed(["unitPriceTaxExcl", "0.123456"], ["taxPercent", "0"]),
      6,
    );
    expect(preview.prices?.unitPriceTaxExcl).toBe(0.123456);
    expect(preview.prices?.totalPriceTaxExcl).toBe(0.370368);
  });

  it("shows the reducer's refusal instead of a price", () => {
    const preview = previewLineItemPrices(
      stored,
      typed(["totalPriceTaxIncl", "100"], ["quantity", "0"]),
      2,
    );
    expect(preview.prices).toBeNull();
    expect(preview.error).toMatch(/Quantity can't be 0/);
  });

  it("counts an emptied quantity as 1", () => {
    const preview = previewLineItemPrices(stored, typed(["quantity", ""]), 2);
    expect(preview.changes.quantity).toBe(1);
  });
});

describe("a new row", () => {
  it("has nothing to save until a price is typed", () => {
    const preview = previewLineItemPrices(null, typed(["quantity", "2"]), 2);
    expect(preview.prices).toBeNull();
  });

  it("adds through the version 2 reducer with only what was typed", () => {
    const preview = previewLineItemPrices(
      null,
      typed(
        ["quantity", "2"],
        ["taxPercent", "25"],
        ["unitPriceTaxExcl", "100"],
      ),
      2,
    );
    let doc = v2.utils.createDocument();
    doc = v2.reducer(
      doc,
      v2.addLineItem({
        id: generateId(),
        description: "New",
        currency: "EUR",
        quantity: 1,
        ...preview.changes,
      }),
    );
    expect(doc.operations.global[0].error).toBeUndefined();
    expect(doc.state.global.lineItems[0]).toMatchObject({
      ...preview.prices,
    });
  });
});

describe("a version 1 invoice", () => {
  it("accepts the full set of prices the row sends it, on add and on edit", () => {
    const id = generateId();
    const added = previewLineItemPrices(
      null,
      typed(
        ["quantity", "3"],
        ["taxPercent", "19"],
        ["totalPriceTaxIncl", "1000"],
      ),
      2,
    );
    expect(added.prices).not.toBeNull();
    let doc = v1.utils.createDocument();
    doc = v1.reducer(
      doc,
      v1.addLineItem({
        id,
        description: "Line",
        currency: "EUR",
        ...(added.prices ?? stored),
      }),
    );
    expect(doc.operations.global[0].error).toBeUndefined();

    const edited = previewLineItemPrices(
      added.prices,
      typed(["unitPriceTaxExcl", "33.33"], ["taxPercent", "8.1"]),
      2,
    );
    doc = v1.reducer(doc, v1.editLineItem({ id, ...edited.prices }));
    expect(doc.operations.global[1].error).toBeUndefined();
    expect(doc.state.global.lineItems[0].unitPriceTaxExcl).toBe(33.33);
  });
});

describe("what the inputs show", () => {
  it("shows the typed text, and derived values rounded for display", () => {
    const draft = typed(["totalPriceTaxIncl", "1000"], ["quantity", "3"]);
    const preview = previewLineItemPrices(stored, draft, 2);
    const shown = lineItemDisplayValues(
      preview.prices ?? stored,
      draft,
      2,
      false,
    );
    expect(shown).toMatchObject({
      quantity: "3",
      totalPriceTaxIncl: "1000",
      unitPriceTaxExcl: "280.11",
      totalPriceTaxExcl: "840.34",
    });
  });

  it("shows empty price fields on a new row until a price is typed", () => {
    const draft = typed(["quantity", "2"]);
    const shown = lineItemDisplayValues(stored, draft, 2, true);
    expect(shown.unitPriceTaxExcl).toBe("");
    expect(shown.totalPriceTaxIncl).toBe("");
    expect(shown.taxPercent).toBe("");
  });

  it("shows what will be saved once a field loses focus", () => {
    const draft = typed(["quantity", ""], ["unitPriceTaxExcl", "5."]);
    const preview = previewLineItemPrices(stored, draft, 2);
    const prices = preview.prices ?? stored;
    const afterQuantity = normalizeTypedField(draft, "quantity", prices, 2);
    expect(afterQuantity.typed.quantity).toBe("1");
    const afterUnit = normalizeTypedField(
      afterQuantity,
      "unitPriceTaxExcl",
      prices,
      2,
    );
    expect(afterUnit.typed.unitPriceTaxExcl).toBe("5");
  });

  it("accepts tax between 0 and 100 with decimals, and amounts up to the precision", () => {
    expect(isAllowedTaxText("8.1")).toBe(true);
    expect(isAllowedTaxText("100")).toBe(true);
    expect(isAllowedTaxText("101")).toBe(false);
    expect(isAllowedTaxText("-1")).toBe(false);
    expect(isAllowedNumberText("0.12", 2)).toBe(true);
    expect(isAllowedNumberText("0.123", 2)).toBe(false);
    expect(isAllowedNumberText("0.123456", 6)).toBe(true);
  });
});
