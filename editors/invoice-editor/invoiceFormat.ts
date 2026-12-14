/**
 * Money, date and line-price helpers shared by the invoice documents (PDF,
 * UBL), the PDF import and the payment requests, so they all round and format
 * an invoice the same way.
 */
import { deriveLineItemPrices } from "document-models/invoice";
import { getCurrencyPrecision, isFiatCurrency } from "./utils/utils.js";

/**
 * Rounds half away from zero to `decimals` places. The value is first cut to
 * 15 significant digits, so binary noise does not decide the rounding
 * (`1.005` → `1.01`, `118.98810000000002` → `118.99`).
 */
export function roundTo(value: number, decimals: number): number {
  if (!Number.isFinite(value)) return 0;
  const sign = value < 0 ? -1 : 1;
  const magnitude = Number(Math.abs(value).toPrecision(15));
  const digits = String(magnitude);
  const scaled = digits.includes("e")
    ? Math.round(magnitude * 10 ** decimals)
    : Math.round(Number(`${digits}e${decimals}`));
  const rounded = sign * Number(`${scaled}e-${decimals}`);
  return rounded === 0 ? 0 : rounded;
}

function isIsoCurrency(code: string): boolean {
  try {
    return Intl.supportedValuesOf("currency").includes(code);
  } catch {
    return isFiatCurrency(code);
  }
}

/**
 * The decimals an amount in `currency` is rounded to: the ISO 4217 minor
 * units for a fiat currency (2 for USD and EUR, 0 for JPY), else the editor's
 * precision for the token (`getCurrencyPrecision`).
 */
export function currencyDecimals(currency: string): number {
  const code = currency.trim().toUpperCase();
  if (isIsoCurrency(code)) {
    try {
      return (
        new Intl.NumberFormat("en-US", {
          style: "currency",
          currency: code,
        }).resolvedOptions().maximumFractionDigits ?? 2
      );
    } catch {
      return 2;
    }
  }
  return getCurrencyPrecision(code);
}

/** `value` rounded to the precision of `currency`. */
export function roundMoney(value: number, currency: string): number {
  return roundTo(value, currencyDecimals(currency));
}

/**
 * `value` in en-US notation, rounded to the precision of `currency`: at
 * least two decimals (fewer if the currency has fewer), at most the
 * currency's precision ("1,234.50", "118.9881" for a 6-decimal token).
 */
export function formatMoney(value: number, currency: string): string {
  const decimals = currencyDecimals(currency);
  return roundTo(value, decimals).toLocaleString("en-US", {
    minimumFractionDigits: Math.min(2, decimals),
    maximumFractionDigits: decimals,
  });
}

/**
 * A plain decimal (no grouping) with at least `minDecimals` and at most
 * `maxDecimals` decimals, for machine-readable output such as UBL.
 */
export function formatDecimal(
  value: number,
  maxDecimals: number,
  minDecimals = 0,
): string {
  const fixed = roundTo(value, maxDecimals).toFixed(maxDecimals);
  if (maxDecimals <= minDecimals) return fixed;
  const [whole, fraction = ""] = fixed.split(".");
  let kept = fraction;
  while (kept.length > minDecimals && kept.endsWith("0")) {
    kept = kept.slice(0, -1);
  }
  return kept ? `${whole}.${kept}` : whole;
}

/**
 * The calendar date (YYYY-MM-DD) of a stored invoice date. Dates are stored
 * as a date or as UTC midnight (`2025-03-01T00:00:00.000Z`), so the date part
 * is read as written and never shifted into the viewer's time zone.
 */
export function calendarDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (match) return `${match[1]}-${match[2]}-${match[3]}`;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10);
}

const MONTHS = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MAY",
  "JUN",
  "JUL",
  "AUG",
  "SEP",
  "OCT",
  "NOV",
  "DEC",
];

/** A stored invoice date as `01/MAR/2025` (fixed English month), or "". */
export function formatInvoiceDate(value: string | null | undefined): string {
  const date = calendarDate(value);
  if (!date) return "";
  const [year, month, day] = date.split("-");
  return `${day}/${MONTHS[Number(month) - 1] ?? month}/${year}`;
}

/** The prices of a line item that the reducer derives from its inputs. */
export interface DerivedLinePrices {
  unitPriceTaxIncl: number;
  totalPriceTaxExcl: number;
  totalPriceTaxIncl: number;
}

/**
 * The tax-inclusive unit price and the line totals of a line item with this
 * quantity, net unit price and tax rate, priced by the model the way its
 * reducer prices a line.
 */
export function deriveLinePrices(
  quantity: number,
  unitPriceTaxExcl: number,
  taxPercent: number,
): DerivedLinePrices {
  const prices = deriveLineItemPrices(
    quantity,
    taxPercent,
    "unitPriceTaxExcl",
    unitPriceTaxExcl,
  );
  return {
    unitPriceTaxIncl: prices.unitPriceTaxIncl,
    totalPriceTaxExcl: prices.totalPriceTaxExcl,
    totalPriceTaxIncl: prices.totalPriceTaxIncl,
  };
}

/**
 * The URL when it is an absolute `https:` URL, else `null`. Links built from
 * document or server data go through this before they are rendered.
 */
export function httpsUrlOrNull(
  value: string | null | undefined,
): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}
