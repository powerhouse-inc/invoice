import { FileClock } from "lucide-react";
import { actions, useSelectedInvoiceDocument } from "document-models/invoice";
import { useInvoiceDispatch } from "../hooks/useInvoiceDispatch.js";
import { canEditInvoice } from "../utils/invoicePermissions.js";
import { AttachmentActions } from "./attachmentActions.js";

/**
 * Upload, view, replace and remove the time tracking report PDF stored on the
 * invoice's `timeTrackingReport` attachment field. No AI parsing: the file is
 * only attached and made viewable.
 *
 * Shows "Add Time Tracking Report" until one is attached, then "View Time
 * Tracking Report" (every status) with Replace and Remove while the invoice is
 * editable (DRAFT / REJECTED).
 */
export function TimeTrackingReportButton() {
  const [document, rawDispatch] = useSelectedInvoiceDocument();
  const dispatch = useInvoiceDispatch(rawDispatch);
  const { timeTrackingReport, status } = document.state.global;

  return (
    <div className="flex items-center gap-1">
      <AttachmentActions
        documentId={document.header.id}
        attachment={timeTrackingReport}
        canEdit={canEditInvoice(status)}
        onChange={(ref) =>
          dispatch(actions.setTimeTrackingReport({ timeTrackingReport: ref }))
        }
        name="time tracking report"
        viewLabel="View Time Tracking Report"
        addLabel="Add Time Tracking Report"
        viewerTitle="Time tracking report"
        viewerSubtitle="Attached to this invoice."
        icon={<FileClock className="w-4 h-4" aria-hidden />}
        buttonClassName="flex items-center gap-2 px-4 py-2 border border-input rounded-md hover:bg-accent transition-colors text-sm font-medium text-foreground disabled:opacity-60"
        iconButtonClassName="flex items-center justify-center w-9 h-9 border border-input rounded-md hover:bg-accent transition-colors text-foreground disabled:opacity-60"
      />
    </div>
  );
}
