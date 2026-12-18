import {
  addLineItem,
  editInvoice,
  editLineItem,
  reducer,
  utils,
} from "document-models/invoice/v2";
import { describe, expect, it } from "vitest";

const line = (id: string, currency: string) =>
  addLineItem({
    id,
    description: `Line ${id}`,
    quantity: 1,
    unitPriceTaxExcl: 100,
    taxPercent: 0,
    currency,
  });

const currencies = (doc: ReturnType<typeof utils.createDocument>) =>
  doc.state.global.lineItems.map((item) => item.currency);

describe("invoice currency and its line items", () => {
  it("sets the new currency on the line items added before it", () => {
    let doc = utils.createDocument();
    doc = reducer(doc, line("a", ""));
    doc = reducer(doc, line("b", "USD"));
    doc = reducer(doc, editInvoice({ currency: "EUR" }));

    expect(doc.state.global.currency).toBe("EUR");
    expect(currencies(doc)).toEqual(["EUR", "EUR"]);
    expect(doc.operations.global.every((op) => !op.error)).toBe(true);
  });

  it("leaves line items alone when the edit does not touch the currency", () => {
    let doc = utils.createDocument();
    doc = reducer(doc, editInvoice({ currency: "EUR" }));
    doc = reducer(doc, line("a", "EUR"));
    doc = reducer(doc, editLineItem({ id: "a", currency: "USD" }));
    doc = reducer(doc, editInvoice({ notes: "thanks" }));

    expect(currencies(doc)).toEqual(["USD"]);
  });

  it("sets the currency on an invoice without line items", () => {
    let doc = utils.createDocument();
    doc = reducer(doc, editInvoice({ currency: "GBP" }));

    expect(doc.state.global.currency).toBe("GBP");
    expect(doc.state.global.lineItems).toEqual([]);
  });

  it("gives a line item added without a currency the invoice's", () => {
    let doc = utils.createDocument();
    doc = reducer(doc, editInvoice({ currency: "USDC" }));
    doc = reducer(doc, line("a", ""));
    doc = reducer(doc, line("b", "EUR"));

    expect(currencies(doc)).toEqual(["USDC", "EUR"]);
  });

  it("does not change line items once the invoice is not editable", () => {
    let doc = utils.createDocument();
    doc = reducer(doc, line("a", ""));
    doc = {
      ...doc,
      state: {
        ...doc.state,
        global: { ...doc.state.global, status: "ISSUED" },
      },
    };
    doc = reducer(doc, editInvoice({ currency: "EUR" }));

    expect(currencies(doc)).toEqual([""]);
    expect(doc.operations.global.at(-1)?.error).toBeTruthy();
  });
});
