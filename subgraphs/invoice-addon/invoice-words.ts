/** Amounts as people read them. */
import { formatMoney } from "../../editors/invoice-editor/invoiceFormat.js";
import type { ReadableInvoice } from "./readable.js";

export const money = (value: number, currency: string) =>
  currency
    ? `${formatMoney(value, currency)} ${currency}`
    : `${formatMoney(value, "")} (no currency given)`;

/** A total over lines of two currencies means nothing. */
export const isMixed = ({ currency, lineItems }: ReadableInvoice) =>
  lineItems.some((line) => line.currency !== "" && line.currency !== currency);
