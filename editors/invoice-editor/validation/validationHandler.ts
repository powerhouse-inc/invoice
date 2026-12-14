import {
  type ValidationResult,
  type ValidationContext,
  validateField,
} from "./validationManager.js";
import { isValidIBAN } from "./validationRules.js";
import type { InvoiceState, Status } from "document-models/invoice";

/** The result of each validated field; `null` where no rule applies. */
export type InvoiceValidations = {
  invoice: ValidationResult | null;
  wallet: ValidationResult | null;
  currency: ValidationResult | null;
  iban: ValidationResult | null;
  bic: ValidationResult | null;
  bankName: ValidationResult | null;
  streetAddress: ValidationResult | null;
  city: ValidationResult | null;
  postalCode: ValidationResult | null;
  payerEmail: ValidationResult | null;
  lineItem: ValidationResult | null;
  mainCountry: ValidationResult | null;
  bankCountry: ValidationResult | null;
  routingNumber: ValidationResult | null;
  accountNumber: ValidationResult | null;
  chain: ValidationResult | null;
};

export const NO_VALIDATIONS: InvoiceValidations = {
  invoice: null,
  wallet: null,
  currency: null,
  iban: null,
  bic: null,
  bankName: null,
  streetAddress: null,
  city: null,
  postalCode: null,
  payerEmail: null,
  lineItem: null,
  mainCountry: null,
  bankCountry: null,
  routingNumber: null,
  accountNumber: null,
  chain: null,
};

export interface StatusValidation {
  /** Each field's result, for the warnings next to the inputs. */
  readonly fields: InvoiceValidations;
  /** Every failed check, including those with no input of their own. */
  readonly failures: readonly ValidationResult[];
}

const IBAN_CURRENCIES = ["EUR", "GBP", "DKK"];

/**
 * Checks `state` before a move to `newStatus`. Only issuing (from DRAFT or
 * REJECTED) and scheduling a payment are checked; any other status passes.
 * Pure, so the editor can recompute it from the latest state and the
 * warnings clear as soon as a field is fixed.
 */
export function validateInvoiceForStatus(
  newStatus: Status,
  state: InvoiceState,
  isFiatCurrency: (currency: string) => boolean,
): StatusValidation {
  if (newStatus !== "PAYMENTSCHEDULED" && newStatus !== "ISSUED") {
    return { fields: NO_VALIDATIONS, failures: [] };
  }
  const context: ValidationContext = {
    currency: state.currency,
    currentStatus: state.status,
    targetStatus: "ISSUED",
  };
  const bank = state.issuer.paymentRouting?.bank;
  const wallet = state.issuer.paymentRouting?.wallet;
  const fiat = isFiatCurrency(state.currency);
  const usesIban = IBAN_CURRENCIES.includes(state.currency);
  // A USD payment to an IBAN account needs no routing number.
  const usdIbanPayment =
    isValidIBAN(bank?.accountNum ?? "") && state.currency === "USD";
  const accountNum = validateField("accountNum", bank?.accountNum, context);

  const fields: InvoiceValidations = {
    invoice: validateField("invoiceNo", state.invoiceNo, context),
    wallet: fiat
      ? null
      : validateField("address", wallet?.address ?? "", context),
    chain: validateField(
      "walletChain",
      wallet?.chainName || wallet?.chainId || "",
      context,
    ),
    currency: validateField("currency", state.currency, context),
    mainCountry: validateField(
      "mainCountry",
      state.issuer.country ?? "",
      context,
    ),
    bankCountry: validateField(
      "bankCountry",
      bank?.address.country ?? "",
      context,
    ),
    // IBAN or plain account number, depending on the currency, so the same
    // field is never reported twice.
    iban: usesIban ? accountNum : null,
    accountNumber: usesIban ? null : accountNum,
    bic: validateField("bicNumber", bank?.BIC || bank?.SWIFT, context),
    routingNumber: usdIbanPayment
      ? null
      : validateField("routingNumber", bank?.ABA, context),
    bankName: validateField("bankName", bank?.name, context),
    streetAddress: validateField(
      "streetAddress",
      state.issuer.address?.streetAddress,
      context,
    ),
    city: validateField("city", state.issuer.address?.city, context),
    postalCode: validateField(
      "postalCode",
      state.issuer.address?.postalCode,
      context,
    ),
    payerEmail: validateField("email", state.payer.contactInfo?.email, context),
    lineItem: validateField("lineItem", state.lineItems, context),
  };

  const failures = Object.values(fields).filter(
    (result): result is ValidationResult => !!result && !result.isValid,
  );

  if (newStatus === "PAYMENTSCHEDULED" && !fiat && wallet?.chainName === "") {
    failures.push({
      message: "Select currency and chain before accepting invoice",
      severity: "warning",
      isValid: false,
    });
  }

  return { fields, failures };
}

/**
 * One toast for a failed check: the failure's own message when there is one,
 * otherwise a count. Line items have no input to mark, so their message is
 * always spelled out.
 */
export function summarizeFailures(
  failures: readonly ValidationResult[],
  lineItem: ValidationResult | null,
): { message: string; type: "error" | "warning" } {
  const type = failures.some((f) => f.severity === "error")
    ? "error"
    : "warning";
  if (failures.length === 1) return { message: failures[0].message, type };
  const count = `${failures.length} fields need attention`;
  return {
    message:
      lineItem && !lineItem.isValid
        ? `${count}. ${lineItem.message}`
        : `${count}.`,
    type,
  };
}
