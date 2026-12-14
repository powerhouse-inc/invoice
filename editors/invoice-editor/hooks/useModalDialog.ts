import { useEffect, useLayoutEffect, useRef } from "react";

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function focusableIn(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => !el.hidden && el.getClientRects().length > 0,
  );
}

export interface ModalDialogOptions {
  /**
   * Id of the element to focus on close when the element that had focus on
   * open is gone (a remounted trigger, such as the status select).
   */
  readonly restoreFocusTo?: string;
}

/**
 * Keyboard and focus behaviour of a modal dialog, for the element the returned
 * ref is attached to:
 * - on open, focus moves to the first focusable element in it (or to the
 *   dialog itself, which needs `tabIndex={-1}`);
 * - Tab and Shift+Tab stay inside it;
 * - Escape calls `onClose`, unless something inside (an open select or date
 *   popover) already handled the key;
 * - on close, focus returns to where it was before.
 */
export function useModalDialog(
  open: boolean,
  onClose: () => void,
  { restoreFocusTo }: ModalDialogOptions = {},
) {
  const dialogRef = useRef<HTMLDivElement>(null);
  // The listener is bound once per opening; it always calls the latest onClose.
  const onCloseRef = useRef(onClose);
  useLayoutEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previous =
      document.activeElement instanceof HTMLElement &&
      document.activeElement !== document.body
        ? document.activeElement
        : null;
    (focusableIn(dialog)[0] ?? dialog).focus();

    function onKeyDown(e: KeyboardEvent) {
      if (e.defaultPrevented || !dialog) return;
      if (e.key === "Escape") {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const items = focusableIn(dialog);
      const first = items.at(0);
      const last = items.at(-1);
      const active = document.activeElement;
      if (!first || !last) {
        e.preventDefault();
        dialog.focus();
      } else if (!dialog.contains(active)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && (active === first || active === dialog)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      const target =
        previous?.isConnected === true
          ? previous
          : restoreFocusTo
            ? document.getElementById(restoreFocusTo)
            : null;
      target?.focus();
    };
  }, [open, restoreFocusTo]);

  return dialogRef;
}
