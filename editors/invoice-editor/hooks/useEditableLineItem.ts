import { useState, useMemo, useEffect, useCallback } from "react";
import { generateId } from "document-model";
import type {
  AddLineItemInput,
  EditLineItemInput,
  InvoiceTag,
} from "document-models/invoice";
import {
  getCurrencyPrecision,
  type EditingItemOverlay,
} from "../utils/utils.js";
import {
  applyPriceEdit,
  EMPTY_PRICE_DRAFT,
  lineItemDisplayValues,
  normalizeTypedField,
  previewLineItemPrices,
  type LineItemNumericField,
  type LineItemPriceDraft,
  type LineItemPrices,
} from "./lineItemPricing.js";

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

export type { LineItemNumericField } from "./lineItemPricing.js";

export interface UseEditableLineItemProps {
  item: Partial<LineItem>;
  currency: string;
  /** Called with the new line when saving a new item. */
  onSave?: (input: AddLineItemInput) => void;
  /** Called with the changed fields when saving an existing item. */
  onUpdate?: (input: EditLineItemInput) => void;
  /**
   * Send all four prices, not just the one typed. A version 1 invoice needs
   * them: its reducer checks prices but doesn't derive them.
   */
  sendAllPrices?: boolean;
  onEditingItemChange?: (values: EditingItemOverlay | null) => void;
}

export interface UseEditableLineItemReturn {
  description: string;
  /** The prices that will be saved, as the reducer will price them. */
  calculatedValues: LineItemPrices;
  /** Why the reducer would refuse the typed values, once the user typed. */
  priceError: string | null;
  /** Whether the typed values can be saved. */
  canSave: boolean;
  /** The text each numeric input shows. */
  displayValues: Record<LineItemNumericField, string>;
  /** Decimal places of the invoice currency. */
  currencyPrecision: number;
  handleFieldChange: (field: LineItemNumericField) => (raw: string) => void;
  handleFieldBlur: (field: LineItemNumericField) => () => void;
  handleSave: () => void;
  handleDescriptionChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  isNewItem: boolean;
}

const NO_PRICES: LineItemPrices = {
  quantity: 1,
  taxPercent: 0,
  unitPriceTaxExcl: 0,
  unitPriceTaxIncl: 0,
  totalPriceTaxExcl: 0,
  totalPriceTaxIncl: 0,
};

/**
 * Editing state of one line-item row.
 *
 * The price the user typed into last (unit price, total excl. or total incl.
 * tax) leads. The row sends it with any typed quantity or tax, and the reducer
 * derives the other prices; the row previews them with the model's own
 * function. See `lineItemPricing.ts`.
 */
export function useEditableLineItem({
  item,
  currency,
  onSave,
  onUpdate,
  onEditingItemChange,
  sendAllPrices = false,
}: UseEditableLineItemProps): UseEditableLineItemReturn {
  const [description, setDescription] = useState(item.description ?? "");
  const [draft, setDraft] = useState<LineItemPriceDraft>(EMPTY_PRICE_DRAFT);

  const isNewItem = !item.id;
  const currencyPrecision = getCurrencyPrecision(currency);

  const {
    quantity,
    taxPercent,
    unitPriceTaxExcl,
    unitPriceTaxIncl,
    totalPriceTaxExcl,
    totalPriceTaxIncl,
  } = item;

  const preview = useMemo(
    () =>
      previewLineItemPrices(
        isNewItem
          ? null
          : {
              quantity: quantity ?? 0,
              taxPercent: taxPercent ?? 0,
              unitPriceTaxExcl: unitPriceTaxExcl ?? 0,
              unitPriceTaxIncl: unitPriceTaxIncl ?? 0,
              totalPriceTaxExcl: totalPriceTaxExcl ?? 0,
              totalPriceTaxIncl: totalPriceTaxIncl ?? 0,
            },
        draft,
        currencyPrecision,
      ),
    [
      isNewItem,
      quantity,
      taxPercent,
      unitPriceTaxExcl,
      unitPriceTaxIncl,
      totalPriceTaxExcl,
      totalPriceTaxIncl,
      draft,
      currencyPrecision,
    ],
  );
  const calculatedValues = preview.prices ?? NO_PRICES;
  const hasTyped = Object.keys(draft.typed).length > 0;
  // A new row has no price until one is typed; that isn't worth a message.
  const priceTyped = draft.typed[draft.anchor] !== undefined;
  const priceError =
    hasTyped && (priceTyped || !isNewItem) ? preview.error : null;

  const displayValues = useMemo(
    () =>
      lineItemDisplayValues(
        calculatedValues,
        draft,
        currencyPrecision,
        isNewItem,
      ),
    [calculatedValues, draft, currencyPrecision, isNewItem],
  );

  // Live totals in the parent while an existing item is edited; without a
  // valid preview the parent shows the stored totals.
  const previewTotalExcl = preview.prices?.totalPriceTaxExcl;
  const previewTotalIncl = preview.prices?.totalPriceTaxIncl;
  useEffect(() => {
    if (!onEditingItemChange || !item.id) return;
    onEditingItemChange(
      previewTotalExcl === undefined || previewTotalIncl === undefined
        ? null
        : {
            id: item.id,
            totalPriceTaxExcl: previewTotalExcl,
            totalPriceTaxIncl: previewTotalIncl,
          },
    );
  }, [previewTotalExcl, previewTotalIncl, onEditingItemChange, item.id]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (onEditingItemChange && item.id) {
        onEditingItemChange(null);
      }
    };
  }, [onEditingItemChange, item.id]);

  const handleFieldChange = useCallback(
    (field: LineItemNumericField) => (raw: string) => {
      setDraft((prev) => applyPriceEdit(prev, field, raw));
    },
    [],
  );

  const handleFieldBlur = useCallback(
    (field: LineItemNumericField) => () => {
      setDraft((prev) =>
        normalizeTypedField(prev, field, calculatedValues, currencyPrecision),
      );
    },
    [calculatedValues, currencyPrecision],
  );

  const handleDescriptionChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      setDescription(e.target.value);
    },
    [],
  );

  const handleSave = useCallback(() => {
    if (!preview.prices) return;
    // What the user typed, or the whole priced line for a version 1 invoice.
    const prices = sendAllPrices ? preview.prices : preview.changes;

    if (!item.id) {
      onSave?.({
        id: generateId(),
        currency,
        description,
        quantity: preview.prices.quantity,
        ...prices,
      });
      return;
    }

    const updateInput: EditLineItemInput = { id: item.id, currency };
    if (description !== (item.description ?? "")) {
      updateInput.description = description;
    }
    if (hasTyped) Object.assign(updateInput, prices);
    onUpdate?.(updateInput);
  }, [
    preview,
    sendAllPrices,
    item.id,
    item.description,
    currency,
    description,
    hasTyped,
    onSave,
    onUpdate,
  ]);

  return {
    description,
    calculatedValues,
    priceError,
    canSave: preview.prices !== null,
    displayValues,
    currencyPrecision,
    handleFieldChange,
    handleFieldBlur,
    handleSave,
    handleDescriptionChange,
    isNewItem,
  };
}
