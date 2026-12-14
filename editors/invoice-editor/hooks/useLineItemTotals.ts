import { useMemo, useState, useCallback } from "react";
import type { InvoiceState } from "document-models/invoice";
import {
  previewInvoiceTotals,
  type EditingItemOverlay,
} from "../utils/utils.js";

const NO_LINES: InvoiceState["lineItems"] = [];

/**
 * The invoice totals to show. They are the stored totals, except while a line
 * item is being edited: then the edited line's previewed totals take its place.
 * `onEditingItemChange` is how the line-item table reports that preview.
 */
export function useLineItemTotals(
  invoice:
    | Pick<
        InvoiceState,
        "lineItems" | "totalPriceTaxExcl" | "totalPriceTaxIncl"
      >
    | undefined,
) {
  const [editingItemValues, setEditingItemValues] =
    useState<EditingItemOverlay | null>(null);
  const lineItems = invoice?.lineItems ?? NO_LINES;
  const totalPriceTaxExcl = invoice?.totalPriceTaxExcl ?? 0;
  const totalPriceTaxIncl = invoice?.totalPriceTaxIncl ?? 0;

  const totals = useMemo(
    () =>
      previewInvoiceTotals(
        { lineItems, totalPriceTaxExcl, totalPriceTaxIncl },
        editingItemValues,
      ),
    [lineItems, totalPriceTaxExcl, totalPriceTaxIncl, editingItemValues],
  );

  const onEditingItemChange = useCallback(
    (values: EditingItemOverlay | null) => {
      setEditingItemValues(values);
    },
    [],
  );

  return {
    itemsTotalTaxExcl: totals.totalPriceTaxExcl,
    itemsTotalTaxIncl: totals.totalPriceTaxIncl,
    onEditingItemChange,
  };
}

export type { EditingItemOverlay };
