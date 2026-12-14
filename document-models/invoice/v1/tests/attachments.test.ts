import {
  addLineItemReceipt,
  isInvoiceDocument,
  reducer,
  removeLineItemReceipt,
  setBaseInvoice,
  setTimeTrackingReport,
  utils,
} from "document-models/invoice/v1";
import { describe, expect, it } from "vitest";

// The mock generator can't invent an AttachmentRef, so the inputs name one.
const ref = "attachment://v1:0f1e2d3c4b5a69788796a5b4c3d2e1f0" as const;

describe("AttachmentsOperations", () => {
  it("should handle setTimeTrackingReport operation", () => {
    const document = utils.createDocument();
    const input = { timeTrackingReport: ref };

    const updatedDocument = reducer(document, setTimeTrackingReport(input));

    expect(isInvoiceDocument(updatedDocument)).toBe(true);
    expect(updatedDocument.operations.global).toHaveLength(1);
    expect(updatedDocument.operations.global[0].action.type).toBe(
      "SET_TIME_TRACKING_REPORT",
    );
    expect(updatedDocument.operations.global[0].action.input).toStrictEqual(
      input,
    );
    expect(updatedDocument.operations.global[0].index).toEqual(0);
  });

  it("should handle setBaseInvoice operation", () => {
    const document = utils.createDocument();
    const input = { baseInvoice: ref };

    const updatedDocument = reducer(document, setBaseInvoice(input));

    expect(isInvoiceDocument(updatedDocument)).toBe(true);
    expect(updatedDocument.operations.global).toHaveLength(1);
    expect(updatedDocument.operations.global[0].action.type).toBe(
      "SET_BASE_INVOICE",
    );
    expect(updatedDocument.operations.global[0].action.input).toStrictEqual(
      input,
    );
    expect(updatedDocument.operations.global[0].index).toEqual(0);
  });

  it("should handle addLineItemReceipt operation", () => {
    const document = utils.createDocument();
    const input = { lineItemId: "line-item-1", receipt: ref };

    const updatedDocument = reducer(document, addLineItemReceipt(input));

    expect(isInvoiceDocument(updatedDocument)).toBe(true);
    expect(updatedDocument.operations.global).toHaveLength(1);
    expect(updatedDocument.operations.global[0].action.type).toBe(
      "ADD_LINE_ITEM_RECEIPT",
    );
    expect(updatedDocument.operations.global[0].action.input).toStrictEqual(
      input,
    );
    expect(updatedDocument.operations.global[0].index).toEqual(0);
  });

  it("should handle removeLineItemReceipt operation", () => {
    const document = utils.createDocument();
    const input = { lineItemId: "line-item-1", receipt: ref };

    const updatedDocument = reducer(document, removeLineItemReceipt(input));

    expect(isInvoiceDocument(updatedDocument)).toBe(true);
    expect(updatedDocument.operations.global).toHaveLength(1);
    expect(updatedDocument.operations.global[0].action.type).toBe(
      "REMOVE_LINE_ITEM_RECEIPT",
    );
    expect(updatedDocument.operations.global[0].action.input).toStrictEqual(
      input,
    );
    expect(updatedDocument.operations.global[0].index).toEqual(0);
  });
});
