/**
 * How version 2 prices a line item. The reducers store what this computes, and
 * an editor can call it to preview what will be stored, so the relations
 * between quantity, tax rate and the four prices live in one place.
 *
 * A line is priced from its quantity, its tax rate and one price, the anchor.
 * The anchor keeps the value it was given; the other three follow from it:
 *
 *   unitPriceTaxIncl  = unitPriceTaxExcl × (1 + taxPercent / 100)
 *   totalPriceTaxExcl = quantity × unitPriceTaxExcl
 *   totalPriceTaxIncl = quantity × unitPriceTaxIncl
 */

/** The four prices, in the order that picks the anchor when several are given. */
export const LINE_ITEM_PRICE_FIELDS = [
  "unitPriceTaxExcl",
  "totalPriceTaxExcl",
  "unitPriceTaxIncl",
  "totalPriceTaxIncl",
] as const;

export type LineItemPriceField = (typeof LINE_ITEM_PRICE_FIELDS)[number];

export interface LineItemPrices {
  readonly quantity: number;
  readonly taxPercent: number;
  readonly unitPriceTaxExcl: number;
  readonly unitPriceTaxIncl: number;
  readonly totalPriceTaxExcl: number;
  readonly totalPriceTaxIncl: number;
}

/** What a caller sends: any of the numbers, each optional. */
export type LineItemPriceInput = {
  readonly [K in keyof LineItemPrices]?: number | null;
};

export type LineItemPricing =
  | { readonly ok: true; readonly prices: LineItemPrices }
  | {
      readonly ok: false;
      /** `invalid`: a number is missing or unusable; `conflict`: given prices disagree. */
      readonly reason: "invalid" | "conflict";
      readonly message: string;
    };

/**
 * How far a second given price may sit from the one derived from the anchor:
 * 0.00001, as in version 1, or one part in a billion of a larger amount. It
 * absorbs float rounding, not prices that were rounded before they were sent.
 */
export const LINE_ITEM_PRICE_TOLERANCE = 0.00001;
const RELATIVE_TOLERANCE = 1e-9;

/** Drops float noise past 15 significant digits: 50 × 1.19 is 59.5, not 59.49999999999999. */
function clean(value: number): number {
  return Number(value.toPrecision(15));
}

function isTotal(field: LineItemPriceField): boolean {
  return field === "totalPriceTaxExcl" || field === "totalPriceTaxIncl";
}

/**
 * Every price of a line, from its quantity, tax rate and anchor. The anchor
 * keeps `value` exactly. A total anchor needs a quantity other than 0.
 */
export function deriveLineItemPrices(
  quantity: number,
  taxPercent: number,
  anchor: LineItemPriceField,
  value: number,
): LineItemPrices {
  const factor = 1 + taxPercent / 100;
  let unitExcl: number;
  let unitIncl: number;
  let totalExcl: number;
  let totalIncl: number;
  switch (anchor) {
    case "unitPriceTaxExcl":
      unitExcl = value;
      unitIncl = clean(value * factor);
      totalExcl = clean(quantity * value);
      totalIncl = clean(quantity * value * factor);
      break;
    case "unitPriceTaxIncl":
      unitIncl = value;
      unitExcl = clean(value / factor);
      totalExcl = clean((quantity * value) / factor);
      totalIncl = clean(quantity * value);
      break;
    case "totalPriceTaxExcl":
      totalExcl = value;
      totalIncl = clean(value * factor);
      unitExcl = clean(value / quantity);
      unitIncl = clean((value * factor) / quantity);
      break;
    case "totalPriceTaxIncl":
      totalIncl = value;
      totalExcl = clean(value / factor);
      unitIncl = clean(value / quantity);
      unitExcl = clean(value / factor / quantity);
      break;
  }
  return {
    quantity,
    taxPercent,
    unitPriceTaxExcl: unitExcl,
    unitPriceTaxIncl: unitIncl,
    totalPriceTaxExcl: totalExcl,
    totalPriceTaxIncl: totalIncl,
  };
}

function agrees(given: number, derived: number): boolean {
  return (
    Math.abs(given - derived) <=
    Math.max(LINE_ITEM_PRICE_TOLERANCE, RELATIVE_TOLERANCE * Math.abs(derived))
  );
}

function invalid(message: string): LineItemPricing {
  return { ok: false, reason: "invalid", message };
}

/**
 * Prices a line from what a caller sent, on top of what is stored.
 *
 * - `quantity` and `taxPercent` fall back to the stored values; a new line
 *   needs a quantity, and its tax rate defaults to 0.
 * - The anchor is the price that was sent. When several were sent, the first in
 *   {@link LINE_ITEM_PRICE_FIELDS} is the anchor and the others must agree with
 *   what it derives. When none was sent, a stored line keeps its unit price
 *   excluding tax; a new line is refused.
 *
 * @param stored The line as stored, or `null` for a new line.
 */
export function resolveLineItemPrices(
  stored: LineItemPrices | null,
  input: LineItemPriceInput,
): LineItemPricing {
  const quantity = input.quantity ?? stored?.quantity;
  const taxPercent = input.taxPercent ?? stored?.taxPercent ?? 0;
  if (quantity === undefined) return invalid("Give the quantity.");
  if (!Number.isFinite(quantity)) {
    return invalid("Quantity must be a finite number.");
  }
  if (!Number.isFinite(taxPercent) || taxPercent < 0) {
    return invalid("Tax percent must be a finite number of 0 or more.");
  }

  const given = LINE_ITEM_PRICE_FIELDS.filter((field) => input[field] != null);
  for (const field of given) {
    if (!Number.isFinite(input[field])) {
      return invalid(`${field} must be a finite number.`);
    }
  }

  let anchor: LineItemPriceField;
  let value: number;
  if (given.length > 0) {
    anchor = given[0];
    value = input[anchor] ?? 0;
  } else if (stored) {
    anchor = "unitPriceTaxExcl";
    value = stored.unitPriceTaxExcl;
  } else {
    return invalid(
      `Give one price: ${LINE_ITEM_PRICE_FIELDS.join(", ")}. The others are derived from it.`,
    );
  }
  if (isTotal(anchor) && quantity === 0) {
    return invalid(
      `Quantity can't be 0 when the price given is ${anchor}: the unit price would be undefined.`,
    );
  }

  const prices = deriveLineItemPrices(quantity, taxPercent, anchor, value);
  for (const field of given.slice(1)) {
    const sent = input[field] ?? 0;
    if (!agrees(sent, prices[field])) {
      return {
        ok: false,
        reason: "conflict",
        message: `${field} ${sent} doesn't match ${anchor} ${value} at quantity ${quantity} and ${taxPercent}% tax, which gives ${prices[field]}. Send one price and the reducer derives the others.`,
      };
    }
  }
  return { ok: true, prices };
}

/** Whether an edit sends a number that reprices the line. */
export function changesLineItemPrice(input: LineItemPriceInput): boolean {
  return (
    input.quantity != null ||
    input.taxPercent != null ||
    LINE_ITEM_PRICE_FIELDS.some((field) => input[field] != null)
  );
}

/** The invoice totals: the sums of the line totals. */
export function sumLineTotals(
  lines: readonly Pick<
    LineItemPrices,
    "totalPriceTaxExcl" | "totalPriceTaxIncl"
  >[],
): { totalPriceTaxExcl: number; totalPriceTaxIncl: number } {
  let excl = 0;
  let incl = 0;
  for (const line of lines) {
    excl += line.totalPriceTaxExcl;
    incl += line.totalPriceTaxIncl;
  }
  return { totalPriceTaxExcl: clean(excl), totalPriceTaxIncl: clean(incl) };
}
