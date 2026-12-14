import { usePHToast } from "@powerhousedao/reactor-browser";
import {
  actions,
  type AddLineItemInput,
  type EditLineItemInput,
  type InvoiceAction,
  type InvoiceTag,
  useSelectedInvoiceDocument,
} from "document-models/invoice";
import { forwardRef, useState, useRef } from "react";
import { Tag } from "lucide-react";
import { NumberForm } from "./components/numberForm.js";
import { TextInput } from "@powerhousedao/document-engineering/ui";
import { focusNextOnEnter } from "./utils/inputHelpers.js";
import { LineItemTagsTable } from "./lineItemTags/lineItemTags.js";
import { LineItemsEmptyState } from "./components/lineItemsEmptyState.js";
import { TimeTrackingReportButton } from "./components/timeTrackingReportButton.js";
import { LineItemReceiptButton } from "./components/lineItemReceiptButton.js";
import { canEditInvoice } from "./utils/invoicePermissions.js";
import {
  getCurrencyPrecision,
  type EditingItemOverlay,
} from "./utils/utils.js";
import { useEditableLineItem } from "./hooks/useEditableLineItem.js";
import {
  isAllowedNumberText,
  isAllowedTaxText,
  QUANTITY_PRECISION,
  TAX_PERCENT_PRECISION,
} from "./hooks/lineItemPricing.js";

type LineItem = {
  currency: string;
  description: string;
  id: string;
  quantity: number;
  taxPercent: number;
  totalPriceTaxExcl: number;
  totalPriceTaxIncl: number;
  unitPriceTaxExcl: number;
  unitPriceTaxIncl: number;
  lineItemTag: InvoiceTag[];
};

// Shape of one entry in the zod issue list that document-model appends to
// "Invalid action input: " errors.
type ZodIssueLike = {
  message: string;
  path: unknown[];
};

function getErrorMessage(error: unknown): string | undefined {
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message;
  }
  return undefined;
}

function isUnknownArray(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

function isZodIssue(value: unknown): value is ZodIssueLike {
  return (
    typeof value === "object" &&
    value !== null &&
    "message" in value &&
    typeof value.message === "string" &&
    "path" in value &&
    Array.isArray(value.path)
  );
}

/** Zod issues from an "Invalid action input: [...]" error, if it is one. */
function parseZodIssues(message: string): ZodIssueLike[] | undefined {
  const json = message.split("Invalid action input: ").at(1);
  if (json === undefined) return undefined;
  try {
    const parsed: unknown = JSON.parse(json);
    if (
      isUnknownArray(parsed) &&
      parsed.length > 0 &&
      parsed.every(isZodIssue)
    ) {
      return parsed;
    }
  } catch {
    // Not JSON: fall back to the plain message.
  }
  return undefined;
}

/** Money as the table shows it: grouped, 2 decimals up to the currency's precision. */
function formatAmount(value: number, precision: number): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: Math.min(2, precision),
    maximumFractionDigits: precision,
  });
}

function formatTaxPercent(value: number): string {
  return value.toLocaleString("en-US", {
    maximumFractionDigits: TAX_PERCENT_PRECISION,
  });
}

function formatQuantity(value: number): string {
  return value % 1 === 0 ? value.toString() : value.toFixed(QUANTITY_PRECISION);
}

type EditableLineItemProps = {
  readonly item: Partial<LineItem>;
  readonly onSave?: (input: AddLineItemInput) => void;
  readonly onUpdate?: (input: EditLineItemInput) => void;
  readonly onCancel: () => void;
  readonly currency: string;
  readonly isSaving: boolean;
  readonly onEditingItemChange?: (values: EditingItemOverlay | null) => void;
  /** A version 1 invoice: its reducer needs all four prices. */
  readonly sendAllPrices: boolean;
};

const EditableLineItem = forwardRef(function EditableLineItem(
  props: EditableLineItemProps,
  ref: React.Ref<HTMLTableRowElement>,
) {
  const {
    item,
    onSave,
    onUpdate,
    onCancel,
    currency,
    isSaving,
    onEditingItemChange,
    sendAllPrices,
  } = props;

  const {
    description,
    priceError,
    canSave,
    displayValues,
    currencyPrecision,
    handleFieldChange,
    handleFieldBlur,
    handleSave,
    handleDescriptionChange,
  } = useEditableLineItem({
    item,
    currency,
    onSave,
    onUpdate,
    onEditingItemChange,
    sendAllPrices,
  });

  const isAllowedAmount = (raw: string) =>
    isAllowedNumberText(raw, currencyPrecision);

  return (
    <>
      <tr ref={ref} className="hover:bg-accent table-row text-foreground">
        <td className="border border-border p-3 table-cell">
          <TextInput
            onChange={handleDescriptionChange}
            value={description}
            placeholder="Description"
            className="border-border"
            onKeyDown={focusNextOnEnter}
          />
        </td>
        <td className="border border-border p-3 table-cell">
          <NumberForm
            value={displayValues.quantity}
            onValueChange={handleFieldChange("quantity")}
            onBlur={handleFieldBlur("quantity")}
            isAllowed={(raw) => isAllowedNumberText(raw, QUANTITY_PRECISION)}
            placeholder="Quantity"
            className="border-border"
          />
        </td>
        <td className="border border-border p-3 table-cell">
          <NumberForm
            value={displayValues.unitPriceTaxExcl}
            onValueChange={handleFieldChange("unitPriceTaxExcl")}
            onBlur={handleFieldBlur("unitPriceTaxExcl")}
            isAllowed={isAllowedAmount}
            placeholder="Unit Price (excl. tax)"
            className="border-border"
          />
        </td>
        <td className="border border-border p-3 text-right font-medium table-cell">
          <NumberForm
            value={displayValues.taxPercent}
            onValueChange={handleFieldChange("taxPercent")}
            onBlur={handleFieldBlur("taxPercent")}
            isAllowed={isAllowedTaxText}
            placeholder="Tax %"
            className="border-border"
          />
        </td>
        <td className="border border-border p-3 text-right font-medium table-cell">
          <NumberForm
            value={displayValues.totalPriceTaxExcl}
            onValueChange={handleFieldChange("totalPriceTaxExcl")}
            onBlur={handleFieldBlur("totalPriceTaxExcl")}
            isAllowed={isAllowedAmount}
            placeholder="Total (excl. tax)"
            className="border-border"
          />
        </td>
        <td className="border border-border p-3 text-right font-medium table-cell">
          <NumberForm
            value={displayValues.totalPriceTaxIncl}
            onValueChange={handleFieldChange("totalPriceTaxIncl")}
            onBlur={handleFieldBlur("totalPriceTaxIncl")}
            isAllowed={isAllowedAmount}
            placeholder="Total (incl. tax)"
            className="border-border"
          />
        </td>
        <td className="border border-border p-3 table-cell">
          <div className="flex items-center justify-center space-x-2">
            {item.id ? (
              <LineItemReceiptButton lineItemId={item.id} allowAttach={false} />
            ) : null}
            <button
              type="button"
              disabled={isSaving || !canSave}
              title={priceError ?? undefined}
              className="rounded bg-primary px-2 py-0.5 text-xs text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
              onClick={handleSave}
            >
              Save
            </button>
            <button
              type="button"
              className="rounded bg-muted px-2 py-0.5 text-xs text-foreground hover:bg-accent"
              onClick={onCancel}
            >
              Cancel
            </button>
          </div>
        </td>
      </tr>
      {priceError ? (
        <tr>
          <td
            colSpan={7}
            role="alert"
            className="border border-border px-3 py-2 text-xs text-destructive"
          >
            {priceError}
          </td>
        </tr>
      ) : null}
    </>
  );
});

type LineItemsTableProps = {
  readonly lineItems: LineItem[];
  readonly currency: string;
  readonly onEditingItemChange?: (values: EditingItemOverlay | null) => void;
  readonly paymentAccounts: InvoiceTag[];
};

/** The row being saved: "new" for the add row, else the item's id. */
type PendingRow = string | null;

const NEW_ROW = "new";

export function LineItemsTable({
  lineItems,
  currency,
  onEditingItemChange,
  paymentAccounts,
}: LineItemsTableProps) {
  const toast = usePHToast();
  // Line items are invoice content: add/edit/delete freeze outside
  // DRAFT/REJECTED. "Manage Tags" and the receipt viewer stay available.
  const [invoiceDocument, dispatch] = useSelectedInvoiceDocument();
  const canEdit = canEditInvoice(invoiceDocument.state.global.status);
  // Version 2 derives a line's prices in the reducer; version 1 only checks
  // them, so until the invoice is upgraded the row sends all four.
  const sendAllPrices = invoiceDocument.state.document.version < 2;
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isAddingNew, setIsAddingNew] = useState(false);
  const [pendingRow, setPendingRow] = useState<PendingRow>(null);
  const [showTagTable, setShowTagTable] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const tableContainerRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);

  const precision = getCurrencyPrecision(currency);
  // Viewing a receipt stays possible in every status, so a locked invoice
  // keeps the last column only when some line item has a receipt (or a row
  // opened before the invoice was locked is still being edited).
  const hasReceipts = invoiceDocument.state.global.lineItems.some(
    (lineItem) => lineItem.receipts.length > 0,
  );
  const hasOpenRow = isAddingNew || editingId !== null;
  const showActionsColumn = canEdit || hasReceipts || hasOpenRow;

  function showError(title: string, message: string | undefined) {
    toast?.(
      <div>
        <p className="font-semibold">{title}</p>
        {message ? <p>{message}</p> : null}
      </div>,
      { type: "error" },
    );
  }

  /** Toasts an error thrown while building an action (invalid input). */
  function showInputError(title: string, error: unknown) {
    const message = getErrorMessage(error);
    const issues = message ? parseZodIssues(message) : undefined;
    if (!issues) {
      showError(title, message ?? "Invalid input data");
      return;
    }
    toast?.(
      <div>
        <p className="font-semibold">{title}</p>
        <p>{issues[0].message}: </p>
        {issues.map((issue, index) => (
          <ul key={index}>
            <li className="text-destructive font-semibold">
              - {issue.path.join(".")}
            </li>
          </ul>
        ))}
      </div>,
      { type: "error" },
    );
  }

  /**
   * Dispatches a line-item action. `onApplied` runs only when the document
   * accepted it; a rejection toasts the reducer's message and leaves the row
   * as it is, with the user's values.
   */
  function dispatchLineItemAction(
    createAction: () => InvoiceAction,
    failureTitle: string,
    row: PendingRow,
    onApplied?: () => void,
  ) {
    let action: InvoiceAction;
    try {
      action = createAction();
    } catch (error) {
      showInputError(failureTitle, error);
      return;
    }
    setPendingRow(row);
    dispatch(
      action,
      (errors) => {
        setPendingRow(null);
        showError(failureTitle, errors[0]?.message);
      },
      (_document, { rejected }) => {
        setPendingRow(null);
        if (rejected.length === 0) onApplied?.();
      },
    );
  }

  function handleAddClick() {
    setIsAddingNew(true);
  }

  function handleSaveNewItem(input: AddLineItemInput) {
    dispatchLineItemAction(
      () => actions.addLineItem(input),
      "Failed to add line item",
      NEW_ROW,
      () => setIsAddingNew(false),
    );
  }

  function handleUpdateItem(input: EditLineItemInput) {
    dispatchLineItemAction(
      () => actions.editLineItem(input),
      "Failed to update line item",
      input.id,
      () => setEditingId((current) => (current === input.id ? null : current)),
    );
  }

  function handleDeleteItem(id: string) {
    dispatchLineItemAction(
      () => actions.deleteLineItem({ id }),
      "Failed to delete line item",
      id,
    );
  }

  function handleCancelNewItem() {
    setIsAddingNew(false);
  }

  // Transform line items to TagAssignmentRow format for the tag table
  const tagAssignmentRows = lineItems.map((item) => ({
    id: item.id,
    item: item.description,
    period: "", // Default value
    expenseAccount: "", // Default value
    total: `${currency} ${formatAmount(item.totalPriceTaxIncl, precision)}`,
    lineItemTag: item.lineItemTag,
  }));

  if (showTagTable) {
    return (
      <LineItemTagsTable
        lineItems={tagAssignmentRows}
        onClose={() => setShowTagTable(false)}
        dispatch={dispatch}
        paymentAccounts={paymentAccounts}
      />
    );
  }

  return (
    <div ref={containerRef} className="relative w-full">
      {/* Line Items Section */}
      <div className="mt-4">
        {/* Header */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h4 className="text-xl font-semibold text-foreground">Line Items</h4>
          <div className="flex flex-wrap items-center gap-3">
            <TimeTrackingReportButton />
            <button
              type="button"
              onClick={() => setShowTagTable(true)}
              className="flex items-center gap-2 px-4 py-2 border border-input rounded-md hover:bg-accent transition-colors text-sm font-medium text-foreground"
              title="Manage Tags for All Line Items"
            >
              <Tag className="w-4 h-4" />
              <span>Manage Tags</span>
            </button>
            {canEdit && (
              <button
                type="button"
                disabled={isAddingNew}
                onClick={handleAddClick}
                className="inline-flex items-center h-10 px-4 rounded bg-primary hover:bg-primary/90 text-primary-foreground font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Add Line Item
              </button>
            )}
          </div>
        </div>

        {/* Empty State */}
        {lineItems.length === 0 && !isAddingNew && (
          <LineItemsEmptyState
            onAddItem={canEdit ? handleAddClick : undefined}
          />
        )}

        {/* Table View. The minimum width makes narrow screens scroll the
            table sideways instead of squeezing the number columns. */}
        {(lineItems.length > 0 || isAddingNew) && (
          <div
            ref={tableContainerRef}
            className="overflow-x-auto rounded-lg border border-border shadow-sm"
          >
            <table
              ref={tableRef}
              className="w-full min-w-[920px] table-fixed border-collapse bg-card text-foreground"
            >
              <colgroup>
                <col style={{ width: "30%" }} />
                <col style={{ width: "10%" }} />
                <col style={{ width: "12%" }} />
                <col style={{ width: "8%" }} />
                <col />
                <col />
                {showActionsColumn ? <col /> : null}
              </colgroup>
              <thead>
                <tr className="bg-muted text-foreground">
                  <th className="border-b border-border p-3 text-left text-foreground">
                    Description
                  </th>
                  <th className="border-b border-border p-3 text-right text-foreground">
                    Quantity
                  </th>
                  <th className="border-b border-border p-3 text-right text-foreground">
                    Unit Price (excl. tax)
                  </th>
                  <th className="border-b border-border p-3 text-right text-foreground">
                    Tax %
                  </th>
                  <th className="border-b border-border p-3 text-right text-foreground">
                    Total (excl. tax)
                  </th>
                  <th className="border-b border-border p-3 text-right text-foreground">
                    Total (incl. tax)
                  </th>
                  {showActionsColumn ? (
                    <th className="border-b border-border p-3 text-center text-foreground">
                      {canEdit || hasOpenRow ? "Actions" : "Receipt"}
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {lineItems.map((item) =>
                  editingId === item.id ? (
                    <EditableLineItem
                      currency={currency}
                      item={item}
                      key={item.id}
                      isSaving={pendingRow === item.id}
                      onCancel={() => setEditingId(null)}
                      onUpdate={handleUpdateItem}
                      onEditingItemChange={onEditingItemChange}
                      sendAllPrices={sendAllPrices}
                    />
                  ) : (
                    <tr
                      key={item.id}
                      className="hover:bg-accent table-row text-foreground"
                    >
                      <td className="border-b border-border p-3 table-cell">
                        {item.description}
                      </td>
                      <td className="border-b border-border p-3 text-right table-cell">
                        {formatQuantity(item.quantity)}
                      </td>
                      <td className="border-b border-border p-3 text-right table-cell">
                        {formatAmount(item.unitPriceTaxExcl, precision)}
                      </td>
                      <td className="border-b border-border p-3 text-right table-cell">
                        {formatTaxPercent(
                          typeof item.taxPercent === "number"
                            ? item.taxPercent
                            : 0,
                        )}
                        %
                      </td>
                      <td className="border-b border-border p-3 text-right font-medium table-cell">
                        {formatAmount(item.totalPriceTaxExcl, precision)}
                      </td>
                      <td className="border-b border-border p-3 text-right font-medium table-cell">
                        {formatAmount(item.totalPriceTaxIncl, precision)}
                      </td>
                      {showActionsColumn ? (
                        <td className="border-b border-border p-3 table-cell">
                          <div className="flex items-center justify-center space-x-2">
                            <LineItemReceiptButton lineItemId={item.id} />
                            {/* Hidden outright rather than shown disabled:
                                there is no path to editing a line item in a
                                locked status, so an inert button is just noise. */}
                            {canEdit && (
                              <>
                                <button
                                  type="button"
                                  className="rounded bg-primary px-2 py-0.5 text-xs text-primary-foreground hover:bg-primary/90"
                                  onClick={() => setEditingId(item.id)}
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  disabled={pendingRow === item.id}
                                  className="rounded bg-destructive px-2 py-0.5 text-xs text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50"
                                  onClick={() => handleDeleteItem(item.id)}
                                >
                                  Delete
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  ),
                )}
                {isAddingNew ? (
                  <EditableLineItem
                    currency={currency}
                    item={{}}
                    isSaving={pendingRow === NEW_ROW}
                    onCancel={handleCancelNewItem}
                    onSave={handleSaveNewItem}
                    onEditingItemChange={onEditingItemChange}
                    sendAllPrices={sendAllPrices}
                  />
                ) : null}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
