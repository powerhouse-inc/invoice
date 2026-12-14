import { type ChangeEvent, type ReactNode, useRef, useState } from "react";
import { usePHToast } from "@powerhousedao/reactor-browser";
import { type AttachmentRef, useFileUpload } from "./useFileUpload.js";
import { useAttachmentViewer } from "./useAttachmentViewer.js";
import { validatePdfUpload } from "../utils/pdfUpload.js";
import { AttachmentViewerModal } from "../components/attachmentViewerModal.js";
import ConfirmationModal from "../components/confirmationModal.js";

export interface AttachmentFieldOptions {
  /** The invoice's id, which authorizes reading the attachment. */
  readonly documentId: string;
  /** The stored attachment, or null when none is attached. */
  readonly attachment: AttachmentRef | null | undefined;
  /** Whether the invoice may be changed (DRAFT / REJECTED). */
  readonly canEdit: boolean;
  /** Stores a new ref on the invoice, or `null` to detach the file. */
  readonly onChange: (ref: AttachmentRef | null) => void;
  /** What the file is, in lower case ("time tracking report"), for messages. */
  readonly name: string;
  /** Title and subtitle of the viewer. */
  readonly viewerTitle: string;
  readonly viewerSubtitle: string;
}

export interface AttachmentField {
  /** The stored attachment, or null. */
  readonly attachment: AttachmentRef | null;
  /** True while the viewer fetches the file. */
  readonly isLoading: boolean;
  /** True while a picked file uploads. */
  readonly isUploading: boolean;
  /** Opens the viewer on the stored file. */
  readonly view: () => void;
  /** Opens the file picker; the picked PDF replaces the stored one. */
  readonly pickFile: () => void;
  /** Asks for confirmation, then detaches the stored file. */
  readonly requestRemove: () => void;
  /** The hidden file input, the viewer and the removal dialog: render once. */
  readonly elements: ReactNode;
}

/**
 * The behaviour of a single PDF attachment on the invoice (base invoice, time
 * tracking report): view it, pick a PDF to attach or replace it, and remove
 * it after a confirmation. The caller lays out the controls and renders
 * `elements` once.
 *
 * Uploads are hash-first: the ref is stored at once, the bytes follow, and a
 * failed upload puts back the file that was attached before.
 */
export function useAttachmentField({
  documentId,
  attachment,
  canEdit,
  onChange,
  name,
  viewerTitle,
  viewerSubtitle,
}: AttachmentFieldOptions): AttachmentField {
  const toast = usePHToast();
  const { uploadFile, isUploading } = useFileUpload();
  const viewer = useAttachmentViewer({
    documentId,
    errorMessage: `Couldn't load the ${name}.`,
  });
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const current = attachment ?? null;

  function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ""; // allow re-selecting the same file later
    if (!file) return;

    const validationError = validatePdfUpload(file);
    if (validationError) {
      toast?.(validationError, { type: "error" });
      return;
    }

    const previous = current;
    void uploadFile(file, (ref) => onChange(ref)).catch((err: unknown) => {
      console.error(`Upload of the ${name} failed:`, err);
      onChange(previous);
      toast?.(`Couldn't attach the ${name}. Please try again.`, {
        type: "error",
      });
    });
  }

  const elements = (
    <>
      {canEdit && (
        <input
          ref={fileInputRef}
          type="file"
          accept="application/pdf,.pdf"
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
        fileName={viewerTitle}
        subtitle={viewerSubtitle}
        onClose={viewer.close}
      />

      <ConfirmationModal
        open={confirmRemove}
        header={`Remove the ${name}?`}
        cancelLabel="Keep"
        continueLabel="Remove"
        onCancel={() => setConfirmRemove(false)}
        onContinue={() => {
          setConfirmRemove(false);
          onChange(null);
        }}
      >
        <p>
          The {name} is detached from this invoice. You can upload another one
          afterwards.
        </p>
      </ConfirmationModal>
    </>
  );

  return {
    attachment: current,
    isLoading: viewer.isLoading,
    isUploading,
    view: () => {
      if (current && !viewer.isLoading) void viewer.view(current);
    },
    pickFile: () => fileInputRef.current?.click(),
    requestRemove: () => setConfirmRemove(true),
    elements,
  };
}
