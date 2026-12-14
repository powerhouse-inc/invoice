import { useCallback } from "react";
import { actions } from "document-models/invoice";
import type { InvoiceState, Status } from "document-models/invoice";
import { loadUBLFile } from "../ingestUBL.js";
import { downloadUBL } from "../exportUBL.js";
import type { PHToastFn } from "@powerhousedao/reactor-browser";
import {
  type InvoiceDispatch,
  rejectionMessage,
  trackDispatches,
} from "./useInvoiceDispatch.js";
import { type ActiveModal, finalRejectionOf } from "./useStatusWorkflow.js";

export interface UseInvoiceActionsProps {
  state: InvoiceState | undefined;
  dispatch: InvoiceDispatch;
  toast: PHToastFn | undefined;
  generatePDFBlob: () => Promise<Blob>;
  validateForStatus: (
    status: Status,
    state: InvoiceState,
    toast?: PHToastFn,
  ) => boolean | undefined;
  openModal: (modal: ActiveModal) => void;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function useInvoiceActions({
  state,
  dispatch,
  toast,
  generatePDFBlob,
  validateForStatus,
  openModal,
}: UseInvoiceActionsProps) {
  /** Imports a UBL file; the success toast waits until every action applied. */
  const handleFileUpload = useCallback(
    async (file: File) => {
      try {
        const rejected = await trackDispatches(dispatch, (send) =>
          loadUBLFile({ file, dispatch: send }),
        );
        if (rejected.length === 0) {
          toast?.("UBL file uploaded successfully", { type: "success" });
        } else {
          toast?.(
            `Part of the UBL file was not applied: ${rejectionMessage(rejected)}`,
            { type: "error" },
          );
        }
      } catch (error) {
        console.error("Failed to load UBL file:", error);
        toast?.(`Failed to load UBL file: ${errorText(error)}`, {
          type: "error",
        });
      }
    },
    [dispatch, toast],
  );

  /** Exports the invoice as UBL. Failures end in a toast, never a rejection. */
  const handleExportUBL = useCallback(async () => {
    if (!state) return;
    try {
      const pdfBlob = await generatePDFBlob();
      await downloadUBL({
        invoice: state,
        filename: `invoice_${state.invoiceNo || "export"}.xml`,
        pdfBlob,
      });
    } catch (error) {
      console.error("Error exporting to UBL:", error);
      toast?.("Failed to export UBL", { type: "error" });
    }
  }, [state, generatePDFBlob, toast]);

  /**
   * Starts the move to `newStatus`: a modal for every change that needs input
   * or a confirmation, a direct dispatch for reset and re-approval.
   */
  const handleStatusChange = useCallback(
    (newStatus: Status) => {
      // Without state there is nothing to change (the editor shows no status
      // control then anyway).
      if (!state) return;
      if (validateForStatus(newStatus, state, toast)) return;

      switch (newStatus) {
        case "ISSUED":
          openModal(
            state.status === "REJECTED" && finalRejectionOf(state)
              ? "finalRejection"
              : "issueInvoice",
          );
          return;
        case "CANCELLED":
          dispatch(actions.cancel());
          return;
        case "ACCEPTED":
          if (state.status === "PAYMENTCLOSED") {
            dispatch(actions.reapprovePayment());
          } else {
            dispatch(actions.accept({ payAfter: new Date().toISOString() }));
          }
          return;
        case "REJECTED":
          openModal("rejectInvoice");
          return;
        case "DRAFT":
          dispatch(actions.reset());
          return;
        case "PAYMENTSCHEDULED":
          openModal("schedulePayment");
          return;
        case "PAYMENTCLOSED":
          openModal("closePayment");
          return;
        case "PAYMENTSENT":
          openModal("registerPayment");
          return;
        case "PAYMENTISSUE":
          openModal("reportPaymentIssue");
          return;
        case "PAYMENTRECEIVED":
          openModal("confirmPayment");
          return;
      }
    },
    [state, dispatch, toast, validateForStatus, openModal],
  );

  const handleCurrencyChange = useCallback(
    (currency: string) => {
      if (currency && currency !== state?.currency) {
        dispatch(actions.editInvoice({ currency }));
      }
    },
    [dispatch, state?.currency],
  );

  return {
    handleFileUpload,
    handleExportUBL,
    handleStatusChange,
    handleCurrencyChange,
  };
}
