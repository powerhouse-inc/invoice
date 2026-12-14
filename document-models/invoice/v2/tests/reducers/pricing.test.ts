/**
 * Version 2 prices a line in the reducer: a caller sends a quantity, a tax rate
 * and one price, and the reducer derives the rest. These tests send what an
 * API client would send, through the reducer, and read the stored state.
 */
import {
  actions as v1Actions,
  reducer as v1Reducer,
  utils as v1Utils,
} from "document-models/invoice/v1";
import {
  addLineItem,
  deleteLineItem,
  editLineItem,
  reducer,
  resolveLineItemPrices,
  sumLineTotals,
  utils,
} from "document-models/invoice/v2";
import { describe, expect, it } from "vitest";
import { v2 } from "../../../upgrades/v2.js";

const base = {
  id: "line-1",
  description: "Consulting",
  currency: "EUR",
};

function withLine(input: Parameters<typeof addLineItem>[0]) {
  return reducer(utils.createDocument(), addLineItem(input));
}

describe("addLineItem prices the line", () => {
  it("derives the rest from the unit price excluding tax", () => {
    const doc = withLine({
      ...base,
      quantity: 3,
      taxPercent: 19,
      unitPriceTaxExcl: 50,
    });
    expect(doc.operations.global[0].error).toBeUndefined();
    expect(doc.state.global.lineItems[0]).toMatchObject({
      quantity: 3,
      taxPercent: 19,
      unitPriceTaxExcl: 50,
      unitPriceTaxIncl: 59.5,
      totalPriceTaxExcl: 150,
      totalPriceTaxIncl: 178.5,
    });
    expect(doc.state.global.totalPriceTaxExcl).toBe(150);
    expect(doc.state.global.totalPriceTaxIncl).toBe(178.5);
  });

  it("keeps a total including tax exactly and derives the unit prices", () => {
    const doc = withLine({
      ...base,
      quantity: 3,
      taxPercent: 19,
      totalPriceTaxIncl: 1000,
    });
    const line = doc.state.global.lineItems[0];
    expect(line.totalPriceTaxIncl).toBe(1000);
    expect(line.unitPriceTaxIncl).toBeCloseTo(333.333333, 6);
    expect(line.totalPriceTaxExcl).toBeCloseTo(840.336134, 6);
    expect(line.unitPriceTaxExcl).toBeCloseTo(280.112045, 6);
    expect(doc.state.global.totalPriceTaxIncl).toBe(1000);
  });

  it("derives from a unit price including tax", () => {
    const doc = withLine({
      ...base,
      quantity: 2,
      taxPercent: 25,
      unitPriceTaxIncl: 125,
    });
    expect(doc.state.global.lineItems[0]).toMatchObject({
      unitPriceTaxExcl: 100,
      totalPriceTaxExcl: 200,
      totalPriceTaxIncl: 250,
    });
  });

  it("derives from a total excluding tax", () => {
    const doc = withLine({
      ...base,
      quantity: 4,
      taxPercent: 10,
      totalPriceTaxExcl: 200,
    });
    expect(doc.state.global.lineItems[0]).toMatchObject({
      unitPriceTaxExcl: 50,
      unitPriceTaxIncl: 55,
      totalPriceTaxIncl: 220,
    });
  });

  it("defaults the tax rate to 0", () => {
    const doc = withLine({ ...base, quantity: 2, unitPriceTaxExcl: 10 });
    expect(doc.state.global.lineItems[0]).toMatchObject({
      taxPercent: 0,
      unitPriceTaxIncl: 10,
      totalPriceTaxIncl: 20,
    });
  });

  it("accepts several prices when they agree", () => {
    const doc = withLine({
      ...base,
      quantity: 3,
      taxPercent: 19,
      unitPriceTaxExcl: 50,
      unitPriceTaxIncl: 59.5,
      totalPriceTaxExcl: 150,
      totalPriceTaxIncl: 178.5,
    });
    expect(doc.operations.global[0].error).toBeUndefined();
    expect(doc.state.global.lineItems).toHaveLength(1);
  });

  it("refuses prices that disagree, naming them", () => {
    const doc = withLine({
      ...base,
      quantity: 3,
      taxPercent: 19,
      unitPriceTaxExcl: 50,
      totalPriceTaxIncl: 200,
    });
    expect(doc.state.global.lineItems).toHaveLength(0);
    expect(doc.operations.global[0].error).toMatch(
      /totalPriceTaxIncl 200 doesn't match unitPriceTaxExcl 50/,
    );
  });

  it("refuses a line without a price", () => {
    const doc = withLine({ ...base, quantity: 1 });
    expect(doc.state.global.lineItems).toHaveLength(0);
    expect(doc.operations.global[0].error).toMatch(/^Give one price/);
  });

  it("refuses a total price at quantity 0", () => {
    const doc = withLine({ ...base, quantity: 0, totalPriceTaxExcl: 100 });
    expect(doc.state.global.lineItems).toHaveLength(0);
    expect(doc.operations.global[0].error).toMatch(/Quantity can't be 0/);
  });

  it("prices a unit price at quantity 0 as a zero line", () => {
    const doc = withLine({ ...base, quantity: 0, unitPriceTaxExcl: 100 });
    expect(doc.state.global.lineItems[0]).toMatchObject({
      totalPriceTaxExcl: 0,
      totalPriceTaxIncl: 0,
    });
  });

  it("refuses a negative tax rate", () => {
    const doc = withLine({
      ...base,
      quantity: 1,
      taxPercent: -5,
      unitPriceTaxExcl: 10,
    });
    expect(doc.state.global.lineItems).toHaveLength(0);
    expect(doc.operations.global[0].error).toMatch(/Tax percent/);
  });
});

describe("editLineItem reprices the line", () => {
  const start = () =>
    withLine({ ...base, quantity: 3, taxPercent: 19, unitPriceTaxExcl: 50 });

  it("keeps the unit price when only the quantity changes", () => {
    const doc = reducer(start(), editLineItem({ id: base.id, quantity: 4 }));
    expect(doc.state.global.lineItems[0]).toMatchObject({
      quantity: 4,
      unitPriceTaxExcl: 50,
      totalPriceTaxExcl: 200,
      totalPriceTaxIncl: 238,
    });
    expect(doc.state.global.totalPriceTaxIncl).toBe(238);
  });

  it("keeps the unit price when only the tax rate changes", () => {
    const doc = reducer(start(), editLineItem({ id: base.id, taxPercent: 7 }));
    expect(doc.state.global.lineItems[0]).toMatchObject({
      unitPriceTaxExcl: 50,
      unitPriceTaxIncl: 53.5,
      totalPriceTaxIncl: 160.5,
    });
  });

  it("keeps the price that was sent with a new quantity", () => {
    const doc = reducer(
      start(),
      editLineItem({ id: base.id, totalPriceTaxIncl: 1000, quantity: 4 }),
    );
    expect(doc.state.global.lineItems[0]).toMatchObject({
      quantity: 4,
      totalPriceTaxIncl: 1000,
      unitPriceTaxIncl: 250,
    });
  });

  it("derives from a new total excluding tax", () => {
    const doc = reducer(
      start(),
      editLineItem({ id: base.id, totalPriceTaxExcl: 3000 }),
    );
    expect(doc.state.global.lineItems[0]).toMatchObject({
      unitPriceTaxExcl: 1000,
      totalPriceTaxExcl: 3000,
      totalPriceTaxIncl: 3570,
    });
  });

  it("leaves the prices alone when only the description changes", () => {
    const before = start().state.global.lineItems[0];
    const doc = reducer(
      start(),
      editLineItem({ id: base.id, description: "Design" }),
    );
    expect(doc.state.global.lineItems[0]).toEqual({
      ...before,
      description: "Design",
    });
  });

  it("refuses disagreeing prices and keeps the stored line", () => {
    const before = start();
    const doc = reducer(
      before,
      editLineItem({
        id: base.id,
        unitPriceTaxExcl: 60,
        totalPriceTaxExcl: 150,
      }),
    );
    expect(doc.operations.global[1].error).toMatch(/doesn't match/);
    expect(doc.state.global.lineItems[0]).toEqual(
      before.state.global.lineItems[0],
    );
  });

  it("refuses a total price when the quantity becomes 0", () => {
    const doc = reducer(
      start(),
      editLineItem({ id: base.id, quantity: 0, totalPriceTaxIncl: 10 }),
    );
    expect(doc.operations.global[1].error).toMatch(/Quantity can't be 0/);
  });
});

describe("invoice totals", () => {
  it("are the sums of the line totals, after a delete as well", () => {
    let doc = withLine({
      ...base,
      quantity: 3,
      taxPercent: 19,
      totalPriceTaxIncl: 1000,
    });
    doc = reducer(
      doc,
      addLineItem({
        ...base,
        id: "line-2",
        quantity: 1,
        taxPercent: 0,
        unitPriceTaxExcl: 0.1,
      }),
    );
    doc = reducer(
      doc,
      addLineItem({
        ...base,
        id: "line-3",
        quantity: 1,
        taxPercent: 0,
        unitPriceTaxExcl: 0.2,
      }),
    );
    expect(doc.state.global.totalPriceTaxIncl).toBe(1000.3);

    doc = reducer(doc, deleteLineItem({ id: "line-1" }));
    expect(doc.state.global.totalPriceTaxExcl).toBe(0.3);
    expect(doc.state.global.totalPriceTaxIncl).toBe(0.3);
  });
});

describe("resolveLineItemPrices", () => {
  it("refuses numbers that aren't finite", () => {
    expect(resolveLineItemPrices(null, { quantity: Number.NaN })).toMatchObject(
      { ok: false, reason: "invalid" },
    );
    expect(
      resolveLineItemPrices(null, {
        quantity: 1,
        unitPriceTaxExcl: Number.POSITIVE_INFINITY,
      }),
    ).toMatchObject({ ok: false, reason: "invalid" });
  });

  it("needs a quantity for a new line", () => {
    expect(resolveLineItemPrices(null, { unitPriceTaxExcl: 1 })).toMatchObject({
      ok: false,
      reason: "invalid",
      message: "Give the quantity.",
    });
  });

  it("sums nothing to 0", () => {
    expect(sumLineTotals([])).toEqual({
      totalPriceTaxExcl: 0,
      totalPriceTaxIncl: 0,
    });
  });
});

describe("upgrade from version 1", () => {
  it("carries the document over unchanged", () => {
    let doc = v1Utils.createDocument();
    doc = v1Reducer(
      doc,
      v1Actions.addLineItem({
        ...base,
        quantity: 2,
        taxPercent: 0,
        unitPriceTaxExcl: 50,
        unitPriceTaxIncl: 50,
        totalPriceTaxExcl: 100,
        totalPriceTaxIncl: 100,
      }),
    );
    const upgraded = v2.upgradeReducer(doc, v1Actions.cancel());
    expect(upgraded.state).toEqual(doc.state);
    expect(upgraded.initialState).toEqual(doc.initialState);
    expect(v2.toVersion).toBe(2);
  });
});
