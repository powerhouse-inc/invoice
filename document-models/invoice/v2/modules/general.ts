/**
 * The Invoice general operations of version 2: their errors and reducers.
 * Migrated from the reducers of the legacy document model by ph migrate.
 */
import {
  AddPaymentInput,
  EditInvoiceInput,
  EditPaymentDataInput,
  EditStatusInput,
  invoiceModel,
  SetExportedDataInput,
} from "../definition.js";
import { InvoiceNotEditableError } from "../errors.js";

/**
 * Converts a date string to ISO datetime format if it's not already in that format
 * Handles both date-only (YYYY-MM-DD) and datetime (YYYY-MM-DDTHH:mm:ss.sssZ) strings
 */
function ensureDatetimeFormat(
  dateStr: string | null | undefined,
): string | null {
  if (!dateStr || dateStr.trim() === "") return null;
  // If it's already a datetime string, return as is
  if (dateStr.includes("T")) return dateStr;
  // Convert date-only to datetime at midnight UTC
  return `${dateStr}T00:00:00.000Z`;
}

/**
 * Statuses in which invoice *content* may still be edited. Workflow operations
 * (status transitions, payments, accounting tags) are deliberately not gated —
 * they are how an issued invoice progresses.
 */
const EDITABLE_STATUSES: string[] = ["DRAFT", "REJECTED"];

export const invoiceGeneral = invoiceModel.module("general", {
  operations: (scopes) => ({
    editInvoice: scopes.global({
      input: EditInvoiceInput,
      errors: [InvoiceNotEditableError],
      reduce(state, _input, { action, errors: { InvoiceNotEditableError } }) {
        if (!EDITABLE_STATUSES.includes(state.status)) {
          throw new InvoiceNotEditableError(
            `Cannot edit invoice details while the invoice is ${state.status}; only DRAFT and REJECTED invoices may be edited`,
          );
        }
        const newState = { ...state };

        newState.currency = action.input.currency ?? state.currency;
        // Convert date strings to datetime format to match Zod schema requirements
        newState.dateDue =
          action.input.dateDue !== undefined
            ? ensureDatetimeFormat(action.input.dateDue)
            : state.dateDue;
        newState.dateIssued =
          action.input.dateIssued !== undefined
            ? ensureDatetimeFormat(action.input.dateIssued)
            : state.dateIssued;
        newState.dateDelivered =
          action.input.dateDelivered !== undefined
            ? ensureDatetimeFormat(action.input.dateDelivered)
            : state.dateDelivered;
        newState.invoiceNo = action.input.invoiceNo ?? state.invoiceNo;
        newState.notes = action.input.notes ?? state.notes;
        // An invoice has one currency: its line items follow it, including
        // the ones added while the invoice had none yet.
        if (action.input.currency != null) {
          newState.lineItems = state.lineItems.map((item) => ({
            ...item,
            currency: newState.currency,
          }));
        }

        Object.assign(state, newState);
      },
    }),
    addPayment: scopes.global({
      input: AddPaymentInput,
      reduce(state, _input, { action }) {
        const payment = {
          id: action.input.id,
          processorRef: action.input.processorRef ?? "",
          paymentDate: ensureDatetimeFormat(action.input.paymentDate) ?? null,
          txnRef: action.input.txnRef ?? "",
          // `confirmed` is `Boolean!` in AddPaymentInput — always supplied.
          confirmed: action.input.confirmed,
          issue: action.input.issue ?? "",
          amount: 0,
        };
        state.payments.push(payment);
      },
    }),
    editPaymentData: scopes.global({
      input: EditPaymentDataInput,
      reduce(state, _input, { action }) {
        const payment = state.payments.find(
          (payment) => payment.id === action.input.id,
        );
        if (payment) {
          payment.processorRef =
            action.input.processorRef ?? payment.processorRef;
          payment.paymentDate = action.input.paymentDate ?? payment.paymentDate;
          payment.txnRef = action.input.txnRef ?? payment.txnRef;
          payment.confirmed = action.input.confirmed ?? payment.confirmed;
          payment.issue = action.input.issue ?? payment.issue;
        }
      },
    }),
    editStatus: scopes.global({
      input: EditStatusInput,
      reduce(state, _input, { action }) {
        if (
          state.status === "DRAFT" &&
          action.input.status !== "DRAFT" &&
          action.input.status !== "CANCELLED"
        ) {
          const wallet = state.issuer.paymentRouting?.wallet;
          if (!wallet?.address || (!wallet.chainName && !wallet.chainId)) {
            throw new Error(
              "Issuer wallet address and chain must be set before moving out of DRAFT",
            );
          }
        }
        state.status = action.input.status;
      },
    }),
    setExportedData: scopes.global({
      input: SetExportedDataInput,
      reduce(state, _input, { action }) {
        const exportedData = {
          timestamp: action.input.timestamp,
          exportedLineItems: action.input.exportedLineItems,
        };
        state.exported = exportedData;
      },
    }),
  }),
});
