import { useState, useCallback, useRef } from "react";
import { pdf } from "@react-pdf/renderer";
import { InvoicePDF } from "../InvoicePDF.js";
import { applyExtractedInvoice } from "../ingestPDF.js";
import type { PDFReviewData } from "../components/PDFReviewModal.js";
import { actions, type InvoiceState } from "document-models/invoice";
import { type AttachmentRef, useFileUpload } from "./useFileUpload.js";
import type { PHToastFn } from "@powerhousedao/reactor-browser";
import {
  type InvoiceDispatch,
  rejectionMessage,
  trackDispatches,
} from "./useInvoiceDispatch.js";

/** Saves `blob` as a file named `fileName` through a temporary link. */
function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = window.document.createElement("a");
  link.href = url;
  link.download = fileName;
  window.document.body.appendChild(link);
  link.click();
  link.remove();
  // The download has started by the next task; give it a moment regardless.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * State and handlers for the PDF import (extraction review) and the PDF export.
 *
 * - The extraction's loading state lives here, not in the upload dropdown, so
 *   it survives the dropdown closing while the PDF is processed.
 * - The review's Accept reports success only once every dispatched action has
 *   applied; Reject restores the base invoice that was attached before.
 * - PDFs are generated with `pdf(<InvoicePDF />).toBlob()`.
 */
export function usePdfReview(
  fiatMode: boolean,
  state: InvoiceState | undefined,
  toast: PHToastFn | undefined,
  dispatch: InvoiceDispatch,
) {
  const [pdfReviewData, setPdfReviewData] = useState<PDFReviewData | null>(
    null,
  );
  const [pdfBase64, setPdfBase64] = useState<string | null>(null);
  const [pdfFileName, setPdfFileName] = useState<string>("");
  const [isApplyingPdf, setIsApplyingPdf] = useState(false);
  const [isPdfLoading, setIsPdfLoading] = useState(false);
  // The base invoice attached before this review's PDF replaced it.
  const [previousBaseInvoice, setPreviousBaseInvoice] =
    useState<AttachmentRef | null>(null);
  // Bumped per review, so a late upload callback of an older one does nothing.
  const reviewRef = useRef(0);
  const { uploadFile } = useFileUpload();
  const currentBaseInvoice = state?.baseInvoice ?? null;

  const closeReview = useCallback(() => {
    setPdfReviewData(null);
    setPdfBase64(null);
    setPdfFileName("");
  }, []);

  /** For the PDF uploader: extraction started (`true`) or ended (`false`). */
  const handlePdfProcessingChange = useCallback((processing: boolean) => {
    setIsPdfLoading(processing);
  }, []);

  /** For the PDF uploader: the PDF could not be read or extracted. */
  const handlePdfError = useCallback(
    (message: string) => {
      setIsPdfLoading(false);
      toast?.(message, { type: "error" });
    },
    [toast],
  );

  const handlePdfUploadComplete = useCallback(
    (data: PDFReviewData, base64: string, fileName: string, file: File) => {
      const review = ++reviewRef.current;
      const previous = currentBaseInvoice;
      setIsPdfLoading(false);
      setPreviousBaseInvoice(previous);
      // Open the review modal immediately.
      setPdfBase64(base64);
      setPdfFileName(fileName);
      setPdfReviewData(data);
      // Hash-first attachment upload (per the attachment-service docs): record
      // the ref on the document right away, then stream the bytes in the
      // background. On failure, put back the base invoice attached before.
      void uploadFile(file, (ref) => {
        if (review !== reviewRef.current) return;
        dispatch(actions.setBaseInvoice({ baseInvoice: ref }));
      }).catch((err: unknown) => {
        console.error("Attachment upload failed:", err);
        if (review !== reviewRef.current) return;
        dispatch(actions.setBaseInvoice({ baseInvoice: previous }));
        toast?.(
          "Couldn't attach the invoice PDF — the extracted data is still shown.",
          { type: "warning" },
        );
      });
    },
    [currentBaseInvoice, dispatch, toast, uploadFile],
  );

  const handlePdfAccept = useCallback(
    (edited: Record<string, unknown>) => {
      setIsApplyingPdf(true);
      void (async () => {
        try {
          const rejected = await trackDispatches(dispatch, (send) =>
            applyExtractedInvoice(send, edited),
          );
          closeReview();
          if (rejected.length === 0) {
            toast?.("Invoice applied successfully", { type: "success" });
          } else {
            toast?.(
              `Part of the invoice was not applied: ${rejectionMessage(rejected)}`,
              { type: "error" },
            );
          }
        } catch (err) {
          console.error("Failed to apply extracted invoice:", err);
          toast?.(
            err instanceof Error
              ? err.message
              : "Failed to apply extracted invoice",
            { type: "error" },
          );
        } finally {
          setIsApplyingPdf(false);
        }
      })();
    },
    [dispatch, toast, closeReview],
  );

  const handlePdfReject = useCallback(() => {
    reviewRef.current++;
    closeReview();
    // Rejecting the extraction discards the just-attached PDF and puts back
    // the base invoice attached before it (none, for a first upload). The
    // new ref may not have reached the state yet, so this always dispatches.
    dispatch(actions.setBaseInvoice({ baseInvoice: previousBaseInvoice }));
  }, [closeReview, previousBaseInvoice, dispatch]);

  const generatePDFBlob = useCallback(async (): Promise<Blob> => {
    if (!state) throw new Error("The invoice has not loaded yet");
    return pdf(<InvoicePDF invoice={state} fiatMode={fiatMode} />).toBlob();
  }, [state, fiatMode]);

  const invoiceNo = state?.invoiceNo;
  const handleExportPDF = useCallback(async () => {
    try {
      const blob = await generatePDFBlob();
      downloadBlob(blob, `invoice-${invoiceNo || "export"}.pdf`);
    } catch (error) {
      console.error("Error exporting PDF:", error);
      toast?.("Failed to export PDF", { type: "error" });
    }
  }, [generatePDFBlob, invoiceNo, toast]);

  return {
    pdfReviewData,
    pdfBase64,
    pdfFileName,
    isApplyingPdf,
    isPdfLoading,
    handlePdfProcessingChange,
    handlePdfError,
    handlePdfUploadComplete,
    handlePdfAccept,
    handlePdfReject,
    handleExportPDF,
    generatePDFBlob,
  };
}
