import { type ReactNode, useCallback, useMemo, useRef } from "react";
import { ChevronDown, Eye, LoaderCircle } from "lucide-react";
import {
  type InvoiceAction,
  type InvoiceDocument,
  type InvoiceLineItem,
  type InvoiceState,
  actions,
  InvoiceStateSchema,
  useSelectedInvoiceDocument,
} from "document-models/invoice";
import { LegalEntityForm } from "./legalEntity/legalEntity.js";
import { LineItemsTable } from "./lineItems.js";
import PDFUploader from "./ingestPDF.js";
import PDFReviewModal from "./components/PDFReviewModal.js";
import RequestFinance from "./requestFinance.js";
import InvoiceToGnosis from "./invoiceToGnosis.js";
import { SelectField } from "./components/selectField.js";
import {
  currencyList,
  dateToDatetime,
  formatNumber,
  isFiatCurrency,
} from "./utils/utils.js";
import {
  Textarea,
  TextInput,
  Select,
} from "@powerhousedao/document-engineering/ui";
import { focusNextOnEnter, toInputWarnings } from "./utils/inputHelpers.js";
import { canEditInvoice } from "./utils/invoicePermissions.js";
import { ReadOnlyRegion } from "./components/readOnlyRegion.js";
import ConfirmationModal from "./components/confirmationModal.js";
import { InvoiceDateField } from "./components/invoiceDateField.js";
import {
  ClosePaymentModalContent,
  ConfirmPaymentModalContent,
  FinalRejectionModalContent,
  IssueInvoiceModalContent,
  RegisterPaymentTxModalContent,
  RejectInvoiceModalContent,
  ReportPaymentIssueModalContent,
  SchedulePaymentModalContent,
} from "./components/statusModalComponents.js";
import { DocumentToolbar } from "@powerhousedao/design-system/connect";
import {
  type DocumentDispatch,
  usePHToast,
} from "@powerhousedao/reactor-browser";
import { useLineItemTotals } from "./hooks/useLineItemTotals.js";
import { useInvoiceValidation } from "./hooks/useInvoiceValidation.js";
import {
  type ActiveModal,
  finalRejectionOf,
  useStatusWorkflow,
} from "./hooks/useStatusWorkflow.js";
import { useDropdown } from "./hooks/useDropdown.js";
import { usePdfReview } from "./hooks/usePdfReview.js";
import { useSyncedField } from "./hooks/useSyncedField.js";
import { useInvoiceActions } from "./hooks/useInvoiceActions.js";
import { useInvoiceDispatch } from "./hooks/useInvoiceDispatch.js";
import { useAttachmentField } from "./hooks/useAttachmentField.js";

// The schema check below only covers top-level state fields. A line item in
// synced state from an older document can still lack `lineItemTag`, so the
// editor keeps defaulting it.
type StoredLineItem = Omit<InvoiceLineItem, "lineItemTag"> & {
  lineItemTag?: InvoiceLineItem["lineItemTag"] | null;
};

type OpenModal = Exclude<ActiveModal, null>;

const CURRENCY_OPTIONS = currencyList.map((c) => ({
  label: c.ticker,
  value: c.ticker,
}));

const MODAL_TITLES: Record<OpenModal, string> = {
  issueInvoice: "Issue Invoice",
  rejectInvoice: "Reject Invoice",
  finalRejection: "Invoice Rejected",
  schedulePayment: "Schedule Payment",
  closePayment: "Close Payment",
  registerPayment: "Register Payment",
  reportPaymentIssue: "Report Payment Issue",
  confirmPayment: "Confirm Payment",
};

const MODAL_CONTINUE_LABELS: Record<OpenModal, string> = {
  issueInvoice: "Issue",
  rejectInvoice: "Reject",
  finalRejection: "OK",
  schedulePayment: "Confirm",
  closePayment: "Confirm",
  registerPayment: "Confirm",
  reportPaymentIssue: "Confirm",
  confirmPayment: "Confirm",
};

/** The status select's id, focused again when a status modal closes. */
const STATUS_SELECT_ID = "invoice-status";

const PRIMARY_BUTTON =
  "inline-flex items-center gap-2 h-10 px-4 rounded bg-primary hover:bg-primary/90 text-primary-foreground font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60 disabled:cursor-default";
const OUTLINE_BUTTON =
  "inline-flex items-center gap-2 h-10 px-4 rounded border border-input bg-background text-foreground hover:bg-accent font-medium transition-colors whitespace-nowrap cursor-pointer";
const MENU =
  "absolute z-10 mt-1 w-48 rounded-md shadow-lg bg-popover text-popover-foreground border border-border";
const MENU_ITEM =
  "block w-full text-left px-4 py-2 text-sm text-foreground hover:bg-accent focus:bg-accent focus:outline-none cursor-pointer";
const LABEL = "block mb-1 text-sm text-foreground";

// The top-level fields the state schema declares, read once.
let expectedStateFields: readonly string[] | null = null;

/** The schema's top-level fields that `state` lacks (an outdated document). */
function missingStateFields(state: InvoiceState): string[] {
  try {
    expectedStateFields ??= Object.keys(InvoiceStateSchema().shape).filter(
      (prop) => prop !== "__typename",
    );
  } catch (error) {
    console.error("Error checking schema properties:", error);
    return [];
  }
  return expectedStateFields.filter((prop) => !(prop in state));
}

function SchemaMismatch({ missing }: { missing?: string[] }) {
  return (
    <div className="flex items-center justify-center min-h-screen">
      <div className="max-w-md mx-auto text-center p-8 bg-card rounded-lg shadow-lg border border-destructive/30">
        <div className="w-16 h-16 mx-auto mb-4 bg-destructive/15 rounded-full flex items-center justify-center">
          <svg
            className="w-8 h-8 text-destructive"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            aria-hidden
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.732 16.5c-.77.833.192 2.5 1.732 2.5z"
            ></path>
          </svg>
        </div>
        <h2 className="text-xl font-semibold text-foreground mb-2">
          Document Schema Mismatch
        </h2>
        <p className="text-muted-foreground mb-4">
          The current document structure doesn&apos;t match the expected schema.
          This usually happens when using an outdated document model.
        </p>
        <p className="text-sm text-muted-foreground mb-4">
          Please create a new document using the latest document model to ensure
          compatibility.
        </p>
        {missing && (
          <details className="text-left text-xs text-muted-foreground">
            <summary className="cursor-pointer hover:text-foreground">
              View missing properties
            </summary>
            <pre className="mt-2 p-2 bg-muted rounded text-xs overflow-auto max-h-32 text-foreground">
              {JSON.stringify(missing, null, 2)}
            </pre>
          </details>
        )}
      </div>
    </div>
  );
}

export default function Editor() {
  const [doc, rawDispatch] = useSelectedInvoiceDocument() as [
    InvoiceDocument | undefined,
    DocumentDispatch<InvoiceAction>,
  ];
  // Every dispatch below reports a rejected action with an error toast.
  const dispatch = useInvoiceDispatch(rawDispatch);
  const state = doc?.state.global;
  const documentId = doc?.header.id ?? "";
  const toast = usePHToast();

  const fiatMode = isFiatCurrency(state?.currency ?? "");
  // The stored base-invoice attachment ref (null when none attached).
  const baseInvoiceRef = state?.baseInvoice ?? null;
  // Invoice content (fields, parties, line items, attachments) may only be
  // changed while DRAFT/REJECTED. Workflow controls — status, payments,
  // accounting tags, export — stay live in every status. Enforced for real by
  // the reducers; this only avoids offering edits that would be rejected.
  const canEdit = state ? canEditInvoice(state.status) : false;

  // ALL HOOKS MUST BE CALLED BEFORE ANY CONDITIONAL RETURNS

  // Destructured so the dropdown state and callbacks stay separate values from
  // the element refs (reading them off one object counts as a ref read).
  const {
    ref: uploadDropdownRef,
    isOpen: isUploadDropdownOpen,
    toggle: toggleUploadDropdown,
    close: closeUploadDropdown,
  } = useDropdown();
  const {
    ref: exportDropdownRef,
    isOpen: isExportDropdownOpen,
    toggle: toggleExportDropdown,
    close: closeExportDropdown,
  } = useDropdown();
  const ublInputRef = useRef<HTMLInputElement>(null);

  // PDF import review, extraction state and PDF export.
  const pdf = usePdfReview(fiatMode, state, toast, dispatch);
  const { handlePdfProcessingChange } = pdf;
  // The menu closes as soon as a PDF is being processed; the upload button
  // shows the progress instead, and errors come as toasts.
  const onPdfLoadingChange = useCallback(
    (loading: boolean) => {
      if (loading) closeUploadDropdown();
      handlePdfProcessingChange(loading);
    },
    [closeUploadDropdown, handlePdfProcessingChange],
  );

  // The attached base invoice: viewable in every status; replaced or removed
  // from the upload menu while the invoice is editable.
  const baseInvoice = useAttachmentField({
    documentId,
    attachment: baseInvoiceRef,
    canEdit,
    onChange: (ref) => dispatch(actions.setBaseInvoice({ baseInvoice: ref })),
    name: "uploaded invoice",
    viewerTitle: "Uploaded invoice",
    viewerSubtitle: "The invoice PDF attached to this invoice.",
  });

  // Text fields edited locally and committed on blur.
  const invoiceNoField = useSyncedField(
    state?.invoiceNo,
    (v) => dispatch(actions.editInvoice({ invoiceNo: v })),
    canEdit,
  );
  const notesField = useSyncedField(
    state?.notes,
    (v) => dispatch(actions.editInvoice({ notes: v })),
    canEdit,
  );

  // Field warnings of the last attempted status change, kept in step with the
  // state so they clear as fields are fixed.
  const { validations, validateForStatus } = useInvoiceValidation(
    state,
    isFiatCurrency,
  );

  // Status modals: the open one, its inputs and its Continue.
  const workflow = useStatusWorkflow(
    state,
    dispatch,
    invoiceNoField.value,
    toast,
  );

  // The stored totals, or a preview while a line item is being edited.
  const { itemsTotalTaxExcl, itemsTotalTaxIncl, onEditingItemChange } =
    useLineItemTotals(state);

  const {
    handleFileUpload,
    handleExportUBL,
    handleStatusChange,
    handleCurrencyChange,
  } = useInvoiceActions({
    state,
    dispatch,
    toast,
    generatePDFBlob: pdf.generatePDFBlob,
    validateForStatus,
    openModal: workflow.openModal,
  });

  const lineItems = useMemo(
    () =>
      (state?.lineItems ?? []).map((item: StoredLineItem) => ({
        ...item,
        lineItemTag: item.lineItemTag ?? [],
      })),
    [state?.lineItems],
  );

  // NOW ALL HOOKS ARE CALLED - SAFE TO DO CONDITIONAL RETURNS
  if (!state) return <SchemaMismatch />;
  const missingProperties = missingStateFields(state);
  if (missingProperties.length > 0) {
    return <SchemaMismatch missing={missingProperties} />;
  }

  const { activeModal, fields, setField } = workflow;
  const finalRejection = finalRejectionOf(state);
  const lastPayment = state.payments.at(-1);
  const currency = state.currency;

  // Only the open modal's content is built.
  function modalContent(modal: OpenModal): ReactNode {
    switch (modal) {
      case "issueInvoice":
        return <IssueInvoiceModalContent fields={fields} setField={setField} />;
      case "rejectInvoice":
        return (
          <RejectInvoiceModalContent fields={fields} setField={setField} />
        );
      case "finalRejection":
        return <FinalRejectionModalContent rejection={finalRejection} />;
      case "schedulePayment":
        return (
          <SchedulePaymentModalContent fields={fields} setField={setField} />
        );
      case "closePayment":
        return <ClosePaymentModalContent fields={fields} setField={setField} />;
      case "registerPayment":
        return (
          <RegisterPaymentTxModalContent fields={fields} setField={setField} />
        );
      case "reportPaymentIssue":
        return (
          <ReportPaymentIssueModalContent fields={fields} setField={setField} />
        );
      case "confirmPayment":
        return (
          <ConfirmPaymentModalContent
            fields={fields}
            setField={setField}
            payment={lastPayment}
            currency={currency}
          />
        );
    }
  }

  const uploadMenuOpen = isUploadDropdownOpen && !pdf.isPdfLoading;

  return (
    <div className="w-full min-h-full flex flex-col invoice-editor">
      <DocumentToolbar />
      <div className="flex-1 max-w-7xl mx-auto w-full mt-4 px-4 pb-8">
        {/* Header Section */}
        <div className="mb-6">
          {/* Header - responsive via flex-wrap */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            {/* Left side with Invoice title, input, and upload */}
            <div className="flex flex-wrap items-center gap-4 min-w-0 max-w-full">
              <h1 className="text-3xl font-bold whitespace-nowrap text-foreground">
                Invoice
              </h1>
              <ReadOnlyRegion
                editable={canEdit}
                className="min-w-[200px] max-w-full"
              >
                <TextInput
                  className="border-border"
                  aria-label="Invoice number"
                  placeholder="Add invoice number"
                  value={invoiceNoField.value}
                  // Dispatched on blur, not per keystroke.
                  onChange={(e) => invoiceNoField.setValue(e.target.value)}
                  onBlur={invoiceNoField.commit}
                  // The warning hides while the typed number is not blank.
                  warnings={
                    invoiceNoField.value.trim()
                      ? undefined
                      : toInputWarnings(validations.invoice)
                  }
                  onKeyDown={focusNextOnEnter}
                />
              </ReadOnlyRegion>

              {/* Upload: UBL import, and PDF import with extraction review */}
              {canEdit && (
                <div className="relative" ref={uploadDropdownRef}>
                  <button
                    type="button"
                    onClick={toggleUploadDropdown}
                    className={PRIMARY_BUTTON}
                    disabled={pdf.isPdfLoading}
                    aria-haspopup="menu"
                    aria-expanded={uploadMenuOpen}
                  >
                    {pdf.isPdfLoading ? "Processing…" : "Upload File"}
                    {pdf.isPdfLoading ? (
                      <LoaderCircle
                        className="w-4 h-4 animate-spin"
                        aria-hidden
                      />
                    ) : (
                      <ChevronDown className="w-4 h-4" aria-hidden />
                    )}
                  </button>

                  {uploadMenuOpen && (
                    <div className={MENU}>
                      <div
                        className="py-1"
                        role="menu"
                        aria-orientation="vertical"
                      >
                        <button
                          type="button"
                          role="menuitem"
                          className={MENU_ITEM}
                          onClick={() => ublInputRef.current?.click()}
                        >
                          Upload UBL
                        </button>
                        <PDFUploader
                          documentId={documentId}
                          changeDropdownOpen={(open) => {
                            if (!open) closeUploadDropdown();
                            else toggleUploadDropdown();
                          }}
                          onUploadComplete={pdf.handlePdfUploadComplete}
                          onLoadingChange={onPdfLoadingChange}
                          onError={pdf.handlePdfError}
                        />
                        {baseInvoice.attachment && (
                          <>
                            <div
                              role="separator"
                              className="my-1 border-t border-border"
                            />
                            <button
                              type="button"
                              role="menuitem"
                              className={MENU_ITEM}
                              disabled={baseInvoice.isUploading}
                              onClick={() => {
                                baseInvoice.pickFile();
                                closeUploadDropdown();
                              }}
                            >
                              Replace attached PDF
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              className={`${MENU_ITEM} text-destructive`}
                              onClick={() => {
                                closeUploadDropdown();
                                baseInvoice.requestRemove();
                              }}
                            >
                              Remove attached PDF
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  )}
                  <input
                    ref={ublInputRef}
                    type="file"
                    accept=".xml,application/xml,text/xml"
                    className="hidden"
                    tabIndex={-1}
                    aria-hidden
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      closeUploadDropdown();
                      if (file) void handleFileUpload(file);
                    }}
                  />
                </div>
              )}

              {/* The attached base invoice, viewable in every status */}
              {baseInvoice.attachment && (
                // Not `disabled` while loading: that would drop the focus
                // the viewer returns to when it closes.
                <button
                  type="button"
                  onClick={baseInvoice.view}
                  aria-busy={baseInvoice.isLoading}
                  className={PRIMARY_BUTTON}
                  title="View the uploaded invoice PDF"
                >
                  <Eye className="w-4 h-4" aria-hidden />
                  {baseInvoice.isUploading
                    ? "Uploading…"
                    : baseInvoice.isLoading
                      ? "Loading…"
                      : // Short beside the Upload File button, so the
                        // header still fits on one line on desktop.
                        canEdit
                        ? "View PDF"
                        : "View Uploaded Invoice"}
                </button>
              )}
              {baseInvoice.elements}

              {/* Export Dropdown Button */}
              <div className="relative" ref={exportDropdownRef}>
                <button
                  type="button"
                  onClick={toggleExportDropdown}
                  className={OUTLINE_BUTTON}
                  aria-haspopup="menu"
                  aria-expanded={isExportDropdownOpen}
                >
                  Export File
                  <ChevronDown className="w-4 h-4" aria-hidden />
                </button>

                {isExportDropdownOpen && (
                  <div className={MENU}>
                    <div
                      className="py-1"
                      role="menu"
                      aria-orientation="vertical"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          void handleExportUBL();
                          closeExportDropdown();
                        }}
                        className={MENU_ITEM}
                      >
                        Export UBL
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          void pdf.handleExportPDF();
                          closeExportDropdown();
                        }}
                        className={MENU_ITEM}
                      >
                        Export PDF
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Currency selector and Status */}
            <div className="flex flex-wrap items-center gap-4 min-w-0 max-w-full">
              <ReadOnlyRegion editable={canEdit}>
                <Select
                  aria-label="Currency"
                  options={CURRENCY_OPTIONS}
                  value={state.currency}
                  placeholder="Currency"
                  searchable={false}
                  onChange={(value) =>
                    handleCurrencyChange(
                      (Array.isArray(value) ? value[0] : value) || "",
                    )
                  }
                  warnings={toInputWarnings(validations.currency)}
                  className="w-32 text-foreground border-border"
                  contentClassName="bg-popover border border-border"
                />
              </ReadOnlyRegion>

              {/* Status stays editable in every status — it is the workflow
                  control that unlocks or locks everything else. */}
              <SelectField
                id={STATUS_SELECT_ID}
                value={state.status}
                onChange={handleStatusChange}
              />
            </div>
          </div>
        </div>

        {/* Main Content Grid - Responsive: mobile stacks, tablet+ side-by-side */}
        <div
          className="grid gap-6"
          style={{
            gridTemplateColumns:
              "repeat(auto-fit, minmax(min(100%, 400px), 1fr))",
          }}
        >
          {/* Issuer Section */}
          <div className="border border-border rounded-lg p-4 min-w-0 bg-card shadow-sm">
            <h3 className="text-lg font-semibold mb-4 text-foreground">
              Issuer
            </h3>
            <ReadOnlyRegion editable={canEdit}>
              <div className="grid grid-cols-2 gap-4">
                <div className="mb-2 relative isolate">
                  <label htmlFor="invoice-issue-date" className={LABEL}>
                    Issue Date:
                  </label>
                  <InvoiceDateField
                    id="invoice-issue-date"
                    name="issueDate"
                    value={state.dateIssued}
                    onCommit={(date) =>
                      dispatch(
                        actions.editInvoice({
                          dateIssued: dateToDatetime(date),
                        }),
                      )
                    }
                  />
                </div>
                <div className="mb-2 relative isolate">
                  <label htmlFor="invoice-delivery-date" className={LABEL}>
                    Delivery Date:
                  </label>
                  <InvoiceDateField
                    id="invoice-delivery-date"
                    name="deliveryDate"
                    value={state.dateDelivered}
                    onCommit={(date) =>
                      dispatch(
                        actions.editInvoice({
                          dateDelivered: dateToDatetime(date),
                        }),
                      )
                    }
                  />
                </div>
              </div>
              <LegalEntityForm
                legalEntity={state.issuer}
                onChangeInfo={(input) => dispatch(actions.editIssuer(input))}
                onChangeBank={(input) =>
                  dispatch(actions.editIssuerBank(input))
                }
                onChangeWallet={(input) =>
                  dispatch(actions.editIssuerWallet(input))
                }
                basicInfoDisabled={false}
                bankDisabled={!fiatMode}
                walletDisabled={fiatMode}
                currency={state.currency}
                status={state.status}
                walletvalidation={validations.wallet}
                chainvalidation={validations.chain}
                mainCountryValidation={validations.mainCountry}
                bankCountryValidation={validations.bankCountry}
                ibanvalidation={validations.iban}
                bicvalidation={validations.bic}
                banknamevalidation={validations.bankName}
                streetaddressvalidation={validations.streetAddress}
                cityvalidation={validations.city}
                postalcodevalidation={validations.postalCode}
                routingNumbervalidation={validations.routingNumber}
                accountNumbervalidation={validations.accountNumber}
              />
            </ReadOnlyRegion>
          </div>

          {/* Payer Section */}
          <div className="border border-border rounded-lg p-4 min-w-0 bg-card shadow-sm">
            <h3 className="text-lg font-semibold mb-4 text-foreground">
              Payer
            </h3>
            <ReadOnlyRegion editable={canEdit}>
              <div className="mb-2 w-64 max-w-full relative isolate">
                <label htmlFor="invoice-due-date" className={LABEL}>
                  Due Date:
                </label>
                <InvoiceDateField
                  id="invoice-due-date"
                  name="dateDue"
                  value={state.dateDue}
                  onCommit={(date) =>
                    dispatch(
                      actions.editInvoice({ dateDue: dateToDatetime(date) }),
                    )
                  }
                />
              </div>
              <LegalEntityForm
                bankDisabled
                legalEntity={state.payer}
                onChangeInfo={(input) => dispatch(actions.editPayer(input))}
                currency={state.currency}
                status={state.status}
                payeremailvalidation={validations.payerEmail}
              />
            </ReadOnlyRegion>
          </div>
        </div>

        {/* Line Items Table */}
        <div className="mb-8">
          <LineItemsTable
            currency={state.currency}
            lineItems={lineItems}
            onEditingItemChange={onEditingItemChange}
            paymentAccounts={state.invoiceTags}
          />
        </div>

        {/* Totals Section */}
        <div
          className="grid gap-4"
          style={{
            gridTemplateColumns:
              "repeat(auto-fit, minmax(min(100%, 300px), 1fr))",
          }}
        >
          <div>
            <label
              htmlFor="invoice-notes"
              className="mb-1 block text-sm font-medium text-foreground"
            >
              Notes
            </label>
            <ReadOnlyRegion editable={canEdit}>
              <Textarea
                id="invoice-notes"
                placeholder="Add notes"
                autoExpand={true}
                rows={4}
                multiline={true}
                value={notesField.value}
                onBlur={notesField.commit}
                onChange={(e) => notesField.setValue(e.target.value)}
                className="p-2 mb-4 text-foreground placeholder:text-muted-foreground border-border"
              />
            </ReadOnlyRegion>
          </div>
          <div>
            <div className="rounded-lg border border-border bg-muted p-6 shadow-sm h-32">
              <div className="flex justify-between text-foreground">
                <span className="font-medium">Subtotal (excl. tax):</span>
                <span>
                  {formatNumber(itemsTotalTaxExcl)} {state.currency}
                </span>
              </div>
              <div className="flex justify-between border-t border-border pt-6 text-lg font-bold text-foreground">
                <span>Total (incl. tax):</span>
                <span>
                  {formatNumber(itemsTotalTaxIncl)} {state.currency}
                </span>
              </div>
            </div>
          </div>
        </div>
        {activeModal && (
          <ConfirmationModal
            open
            header={MODAL_TITLES[activeModal]}
            onCancel={workflow.closeModal}
            onContinue={workflow.handleContinue}
            cancelLabel="Cancel"
            continueLabel={
              workflow.isSubmitting
                ? "Saving…"
                : MODAL_CONTINUE_LABELS[activeModal]
            }
            continueDisabled={!!workflow.blocker || workflow.isSubmitting}
            continueHint={workflow.blocker ?? undefined}
            restoreFocusTo={STATUS_SELECT_ID}
          >
            {modalContent(activeModal)}
          </ConfirmationModal>
        )}

        {/* Finance Request Section */}
        {(state.status === "ACCEPTED" ||
          state.status === "PAYMENTSCHEDULED") && (
          <div className="mt-8">
            {!fiatMode ? (
              <InvoiceToGnosis
                documentId={documentId}
                docState={state}
                dispatch={dispatch}
              />
            ) : (
              <RequestFinance
                documentId={documentId}
                docState={state}
                dispatch={dispatch}
              />
            )}
          </div>
        )}
      </div>

      <PDFReviewModal
        open={pdf.pdfReviewData !== null}
        base64Pdf={pdf.pdfBase64}
        fileName={pdf.pdfFileName}
        reviewData={pdf.pdfReviewData}
        onAccept={pdf.handlePdfAccept}
        onReject={pdf.handlePdfReject}
        isApplying={pdf.isApplyingPdf}
      />
    </div>
  );
}
