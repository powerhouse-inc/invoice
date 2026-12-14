import { Check, Copy, X } from "lucide-react";
import {
  type PointerEvent,
  type ReactNode,
  type SyntheticEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { INVOICE_LOCKED_MESSAGE } from "../utils/invoicePermissions.js";

interface ReadOnlyRegionProps {
  /** When false, the controls inside become read-only. */
  readonly editable: boolean;
  /** Overrides the hover explanation. */
  readonly message?: string;
  readonly className?: string;
  readonly children: ReactNode;
}

function block(event: SyntheticEvent): void {
  event.preventDefault();
  event.stopPropagation();
}

/**
 * Blocks the **form controls** in the subtree, one control at a time, rather
 * than deadening the container.
 *
 * The targeting matters. An earlier version put `inert` (or an overlay) on the
 * wrapper, which blocked the entire card — labels, headings and static text went
 * dead and dimmed along with the fields, so a locked section read as broken
 * rather than read-only. These selectors reach only the controls themselves, so
 * everything around them stays live: headings are readable, label text is
 * selectable, and any sibling control left outside the region keeps working.
 *
 * `pointer-events-none` on a control means a click lands on the container
 * instead, so the field never focuses — no caret, no focus ring, no flash
 * suggesting it can be typed into. The muted background marks it as read-only,
 * and because the click reaches the container, the container's `title` explains
 * why on hover.
 *
 * `role` selectors are included because the design-system `Select` and
 * `DatePicker` are composed from divs rather than native `<select>`/`<input>`.
 *
 * Keyboard paths are covered separately, since `pointer-events-none` does not
 * stop tab-focus: `beforeinput` catches every way text could enter a field
 * (typing, IME, autofill) and cancelling it also cancels deletion, while
 * Enter/Space is cancelled on non-text controls.
 *
 * Workflow controls (status, payments, accounting tags, export) must stay usable
 * in every status, so they belong *outside* any region wrapped here.
 *
 * Because a blocked field can't be clicked, its text can't be selected either.
 * Pointing at a field (or tapping it) shows a small copy button at its right
 * edge instead. The button sits beside the blocked subtree, not inside it, so
 * the blocking above never reaches it.
 */
const BLOCKED_CONTROL_STYLES = [
  // Native controls
  "[&_input]:pointer-events-none",
  "[&_input]:bg-muted",
  "[&_input]:caret-transparent",
  "[&_textarea]:pointer-events-none",
  "[&_textarea]:bg-muted",
  "[&_textarea]:caret-transparent",
  "[&_select]:pointer-events-none",
  "[&_button]:pointer-events-none",
  // Design-system composites (div-based select / date picker)
  "[&_[role=combobox]]:pointer-events-none",
  "[&_[role=button]]:pointer-events-none",
  "[&_[role=listbox]]:pointer-events-none",
].join(" ");

/** The fields whose value can be copied: text controls and the div-based select. */
const COPYABLE_FIELDS = "input, textarea, [role=combobox]";

const NON_TEXT_INPUT_TYPES = new Set([
  "button",
  "checkbox",
  "file",
  "hidden",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
]);

/** The value a field shows, or `""` when there is nothing to copy. */
function fieldValue(field: Element): string {
  if (field instanceof HTMLInputElement) {
    return NON_TEXT_INPUT_TYPES.has(field.type) ? "" : field.value;
  }
  if (field instanceof HTMLTextAreaElement) return field.value;
  // An empty select shows its placeholder; a chosen option is marked.
  return (
    field.querySelector(".select__list-item--selected")?.textContent.trim() ??
    ""
  );
}

const COPY_BUTTON_SIZE = 24;
/**
 * The icon swaps after a copy. Were the icon the element under the pointer,
 * React would lose track of it and miss the pointer leaving the region.
 */
const ICON = "pointer-events-none size-3.5";
const COPY_BUTTON_INSET = 6;

interface CopyTarget {
  readonly field: Element;
  readonly top: number;
  readonly left: number;
}

/** The copyable field under the pointer, positioned against `region`. */
function copyTargetAt(
  region: HTMLElement,
  x: number,
  y: number,
): CopyTarget | null {
  const regionBox = region.getBoundingClientRect();
  for (const field of region.querySelectorAll(COPYABLE_FIELDS)) {
    const box = field.getBoundingClientRect();
    if (x < box.left || x > box.right || y < box.top || y > box.bottom) {
      continue;
    }
    if (fieldValue(field).trim() === "") return null;
    // Centred on a one-line field; in the top corner of a taller one.
    const offset =
      box.height > 2 * COPY_BUTTON_SIZE
        ? COPY_BUTTON_INSET
        : (box.height - COPY_BUTTON_SIZE) / 2;
    // At the end of the field, unless its text is there (the dates are).
    const { textAlign, direction } = getComputedStyle(field);
    const textAtRight =
      textAlign === "right" || (textAlign === "end" && direction !== "rtl");
    return {
      field,
      top: box.top - regionBox.top + offset,
      left: textAtRight
        ? box.left - regionBox.left + COPY_BUTTON_INSET
        : box.right - regionBox.left - COPY_BUTTON_SIZE - COPY_BUTTON_INSET,
    };
  }
  return null;
}

type CopyStatus = "idle" | "copied" | "failed";

export function ReadOnlyRegion({
  editable,
  message = INVOICE_LOCKED_MESSAGE,
  className,
  children,
}: ReadOnlyRegionProps) {
  const [target, setTarget] = useState<CopyTarget | null>(null);
  const [status, setStatus] = useState<CopyStatus>("idle");
  // Pointer moves outpace the screen, so hit-testing waits for the next frame.
  const pendingFrame = useRef<number | null>(null);
  const shown = useRef<CopyTarget | null>(null);

  useEffect(
    () => () => {
      if (pendingFrame.current !== null) {
        cancelAnimationFrame(pendingFrame.current);
      }
    },
    [],
  );

  // "Copied" / "Copy failed" shows briefly, then the button reads "Copy" again.
  useEffect(() => {
    if (status === "idle") return;
    const timer = setTimeout(() => setStatus("idle"), 1500);
    return () => clearTimeout(timer);
  }, [status]);

  if (editable) {
    return className ? <div className={className}>{children}</div> : children;
  }

  function show(next: CopyTarget | null) {
    const previous = shown.current;
    const moved =
      next?.field !== previous?.field ||
      next?.top !== previous?.top ||
      next?.left !== previous?.left;
    if (!moved) return;
    if (next?.field !== previous?.field) setStatus("idle");
    shown.current = next;
    setTarget(next);
  }

  function cancelPendingFrame() {
    if (pendingFrame.current === null) return;
    cancelAnimationFrame(pendingFrame.current);
    pendingFrame.current = null;
  }

  function showCopyButtonSoon(event: PointerEvent<HTMLDivElement>) {
    const region = event.currentTarget;
    const { clientX, clientY } = event;
    cancelPendingFrame();
    pendingFrame.current = requestAnimationFrame(() => {
      pendingFrame.current = null;
      show(copyTargetAt(region, clientX, clientY));
    });
  }

  // Reads the field when clicked, so a value that changed meanwhile is current.
  async function copy(field: Element) {
    try {
      await navigator.clipboard.writeText(fieldValue(field));
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  }

  return (
    <div
      className={`relative ${className ?? ""}`}
      onPointerMove={(e) => {
        if (e.pointerType === "mouse") showCopyButtonSoon(e);
      }}
      // Touch has no hover: a tap on a field shows its button.
      onPointerDown={(e) => {
        if (e.pointerType !== "mouse") {
          cancelPendingFrame();
          show(copyTargetAt(e.currentTarget, e.clientX, e.clientY));
        }
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== "mouse") return;
        // A frame still pending would bring the button back after leaving.
        cancelPendingFrame();
        show(null);
      }}
    >
      <ReadOnlyControls message={message}>{children}</ReadOnlyControls>
      {target && (
        <button
          type="button"
          aria-label={
            status === "copied"
              ? "Copied"
              : status === "failed"
                ? "Copy failed"
                : "Copy value"
          }
          title={
            status === "copied"
              ? "Copied"
              : status === "failed"
                ? "Copy failed"
                : "Copy"
          }
          onClick={() => void copy(target.field)}
          className="absolute z-10 flex cursor-pointer items-center justify-center rounded-md border border-border bg-background text-muted-foreground shadow-sm hover:bg-accent hover:text-foreground"
          style={{
            top: target.top,
            left: target.left,
            width: COPY_BUTTON_SIZE,
            height: COPY_BUTTON_SIZE,
          }}
        >
          {status === "copied" ? (
            <Check className={`${ICON} text-green-600`} aria-hidden />
          ) : status === "failed" ? (
            <X className={`${ICON} text-red-600`} aria-hidden />
          ) : (
            <Copy className={ICON} aria-hidden />
          )}
        </button>
      )}
    </div>
  );
}

/** The blocked subtree: see {@link ReadOnlyRegion}. */
function ReadOnlyControls({
  message,
  children,
}: {
  readonly message: string;
  readonly children: ReactNode;
}) {
  return (
    <div
      className={`cursor-not-allowed ${BLOCKED_CONTROL_STYLES}`}
      title={message}
      onBeforeInputCapture={block}
      onPasteCapture={block}
      onCutCapture={block}
      onDropCapture={block}
      onKeyDownCapture={(e) => {
        const el = e.target;
        const isTextEntry =
          el instanceof HTMLElement &&
          (el.tagName === "INPUT" || el.tagName === "TEXTAREA");
        if (!isTextEntry && (e.key === "Enter" || e.key === " ")) block(e);
      }}
    >
      {children}
    </div>
  );
}
