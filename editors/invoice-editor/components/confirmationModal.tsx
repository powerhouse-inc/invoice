import { type ReactNode, useId } from "react";
import { useModalDialog } from "../hooks/useModalDialog.js";

interface ConfirmationModalProps {
  open: boolean;
  header: ReactNode;
  onCancel: () => void;
  onContinue: () => void;
  cancelLabel?: string;
  continueLabel?: string;
  children?: ReactNode;
  continueDisabled?: boolean;
  /** Shown under the content while Continue is disabled, e.g. what is missing. */
  continueHint?: string;
  /** Id of the element to focus on close if the one focused on open is gone. */
  restoreFocusTo?: string;
}

/**
 * A modal dialog with a header, content and Cancel / Continue buttons.
 * Escape and Cancel call `onCancel`; focus moves into the dialog when it opens
 * and back to where it was when it closes.
 */
export default function ConfirmationModal({
  open,
  header,
  onCancel,
  onContinue,
  cancelLabel = "Cancel",
  continueLabel = "Continue",
  children,
  continueDisabled = false,
  continueHint,
  restoreFocusTo,
}: ConfirmationModalProps) {
  const titleId = useId();
  const hintId = useId();
  const dialogRef = useModalDialog(open, onCancel, { restoreFocusTo });

  if (!open) return null;
  const showHint = continueDisabled && !!continueHint;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30 backdrop-blur-sm p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="bg-card rounded-3xl shadow-xl border border-border w-full max-w-md max-h-full overflow-y-auto p-6 outline-none"
      >
        <h2
          id={titleId}
          className="border-b border-border pb-2 text-2xl font-bold text-foreground"
        >
          {header}
        </h2>
        <div className="my-6 rounded-md bg-muted p-4 text-center flex flex-col items-center justify-center min-h-[64px] text-foreground">
          {children}
        </div>
        {showHint && (
          <p id={hintId} className="-mt-2 mb-2 text-sm text-muted-foreground">
            {continueHint}
          </p>
        )}
        <div className="mt-8 flex flex-wrap justify-between gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 min-h-[48px] min-w-[120px] text-base font-semibold py-3 px-6 rounded-xl active:opacity-75 hover:scale-105 transform transition-all border border-input bg-background text-foreground hover:bg-accent"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onContinue}
            disabled={continueDisabled}
            aria-describedby={showHint ? hintId : undefined}
            className={`flex-1 min-h-[48px] min-w-[120px] text-base font-semibold py-3 px-6 rounded-xl active:opacity-75 hover:scale-105 transform transition-all bg-primary text-primary-foreground hover:bg-primary/90 ${continueDisabled ? "opacity-50 cursor-not-allowed" : ""}`}
          >
            {continueLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
