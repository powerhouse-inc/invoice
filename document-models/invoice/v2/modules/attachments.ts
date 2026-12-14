/**
 * The Invoice attachments operations of version 2: their errors and reducers.
 * Migrated from the reducers of the legacy document model by ph migrate.
 */
import {
  AddLineItemReceiptInput,
  invoiceModel,
  RemoveLineItemReceiptInput,
  SetBaseInvoiceInput,
  SetTimeTrackingReportInput,
} from "../definition.js";

/**
 * Statuses in which invoice *content* may still be edited. Workflow operations
 * (status transitions, payments, accounting tags) are deliberately not gated —
 * they are how an issued invoice progresses.
 */
const EDITABLE_STATUSES: string[] = ["DRAFT", "REJECTED"];

export const invoiceAttachments = invoiceModel.module("attachments", {
  operations: (scopes) => ({
    setTimeTrackingReport: scopes.global({
      input: SetTimeTrackingReportInput,
      errors: {
        TimeTrackingReportNotEditableError: {
          code: "TIME_TRACKING_REPORT_NOT_EDITABLE",
          description:
            "Rejected because the invoice status does not permit content edits. Only DRAFT and REJECTED invoices may be edited.",
        },
      },
      reduce(
        state,
        _input,
        { action, errors: { TimeTrackingReportNotEditableError } },
      ) {
        if (!EDITABLE_STATUSES.includes(state.status)) {
          throw new TimeTrackingReportNotEditableError(
            `Cannot change the time tracking report while the invoice is ${state.status}; only DRAFT and REJECTED invoices may be edited`,
          );
        }
        state.timeTrackingReport = action.input.timeTrackingReport ?? null;
      },
    }),
    setBaseInvoice: scopes.global({
      input: SetBaseInvoiceInput,
      errors: {
        BaseInvoiceNotEditableError: {
          code: "BASE_INVOICE_NOT_EDITABLE",
          description:
            "Rejected because the invoice status does not permit content edits. Only DRAFT and REJECTED invoices may be edited.",
        },
      },
      reduce(
        state,
        _input,
        { action, errors: { BaseInvoiceNotEditableError } },
      ) {
        if (!EDITABLE_STATUSES.includes(state.status)) {
          throw new BaseInvoiceNotEditableError(
            `Cannot change the base invoice while the invoice is ${state.status}; only DRAFT and REJECTED invoices may be edited`,
          );
        }
        state.baseInvoice = action.input.baseInvoice ?? null;
      },
    }),
    addLineItemReceipt: scopes.global({
      input: AddLineItemReceiptInput,
      errors: {
        ReceiptNotAddableError: {
          code: "RECEIPT_NOT_ADDABLE",
          description:
            "Rejected because the invoice status does not permit content edits. Only DRAFT and REJECTED invoices may be edited.",
        },
      },
      reduce(state, _input, { action, errors: { ReceiptNotAddableError } }) {
        if (!EDITABLE_STATUSES.includes(state.status)) {
          throw new ReceiptNotAddableError(
            `Cannot attach a receipt while the invoice is ${state.status}; only DRAFT and REJECTED invoices may be edited`,
          );
        }
        const item = state.lineItems.find(
          (x) => x.id === action.input.lineItemId,
        );
        if (!item) {
          throw new Error("Line item matching input.lineItemId not found");
        }
        if (!item.receipts.includes(action.input.receipt)) {
          item.receipts.push(action.input.receipt);
        }
      },
    }),
    removeLineItemReceipt: scopes.global({
      input: RemoveLineItemReceiptInput,
      errors: {
        ReceiptNotRemovableError: {
          code: "RECEIPT_NOT_REMOVABLE",
          description:
            "Rejected because the invoice status does not permit content edits. Only DRAFT and REJECTED invoices may be edited.",
        },
      },
      reduce(state, _input, { action, errors: { ReceiptNotRemovableError } }) {
        if (!EDITABLE_STATUSES.includes(state.status)) {
          throw new ReceiptNotRemovableError(
            `Cannot remove a receipt while the invoice is ${state.status}; only DRAFT and REJECTED invoices may be edited`,
          );
        }
        const item = state.lineItems.find(
          (x) => x.id === action.input.lineItemId,
        );
        if (!item) {
          throw new Error("Line item matching input.lineItemId not found");
        }
        item.receipts = item.receipts.filter((r) => r !== action.input.receipt);
      },
    }),
  }),
});
