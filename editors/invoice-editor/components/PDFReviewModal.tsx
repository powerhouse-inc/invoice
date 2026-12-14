import React, { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, CheckCircle2, X, Pencil, Loader2 } from "lucide-react";
import { generateId } from "document-model";
import {
  prepareExtractedInvoice,
  withDerivedLinePrices,
} from "../ingestPDF.js";
import { deriveLinePrices } from "../invoiceFormat.js";

export type ConfidenceLevel = "high" | "medium" | "low";

export interface FieldConfidence {
  level: ConfidenceLevel;
  evidence?: string | null;
}

export interface PDFReviewData {
  invoiceData: Record<string, any>;
  warnings: string[];
  invalidFields: string[];
  confidence: Record<string, FieldConfidence>;
  groundingAvailable: boolean;
  retried: boolean;
  truncated: boolean;
}

interface PDFReviewModalProps {
  open: boolean;
  base64Pdf: string | null;
  fileName: string;
  reviewData: PDFReviewData | null;
  onAccept: (edited: Record<string, any>) => void;
  onReject: () => void;
  isApplying?: boolean;
  /**
   * View-only mode: render just the PDF pane (full width, no extracted-fields
   * panel, no warnings banner, no accept/reject footer) with a single close
   * action. Used by the "View Uploaded Invoice" button to preview the stored
   * base invoice. In this mode `reviewData` may be `null`.
   */
  viewOnly?: boolean;
  /**
   * Direct URL for the PDF iframe (e.g. an object URL from
   * `useAttachmentViewer`). Takes precedence over `base64Pdf` when provided.
   */
  pdfUrl?: string | null;
}

/**
 * Side-by-side PDF preview + extracted-data review.
 *
 * The user can edit any field before accepting. Dispatches are deferred to
 * the parent's `onAccept` callback so nothing lands in document state until
 * the user confirms.
 *
 * In `viewOnly` mode it degrades to a plain full-width PDF preview (used for
 * "View Uploaded Invoice").
 */
export default function PDFReviewModal({
  open,
  base64Pdf,
  fileName,
  reviewData,
  onAccept,
  onReject,
  isApplying = false,
  viewOnly = false,
  pdfUrl = null,
}: PDFReviewModalProps) {
  // Snapshot the extracted data into editable state when the modal opens
  // for a new result, keyed on the identity of `reviewData`.
  const [edited, setEdited] = useState<Record<string, unknown>>(() =>
    snapshotInvoiceData(reviewData),
  );
  // Why the last Accept was refused (the values that cannot be applied).
  const [acceptErrors, setAcceptErrors] = useState<string[]>([]);

  // Reset when the underlying review payload changes (new upload). Adjusted
  // during render so the fields never show the previous payload's values.
  const [snapshotSource, setSnapshotSource] = useState(reviewData);
  if (reviewData !== snapshotSource) {
    setSnapshotSource(reviewData);
    setEdited(snapshotInvoiceData(reviewData));
    setAcceptErrors([]);
  }

  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const visible = open && (viewOnly || reviewData !== null);
  const canClose = viewOnly || !isApplying;

  // Escape closes the dialog (as the close button does).
  useEffect(() => {
    if (!visible || !canClose) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onReject();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [visible, canClose, onReject]);

  // Move focus into the dialog when it opens.
  useEffect(() => {
    if (visible) dialogRef.current?.focus();
  }, [visible]);

  if (!visible) return null;

  const updateField = (path: string, value: unknown) => {
    setAcceptErrors([]);
    setEdited((prev) => setPath(deepClone(prev), path, value));
  };

  /** Sets a number of line `index` and re-derives that line's totals. */
  const updateLineNumber = (
    index: number,
    field: "quantity" | "unitPriceTaxExcl" | "taxPercent",
    value: number,
  ) => {
    setAcceptErrors([]);
    setEdited((prev) => {
      const next = deepClone(prev);
      const items = Array.isArray(next.lineItems) ? next.lineItems : [];
      const entry: unknown = items[index];
      const item = isRecord(entry) ? entry : {};
      item[field] = value;
      const quantity = numberOrZero(item.quantity);
      const unitPriceTaxExcl = numberOrZero(item.unitPriceTaxExcl);
      const taxPercent = numberOrZero(item.taxPercent);
      Object.assign(
        item,
        { quantity, unitPriceTaxExcl, taxPercent },
        deriveLinePrices(quantity, unitPriceTaxExcl, taxPercent),
      );
      items[index] = item;
      next.lineItems = items;
      return next;
    });
  };

  // Check every value before handing the invoice to the editor, so an
  // invalid one is reported here and nothing is half applied.
  const handleAccept = () => {
    const { errors } = prepareExtractedInvoice(edited);
    setAcceptErrors(errors);
    if (errors.length === 0) onAccept(edited);
  };

  // View-only mode: full-width PDF preview with a single close action. Used by
  // "View Uploaded Invoice" to show the stored base invoice without the
  // extracted-fields panel, warnings, or accept/reject footer.
  if (viewOnly) {
    return createPortal(
      <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-foreground/40 backdrop-blur-sm p-0 sm:p-4">
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
          className="bg-card sm:rounded-2xl shadow-lg w-full max-w-7xl h-full sm:max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden focus:outline-none"
        >
          <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 md:px-6 md:py-4">
            <div className="min-w-0">
              <h2
                id={titleId}
                className="text-lg md:text-xl font-semibold text-foreground truncate"
              >
                {fileName}
              </h2>
              <p className="text-sm text-muted-foreground mt-0.5">
                Attached to this invoice.
              </p>
            </div>
            <button
              type="button"
              onClick={onReject}
              className="text-muted-foreground hover:text-foreground shrink-0"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </header>
          <div className="flex-1 min-h-0 bg-background">
            <PdfFrame base64Pdf={base64Pdf} pdfUrl={pdfUrl} title={fileName} />
          </div>
        </div>
      </div>,
      document.body,
    );
  }

  // Review mode from here on — extracted data is guaranteed present.
  if (!reviewData) return null;

  // Render via portal to document.body so we escape any transformed/contained
  // ancestor (Connect's editor frame creates a containing block for `fixed`
  // descendants, which otherwise traps the modal and hides the footer).
  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-foreground/40 backdrop-blur-sm p-0 sm:p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="bg-card sm:rounded-2xl shadow-lg w-full max-w-7xl h-full sm:max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden focus:outline-none"
      >
        {/* Header */}
        <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 md:px-6 md:py-4">
          <div className="min-w-0">
            <h2
              id={titleId}
              className="text-lg md:text-xl font-semibold text-foreground"
            >
              Review extracted invoice
            </h2>
            <p className="text-sm text-muted-foreground mt-0.5">
              Check each field against the PDF before applying. Edit anything
              that looks off.
            </p>
          </div>
          <button
            type="button"
            onClick={onReject}
            disabled={isApplying}
            className="text-muted-foreground hover:text-foreground disabled:opacity-50 shrink-0"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        {/* Warnings banner */}
        {reviewData.warnings.length > 0 && (
          <WarningsBanner
            warnings={reviewData.warnings}
            truncated={reviewData.truncated}
            retried={reviewData.retried}
            groundingAvailable={reviewData.groundingAvailable}
          />
        )}

        {/* Body — split pane on md+, stacked (PDF above the fields) below */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-y-auto md:overflow-hidden">
          {/* PDF preview */}
          <div className="h-[45vh] shrink-0 md:h-auto md:shrink md:w-1/2 bg-background border-b md:border-b-0 md:border-r border-border">
            <PdfFrame base64Pdf={base64Pdf} pdfUrl={pdfUrl} title={fileName} />
          </div>

          {/* Fields panel */}
          <div className="md:w-1/2 md:overflow-y-auto px-4 py-4 md:px-6 md:py-5 space-y-6">
            <Section title="Invoice">
              <FieldRow
                label="Invoice number"
                path="invoiceNo"
                edited={edited}
                onChange={updateField}
                confidence={reviewData.confidence}
                invalidFields={reviewData.invalidFields}
              />
              <FieldRow
                label="Invoice date"
                path="dateIssued"
                edited={edited}
                onChange={updateField}
                confidence={reviewData.confidence}
                invalidFields={reviewData.invalidFields}
              />
              <FieldRow
                label="Delivery date"
                path="dateDelivered"
                edited={edited}
                onChange={updateField}
                confidence={reviewData.confidence}
                invalidFields={reviewData.invalidFields}
              />
              <FieldRow
                label="Due date"
                path="dateDue"
                edited={edited}
                onChange={updateField}
                confidence={reviewData.confidence}
                invalidFields={reviewData.invalidFields}
              />
              <FieldRow
                label="Currency"
                path="currency"
                edited={edited}
                onChange={updateField}
                confidence={reviewData.confidence}
                invalidFields={reviewData.invalidFields}
              />
              <FieldRow
                label="Total (excl. tax)"
                path="totalPriceTaxExcl"
                edited={edited}
                onChange={updateField}
                confidence={reviewData.confidence}
                invalidFields={reviewData.invalidFields}
                type="number"
              />
              <FieldRow
                label="Total (incl. tax)"
                path="totalPriceTaxIncl"
                edited={edited}
                onChange={updateField}
                confidence={reviewData.confidence}
                invalidFields={reviewData.invalidFields}
                type="number"
              />
            </Section>

            <PartySection
              party="issuer"
              title="Issuer (receives payment)"
              edited={edited}
              onChange={updateField}
              confidence={reviewData.confidence}
              invalidFields={reviewData.invalidFields}
            />

            <PartySection
              party="payer"
              title="Payer (sends payment)"
              edited={edited}
              onChange={updateField}
              confidence={reviewData.confidence}
              invalidFields={reviewData.invalidFields}
              showPaymentRouting={false}
            />

            <LineItemsSection
              edited={edited}
              onChange={updateField}
              onNumberChange={updateLineNumber}
            />
          </div>
        </div>

        {/* Footer */}
        <footer className="border-t border-border px-4 py-3 md:px-6 md:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-muted">
          <div className="text-xs text-muted-foreground">
            {acceptErrors.length > 0 ? (
              <div role="alert" className="text-destructive space-y-0.5">
                <p className="font-semibold">
                  Fix{" "}
                  {acceptErrors.length === 1 ? "this value" : "these values"}{" "}
                  before applying:
                </p>
                {acceptErrors.slice(0, 4).map((message) => (
                  <p key={message}>{message}</p>
                ))}
                {acceptErrors.length > 4 && (
                  <p>… and {acceptErrors.length - 4} more.</p>
                )}
              </div>
            ) : reviewData.invalidFields.length > 0 ? (
              <span className="status-warning font-medium">
                {reviewData.invalidFields.length} field
                {reviewData.invalidFields.length === 1 ? "" : "s"} flagged —
                please verify highlighted values.
              </span>
            ) : (
              <span>All high-stakes fields passed validation.</span>
            )}
          </div>
          <div className="flex gap-3 shrink-0">
            <button
              type="button"
              onClick={onReject}
              disabled={isApplying}
              className="flex-1 sm:flex-none px-5 py-2 rounded-lg text-sm font-semibold text-foreground bg-card border border-border hover:bg-accent disabled:opacity-50"
            >
              Reject
            </button>
            <button
              type="button"
              onClick={handleAccept}
              disabled={isApplying}
              className="flex-1 sm:flex-none px-5 py-2 rounded-lg text-sm font-semibold text-primary-foreground bg-primary hover:bg-primary/90 disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {isApplying && <Loader2 className="w-4 h-4 animate-spin" />}
              Accept & Apply
            </button>
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  );
}

/** The PDF bytes of a base64 string. */
function base64ToPdfBlob(base64: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: "application/pdf" });
}

/**
 * The PDF preview. A `pdfUrl` is shown as given; a base64 PDF is shown
 * through an object URL (a multi-MB `data:` URL is slow and some browsers
 * refuse it in frames), revoked when the preview closes or changes.
 */
function PdfFrame({
  base64Pdf,
  pdfUrl,
  title,
}: {
  base64Pdf: string | null;
  pdfUrl: string | null;
  title: string;
}) {
  const frameRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const frame = frameRef.current;
    if (pdfUrl || !base64Pdf || !frame) return;
    const url = URL.createObjectURL(base64ToPdfBlob(base64Pdf));
    frame.src = `${url}#toolbar=0&navpanes=0`;
    return () => URL.revokeObjectURL(url);
  }, [base64Pdf, pdfUrl]);

  if (!pdfUrl && !base64Pdf) {
    return (
      <div className="flex items-center justify-center h-full text-muted-foreground">
        No preview available
      </div>
    );
  }
  return (
    <iframe
      ref={frameRef}
      src={pdfUrl ?? undefined}
      title={title}
      className="w-full h-full"
    />
  );
}

/* -------------------------------------------------------------------------- */
/*                              Subcomponents                                 */
/* -------------------------------------------------------------------------- */

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h3 className="text-sm font-semibold text-foreground uppercase tracking-wide mb-3 border-b border-border pb-1">
        {title}
      </h3>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

function PartySection({
  party,
  title,
  edited,
  onChange,
  confidence,
  invalidFields,
  showPaymentRouting = true,
}: {
  party: "issuer" | "payer";
  title: string;
  edited: Record<string, unknown>;
  onChange: (path: string, value: unknown) => void;
  confidence: Record<string, FieldConfidence>;
  invalidFields: string[];
  showPaymentRouting?: boolean;
}) {
  const prefix = `${party}`;
  return (
    <Section title={title}>
      <FieldRow
        label="Name"
        path={`${prefix}.name`}
        edited={edited}
        onChange={onChange}
        confidence={confidence}
        invalidFields={invalidFields}
      />
      <FieldRow
        label="Street"
        path={`${prefix}.address.streetAddress`}
        edited={edited}
        onChange={onChange}
        confidence={confidence}
        invalidFields={invalidFields}
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <FieldRow
          label="City"
          path={`${prefix}.address.city`}
          edited={edited}
          onChange={onChange}
          confidence={confidence}
          invalidFields={invalidFields}
        />
        <FieldRow
          label="Postal code"
          path={`${prefix}.address.postalCode`}
          edited={edited}
          onChange={onChange}
          confidence={confidence}
          invalidFields={invalidFields}
        />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <FieldRow
          label="State / Province"
          path={`${prefix}.address.stateProvince`}
          edited={edited}
          onChange={onChange}
          confidence={confidence}
          invalidFields={invalidFields}
        />
        <FieldRow
          label="Country"
          path={`${prefix}.address.country`}
          edited={edited}
          onChange={onChange}
          confidence={confidence}
          invalidFields={invalidFields}
        />
      </div>
      <FieldRow
        label="Tax ID"
        path={`${prefix}.id.taxId`}
        edited={edited}
        onChange={onChange}
        confidence={confidence}
        invalidFields={invalidFields}
      />
      <FieldRow
        label="Email"
        path={`${prefix}.contactInfo.email`}
        edited={edited}
        onChange={onChange}
        confidence={confidence}
        invalidFields={invalidFields}
      />
      {/* Payment routing — only relevant for the issuer (recipient of funds). */}
      {showPaymentRouting && (
        <>
          {/* Wallet — high stakes, separate visual emphasis */}
          <div className="mt-4 p-3 rounded-lg bg-muted border border-border">
            <p className="text-xs font-semibold text-foreground uppercase tracking-wide mb-2">
              Wallet
            </p>
            <FieldRow
              label="Address"
              path={`${prefix}.paymentRouting.wallet.address`}
              edited={edited}
              onChange={onChange}
              confidence={confidence}
              invalidFields={invalidFields}
              mono
            />
            <FieldRow
              label="Chain"
              path={`${prefix}.paymentRouting.wallet.chainName`}
              edited={edited}
              onChange={onChange}
              confidence={confidence}
              invalidFields={invalidFields}
            />
          </div>
          {/* Bank — high stakes */}
          <div className="mt-2 p-3 rounded-lg bg-muted border border-border">
            <p className="text-xs font-semibold text-foreground uppercase tracking-wide mb-2">
              Bank
            </p>
            <FieldRow
              label="Bank name"
              path={`${prefix}.paymentRouting.bank.name`}
              edited={edited}
              onChange={onChange}
              confidence={confidence}
              invalidFields={invalidFields}
            />
            <FieldRow
              label="Account / IBAN"
              path={`${prefix}.paymentRouting.bank.accountNum`}
              edited={edited}
              onChange={onChange}
              confidence={confidence}
              invalidFields={invalidFields}
              mono
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FieldRow
                label="BIC / SWIFT"
                path={`${prefix}.paymentRouting.bank.BIC`}
                edited={edited}
                onChange={onChange}
                confidence={confidence}
                invalidFields={invalidFields}
                mono
              />
              <FieldRow
                label="ABA"
                path={`${prefix}.paymentRouting.bank.ABA`}
                edited={edited}
                onChange={onChange}
                confidence={confidence}
                invalidFields={invalidFields}
                mono
              />
            </div>
            <FieldRow
              label="Beneficiary"
              path={`${prefix}.paymentRouting.bank.beneficiary`}
              edited={edited}
              onChange={onChange}
              confidence={confidence}
              invalidFields={invalidFields}
            />
          </div>
        </>
      )}
    </Section>
  );
}

function LineItemsSection({
  edited,
  onChange,
  onNumberChange,
}: {
  edited: Record<string, unknown>;
  onChange: (path: string, value: unknown) => void;
  onNumberChange: (
    index: number,
    field: "quantity" | "unitPriceTaxExcl" | "taxPercent",
    value: number,
  ) => void;
}) {
  const items: unknown[] = Array.isArray(edited.lineItems)
    ? edited.lineItems
    : [];
  if (items.length === 0) {
    return (
      <Section title="Line items">
        <p className="text-sm text-muted-foreground italic">
          No line items extracted.
        </p>
      </Section>
    );
  }
  const linesTotal = items.reduce<number>((sum, entry) => {
    const total = isRecord(entry) ? entry.totalPriceTaxIncl : undefined;
    return typeof total === "number" && Number.isFinite(total)
      ? sum + total
      : sum;
  }, 0);
  return (
    <Section title={`Line items (${items.length})`}>
      <div className="space-y-2">
        {items.map((entry, idx) => {
          const item = isRecord(entry) ? entry : {};
          return (
            <div
              key={
                typeof item.id === "string" || typeof item.id === "number"
                  ? item.id
                  : idx
              }
              className="p-3 rounded-lg border border-border bg-card"
            >
              <input
                aria-label={`Line ${idx + 1} description`}
                className="w-full text-sm font-medium border-0 focus:ring-0 px-0 py-0.5 bg-transparent text-foreground placeholder:text-muted-foreground"
                value={toInputValue(item.description)}
                onChange={(e) =>
                  onChange(`lineItems.${idx}.description`, e.target.value)
                }
                placeholder="(no description)"
              />
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-2 text-xs">
                <NumberCell
                  label="Qty"
                  value={item.quantity}
                  onChange={(v) => onNumberChange(idx, "quantity", v)}
                />
                <NumberCell
                  label="Unit (excl)"
                  value={item.unitPriceTaxExcl}
                  onChange={(v) => onNumberChange(idx, "unitPriceTaxExcl", v)}
                />
                <NumberCell
                  label="Tax %"
                  value={item.taxPercent}
                  onChange={(v) => onNumberChange(idx, "taxPercent", v)}
                />
                <div className="flex flex-col gap-0.5">
                  <span className="text-foreground">Total (incl)</span>
                  <output className="px-1.5 py-1 text-foreground tabular-nums">
                    {formatComputed(item.totalPriceTaxIncl)}
                  </output>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground text-right">
        Lines total (incl. tax):{" "}
        <span className="font-semibold text-foreground tabular-nums">
          {formatComputed(linesTotal)}
        </span>
      </p>
    </Section>
  );
}

function NumberCell({
  label,
  value,
  onChange,
}: {
  label: string;
  value: unknown;
  onChange: (v: number) => void;
}) {
  return (
    <label className="flex flex-col gap-0.5">
      <span className="text-foreground">{label}</span>
      <input
        type="number"
        className="border border-input rounded px-1.5 py-1 bg-background text-foreground focus:outline-none focus:border-ring focus:ring-1 focus:ring-ring"
        value={typeof value === "number" ? value : ""}
        onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
      />
    </label>
  );
}

function FieldRow({
  label,
  path,
  edited,
  onChange,
  confidence,
  invalidFields,
  type = "text",
  mono = false,
}: {
  label: string;
  path: string;
  edited: Record<string, unknown>;
  onChange: (path: string, value: unknown) => void;
  /** Only some paths have a confidence entry. */
  confidence: Partial<Record<string, FieldConfidence>>;
  invalidFields: string[];
  type?: "text" | "number";
  mono?: boolean;
}) {
  const value = getPath(edited, path);
  const conf = confidence[path];
  const isInvalid = invalidFields.includes(path);
  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <label className="text-xs font-medium text-foreground">{label}</label>
        <div className="flex items-center gap-1">
          {isInvalid && (
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold status-warning px-1.5 py-0.5 rounded border">
              <AlertTriangle className="w-3 h-3" />
              Verify
            </span>
          )}
          {conf && <ConfidenceBadge level={conf.level} />}
        </div>
      </div>
      <input
        type={type}
        className={`w-full text-sm rounded-md border px-2.5 py-1.5 bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 review-field ${
          isInvalid
            ? "border-destructive/50 bg-destructive/10 focus:border-destructive focus:ring-destructive/30 status-warning"
            : "border-input focus:border-ring focus:ring-ring"
        } ${mono ? "font-mono" : ""}`}
        value={toInputValue(value)}
        placeholder="(not extracted)"
        onChange={(e) =>
          onChange(
            path,
            type === "number"
              ? e.target.value === ""
                ? null
                : parseFloat(e.target.value)
              : e.target.value,
          )
        }
      />
      {conf?.evidence && (
        <p className="text-[11px] text-muted-foreground mt-0.5 italic line-clamp-1">
          PDF: "{conf.evidence}"
        </p>
      )}
    </div>
  );
}

function ConfidenceBadge({ level }: { level: ConfidenceLevel }) {
  const styles: Record<ConfidenceLevel, string> = {
    high: "text-status-success bg-emerald-500/10",
    medium: "text-foreground bg-muted",
    low: "status-warning bg-destructive/10",
  };
  return (
    <span
      className={`inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded ${styles[level]}`}
    >
      {level === "high" ? (
        <CheckCircle2 className="w-3 h-3" />
      ) : (
        <Pencil className="w-3 h-3" />
      )}
      {level}
    </span>
  );
}

function WarningsBanner({
  warnings,
  truncated,
  retried,
  groundingAvailable,
}: {
  warnings: string[];
  truncated: boolean;
  retried: boolean;
  groundingAvailable: boolean;
}) {
  return (
    <div className="status-warning border-b border-destructive/30 px-6 py-3 bg-destructive/10">
      <div className="flex items-start gap-2">
        <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
        <div className="text-xs text-foreground space-y-1">
          {truncated && (
            <p>
              <strong>Output was truncated.</strong> Some line items may be
              missing. Compare against the PDF carefully.
            </p>
          )}
          {!groundingAvailable && (
            <p>
              <strong>No text layer in this PDF.</strong> Values could not be
              cross-checked against the source text.
            </p>
          )}
          {retried && (
            <p>A second extraction pass was used to correct flagged fields.</p>
          )}
          {warnings.slice(0, 5).map((w, i) => (
            <p key={i}>• {w}</p>
          ))}
          {warnings.length > 5 && (
            <p className="status-warning">
              … and {warnings.length - 5} more issue
              {warnings.length - 5 === 1 ? "" : "s"}.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                                 Helpers                                    */
/* -------------------------------------------------------------------------- */

function deepClone<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

/**
 * The editable copy of the extracted invoice. Each line gets a stable id (so
 * a retried Accept cannot add it twice) and the totals the apply will use.
 */
function snapshotInvoiceData(
  reviewData: PDFReviewData | null,
): Record<string, unknown> {
  if (!reviewData) return {};
  const snapshot = deepClone<Record<string, unknown>>(reviewData.invoiceData);
  if (Array.isArray(snapshot.lineItems)) {
    const seen = new Set<string>();
    snapshot.lineItems = snapshot.lineItems.map((entry: unknown) => {
      if (!isRecord(entry)) return entry;
      const id =
        typeof entry.id === "string" && entry.id && !seen.has(entry.id)
          ? entry.id
          : generateId();
      seen.add(id);
      return withDerivedLinePrices({ ...entry, id });
    });
  }
  return snapshot;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

function numberOrZero(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/** A computed amount for display: up to 4 decimals, no float noise. */
function formatComputed(value: unknown): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  return value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
}

/** Renders an extracted JSON value as text for an `<input value>`. */
function toInputValue(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return JSON.stringify(value);
}

function getPath(obj: Record<string, unknown>, path: string): unknown {
  return path
    .split(".")
    .reduce<unknown>((acc, k) => (isRecord(acc) ? acc[k] : undefined), obj);
}

function setPath(
  obj: Record<string, unknown>,
  path: string,
  value: unknown,
): Record<string, unknown> {
  const keys = path.split(".");
  let cursor = obj;
  for (let i = 0; i < keys.length - 1; i++) {
    const k = keys[i];
    const next = cursor[k];
    if (isRecord(next)) {
      cursor = next;
    } else {
      const created: Record<string, unknown> = {};
      cursor[k] = created;
      cursor = created;
    }
  }
  cursor[keys[keys.length - 1]] = value;
  return obj;
}
