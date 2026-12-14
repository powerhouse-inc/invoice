import type { ReactNode } from "react";
import { RefreshCw, Trash2 } from "lucide-react";
import {
  type AttachmentFieldOptions,
  useAttachmentField,
} from "../hooks/useAttachmentField.js";

interface AttachmentActionsProps extends AttachmentFieldOptions {
  /** Text of the View button. */
  readonly viewLabel: string;
  /** Text of the button that attaches a first file; none when omitted. */
  readonly addLabel?: string;
  readonly icon?: ReactNode;
  /** Classes of the View / Add buttons and of the icon-only buttons. */
  readonly buttonClassName: string;
  readonly iconButtonClassName: string;
}

/**
 * Buttons for a single PDF attachment on the invoice: View in every status,
 * and while the invoice is editable Replace and Remove icon buttons. With
 * `addLabel`, an editable invoice without the file shows an Add button.
 * See {@link useAttachmentField} for the behaviour.
 */
export function AttachmentActions({
  viewLabel,
  addLabel,
  icon,
  buttonClassName,
  iconButtonClassName,
  ...options
}: AttachmentActionsProps) {
  const field = useAttachmentField(options);
  const { name, canEdit } = options;

  return (
    <>
      {field.attachment ? (
        <>
          {/* Not `disabled` while loading: that would drop the focus the
              viewer returns to when it closes. */}
          <button
            type="button"
            onClick={field.view}
            aria-busy={field.isLoading}
            className={buttonClassName}
          >
            {icon}
            <span>{field.isLoading ? "Loading…" : viewLabel}</span>
          </button>
          {canEdit && (
            <>
              <button
                type="button"
                onClick={field.pickFile}
                disabled={field.isUploading}
                className={iconButtonClassName}
                aria-label={`Replace ${name}`}
                title={field.isUploading ? "Uploading…" : `Replace ${name}`}
              >
                <RefreshCw
                  className={`w-4 h-4 ${field.isUploading ? "animate-spin" : ""}`}
                  aria-hidden
                />
              </button>
              <button
                type="button"
                onClick={field.requestRemove}
                disabled={field.isUploading}
                className={iconButtonClassName}
                aria-label={`Remove ${name}`}
                title={`Remove ${name}`}
              >
                <Trash2 className="w-4 h-4 text-destructive" aria-hidden />
              </button>
            </>
          )}
        </>
      ) : addLabel && canEdit ? (
        <button
          type="button"
          onClick={field.pickFile}
          disabled={field.isUploading}
          className={buttonClassName}
        >
          {icon}
          <span>{field.isUploading ? "Uploading…" : addLabel}</span>
        </button>
      ) : null}
      {field.elements}
    </>
  );
}
