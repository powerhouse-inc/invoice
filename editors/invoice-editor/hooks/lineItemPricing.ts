/**
 * The line-item row's input handling: what the user typed, which price leads,
 * and what each input shows.
 *
 * The price arithmetic is not here. The reducer prices a line (version 2 of
 * the model, `document-models/invoice/v2/pricing.ts`), and the preview below
 * calls the same function, so the row shows what will be stored and the editor
 * sends only what the user typed: quantity, tax and the one price that leads.
 */
import {
  type LineItemPrices,
  resolveLineItemPrices,
} from "document-models/invoice";

export type { LineItemPrices } from "document-models/invoice";

/** The price fields a user can type into, and so anchor the calculation. */
export type PriceAnchor =
  | "unitPriceTaxExcl"
  | "totalPriceTaxExcl"
  | "totalPriceTaxIncl";

/** Every numeric field the line-item row lets the user type into. */
export type LineItemNumericField = "quantity" | "taxPercent" | PriceAnchor;

/** What the user has typed while editing a row, and which price leads. */
export type LineItemPriceDraft = {
  readonly anchor: PriceAnchor;
  /** Raw text per field, only for the fields the user has typed into. */
  readonly typed: Readonly<Partial<Record<LineItemNumericField, string>>>;
};

export const DEFAULT_PRICE_ANCHOR: PriceAnchor = "unitPriceTaxExcl";

export const EMPTY_PRICE_DRAFT: LineItemPriceDraft = {
  anchor: DEFAULT_PRICE_ANCHOR,
  typed: {},
};

/** Decimal places a quantity is kept to. */
export const QUANTITY_PRECISION = 2;

/** Decimal places a tax percentage may be typed with. */
export const TAX_PERCENT_PRECISION = 4;

export function isPriceAnchor(
  field: LineItemNumericField,
): field is PriceAnchor {
  return (
    field === "unitPriceTaxExcl" ||
    field === "totalPriceTaxExcl" ||
    field === "totalPriceTaxIncl"
  );
}

/** Rounds to `precision` decimal places. */
export function roundTo(value: number, precision: number): number {
  const factor = 10 ** precision;
  return Math.round(value * factor) / factor;
}

/**
 * Parses typed text (commas allowed as thousands separators) rounded to
 * `precision` decimals, or `null` when it is not a number yet: "", "-", ".".
 */
export function parseTypedNumber(
  raw: string,
  precision: number,
): number | null {
  const cleaned = raw.replace(/,/g, "").trim();
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? roundTo(value, precision) : null;
}

/** A number as an input shows it: at most `precision` decimals, no trailing zeros. */
export function formatEditableNumber(value: number, precision: number): string {
  const rounded = roundTo(value, precision);
  return Object.is(rounded, -0) ? "0" : String(rounded);
}

/** Which keystrokes a field accepts: a sign, digits and up to `decimals` decimals. */
export function isAllowedNumberText(
  raw: string,
  decimals: number,
  allowNegative = true,
): boolean {
  const sign = allowNegative ? "-?" : "";
  const fraction = decimals > 0 ? `(\\.\\d{0,${decimals}})?` : "";
  return new RegExp(`^${sign}\\d*${fraction}$`).test(raw.replace(/,/g, ""));
}

/** Tax % accepts 0–100 with up to TAX_PERCENT_PRECISION decimals. */
export function isAllowedTaxText(raw: string): boolean {
  if (!isAllowedNumberText(raw, TAX_PERCENT_PRECISION, false)) return false;
  const value = parseTypedNumber(raw, TAX_PERCENT_PRECISION);
  return value === null || value <= 100;
}

/** Records a keystroke: a price field becomes the anchor. */
export function applyPriceEdit(
  draft: LineItemPriceDraft,
  field: LineItemNumericField,
  raw: string,
): LineItemPriceDraft {
  return {
    anchor: isPriceAnchor(field) ? field : draft.anchor,
    typed: { ...draft.typed, [field]: raw },
  };
}

/** Decimal places each field is typed and stored with. */
export function fieldPrecision(
  field: LineItemNumericField,
  currencyPrecision: number,
): number {
  if (field === "quantity") return QUANTITY_PRECISION;
  if (field === "taxPercent") return TAX_PERCENT_PRECISION;
  return currencyPrecision;
}

/** The numbers the editor sends for a line: the ones the user typed. */
export type LineItemPriceChanges = Partial<
  Record<keyof LineItemPrices, number>
>;

export interface LineItemPreview {
  /** What the editor sends: quantity, tax and the leading price, as typed. */
  readonly changes: LineItemPriceChanges;
  /** What the reducer will store, or `null` when it would refuse `changes`. */
  readonly prices: LineItemPrices | null;
  /** The reducer's reason for refusing, when it would. */
  readonly error: string | null;
}

/**
 * Previews a row: the fields the user typed, priced by the model the way the
 * reducer will price them. Untyped fields keep the stored values; a new row
 * starts at quantity 1. An emptied quantity counts as 1.
 */
export function previewLineItemPrices(
  stored: LineItemPrices | null,
  draft: LineItemPriceDraft,
  currencyPrecision: number,
): LineItemPreview {
  const typedValue = (
    field: LineItemNumericField,
  ): number | null | undefined => {
    const raw = draft.typed[field];
    return raw === undefined
      ? undefined
      : parseTypedNumber(raw, fieldPrecision(field, currencyPrecision));
  };

  const changes: LineItemPriceChanges = {};
  const quantity = typedValue("quantity");
  if (quantity !== undefined) changes.quantity = quantity ?? 1;
  else if (!stored) changes.quantity = 1;
  const taxPercent = typedValue("taxPercent");
  if (taxPercent !== undefined) changes.taxPercent = taxPercent ?? 0;
  const anchor = typedValue(draft.anchor);
  if (anchor != null) changes[draft.anchor] = anchor;

  const pricing = resolveLineItemPrices(stored, changes);
  return pricing.ok
    ? { changes, prices: pricing.prices, error: null }
    : { changes, prices: null, error: pricing.message };
}

/**
 * The text each input shows: the user's own text in quantity, tax and the
 * anchor, the derived value (rounded for display only) everywhere else. A new
 * row shows empty price fields until a price is typed.
 */
export function lineItemDisplayValues(
  prices: LineItemPrices,
  draft: LineItemPriceDraft,
  currencyPrecision: number,
  isNewItem: boolean,
): Record<LineItemNumericField, string> {
  const show = (field: LineItemNumericField): string => {
    const raw = draft.typed[field];
    if (
      raw !== undefined &&
      (!isPriceAnchor(field) || field === draft.anchor)
    ) {
      return raw;
    }
    if (isNewItem && field !== "quantity") {
      const anchorTyped = draft.typed[draft.anchor];
      if (field === "taxPercent" || !anchorTyped) return "";
    }
    return formatEditableNumber(
      prices[field],
      fieldPrecision(field, currencyPrecision),
    );
  };

  return {
    quantity: show("quantity"),
    taxPercent: show("taxPercent"),
    unitPriceTaxExcl: show("unitPriceTaxExcl"),
    totalPriceTaxExcl: show("totalPriceTaxExcl"),
    totalPriceTaxIncl: show("totalPriceTaxIncl"),
  };
}

/**
 * On blur, replaces a typed field's text with the value it stands for, so the
 * input shows what will be saved ("" quantity → "1", "5." → "5").
 */
export function normalizeTypedField(
  draft: LineItemPriceDraft,
  field: LineItemNumericField,
  prices: LineItemPrices,
  currencyPrecision: number,
): LineItemPriceDraft {
  const raw = draft.typed[field];
  if (raw === undefined) return draft;
  if (isPriceAnchor(field) && field !== draft.anchor) return draft;
  const precision = fieldPrecision(field, currencyPrecision);
  const parsed = parseTypedNumber(raw, precision);
  const normalized =
    field === "quantity"
      ? formatEditableNumber(prices.quantity, precision)
      : parsed === null
        ? ""
        : formatEditableNumber(parsed, precision);
  if (normalized === raw) return draft;
  return { ...draft, typed: { ...draft.typed, [field]: normalized } };
}
