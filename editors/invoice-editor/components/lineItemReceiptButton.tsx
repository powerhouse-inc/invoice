import { type ChangeEvent, useRef } from "react";
import { Paperclip, Eye } from "lucide-react";
import { usePHToast } from "@powerhousedao/reactor-browser";
import { actions, useSelectedInvoiceDocument } from "document-models/invoice";
import { useFileUpload, type AttachmentRef } from "../hooks/useFileUpload.js";
import { useAttachmentViewer } from "../hooks/useAttachmentViewer.js";
import { useInvoiceDispatch } from "../hooks/useInvoiceDispatch.js";
import { RECEIPT_ACCEPT, validateReceiptUpload } from "../utils/pdfUpload.js";
import { canEditInvoice } from "../utils/invoicePermissions.js";
import { formatNumber } from "../utils/utils.js";
import { AttachmentViewerModal } from "./attachmentViewerModal.js";

/**
 * Per-line-item expense receipt control.
 *
 * - No receipt yet → a paperclip icon that uploads a PDF/JPEG/PNG/GIF/AVIF and
 *   stores it on the line item via `addLineItemReceipt`.
 * - Receipt attached → an eye icon that opens a read-only preview (image or PDF).
 *
 * Both attaching and removing additionally require an invoice status that still
 * permits attachment edits (`DRAFT` / `REJECTED` — see `canEditInvoice`).
 * In every other status this renders the eye icon alone, or nothing when the
 * line item has no receipt.
 *
 * `allowAttach` (default true) also distinguishes the two placements:
 * - Display row (`allowAttach` true): paperclip to attach, eye to view. No
 *   "Remove" in the viewer — it's read-only here.
 * - Edit row (`allowAttach={false}`): only room for one icon, so it shows the
 *   eye when a receipt exists and nothing otherwise. The viewer opened from here
 *   exposes a "Remove" button (`removeLineItemReceipt`). Re-attaching afterwards
 *   happens from the display row.
 *
 * Self-contained: reads its own receipts from the selected invoice by
 * `lineItemId`. Hash-first upload (dispatch the ref, stream bytes in the
 * background, roll back on failure). A rejected action shows an error toast.
 */
export function LineItemReceiptButton({
  lineItemId,
  allowAttach = true,
}: {
  lineItemId: string;
  allowAttach?: boolean;
}) {
  const [document, rawDispatch] = useSelectedInvoiceDocument();
  const dispatch = useInvoiceDispatch(rawDispatch);
  const lineItem = document.state.global.lineItems.find(
    (li) => li.id === lineItemId,
  );
  const receipts = lineItem?.receipts ?? [];
  const receipt = receipts[0] ?? null;

  // Attaching and removing are frozen once the invoice leaves DRAFT/REJECTED;
  // viewing an already-attached receipt stays available in every status.
  const canEdit = canEditInvoice(document.state.global.status);

  // Shown in the viewer header so the receipt can be checked against the doc.
  const receiptTitle = lineItem
    ? lineItem.description.trim() || "Receipt"
    : "Receipt";
  const receiptSubtitle = lineItem
    ? `Total (incl. tax): ${lineItem.currency} ${formatNumber(lineItem.totalPriceTaxIncl)}`
    : undefined;

  const toast = usePHToast();
  const { uploadFile, isUploading } = useFileUpload();
  const viewer = useAttachmentViewer({
    documentId: document.header.id,
    errorMessage: "Couldn't load the receipt.",
  });
  const fileInputRef = useRef<HTMLInputElement>(null);

  function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ""; // allow re-selecting the same file later
    if (!file) return;

    const validationError = validateReceiptUpload(file);
    if (validationError) {
      toast?.(validationError, { type: "error" });
      return;
    }

    let uploadedRef: AttachmentRef | null = null;
    void uploadFile(file, (ref) => {
      uploadedRef = ref;
      dispatch(actions.addLineItemReceipt({ lineItemId, receipt: ref }));
    }).catch((err: unknown) => {
      console.error("Receipt upload failed:", err);
      if (uploadedRef) {
        dispatch(
          actions.removeLineItemReceipt({ lineItemId, receipt: uploadedRef }),
        );
      }
      toast?.("Couldn't attach the receipt. Please try again.", {
        type: "error",
      });
    });
  }

  function handleRemove() {
    if (!receipt) return;
    dispatch(actions.removeLineItemReceipt({ lineItemId, receipt }));
    viewer.close();
  }

  const buttonClass =
    "text-foreground hover:text-primary transition-colors disabled:opacity-40";

  return (
    <>
      {receipt ? (
        <button
          type="button"
          // Not `disabled` while loading: that would drop the focus the
          // viewer returns to when it closes.
          onClick={() => {
            if (!viewer.isLoading) void viewer.view(receipt);
          }}
          aria-busy={viewer.isLoading}
          className={buttonClass}
          title="View receipt"
          aria-label="View receipt"
        >
          <Eye className="w-5 h-5" />
        </button>
      ) : allowAttach && canEdit ? (
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={isUploading}
          className={buttonClass}
          title="Attach receipt (PDF or image)"
          aria-label="Attach receipt"
        >
          <Paperclip className="w-5 h-5" />
        </button>
      ) : null}

      {allowAttach && canEdit && (
        <input
          ref={fileInputRef}
          type="file"
          accept={RECEIPT_ACCEPT}
          className="hidden"
          tabIndex={-1}
          aria-hidden
          onChange={handleFile}
        />
      )}

      <AttachmentViewerModal
        open={viewer.url !== null}
        url={viewer.url}
        mimeType={viewer.mimeType}
        fileName={receiptTitle}
        subtitle={receiptSubtitle}
        onRemove={receipt && !allowAttach && canEdit ? handleRemove : undefined}
        onClose={viewer.close}
      />
    </>
  );
}
