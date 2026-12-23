import React, { useRef, useState } from "react";
import { actions } from "document-models/invoice";
import { generateId } from "document-model";
import type {
  InvoiceAction,
  InvoiceState,
  InvoiceLineItem,
} from "document-models/invoice";
import { findSubgraphUrl, subgraphHeaders } from "../shared/graphql.js";
import {
  currencyDecimals,
  formatDecimal,
  formatMoney,
  httpsUrlOrNull,
  roundMoney,
  roundTo,
} from "./invoiceFormat.js";

interface DirectPaymentResult {
  message?: string;
  response?: {
    invoiceLinks?: {
      pay?: string;
    };
  };
}

interface CreateRequestFinancePaymentResponse {
  data?: {
    Invoice_createRequestFinancePayment?: {
      success: boolean;
      data?: DirectPaymentResult;
      error?: string;
    };
  };
  errors?: Array<{ message: string }>;
}

interface RequestFinanceProps {
  documentId: string;
  docState: InvoiceState;
  dispatch: React.Dispatch<InvoiceAction>;
}

/** One `invoiceItems` entry of a Request Finance invoice; prices in minor units. */
interface RequestFinanceItem {
  currency: string;
  name: string;
  quantity: number;
  unitPrice: number;
}

/**
 * The invoice lines for Request Finance, in minor units (cents), adding up
 * to exactly the invoice total rounded to the currency. Each line total is
 * rounded so their sum matches (largest remainder), then sent as quantity ×
 * whole-cent unit price when it divides evenly, else as one unit of the line
 * total with the quantity and unit price in its name. Rounding each unit
 * price instead (3 × 39.6627 → 3 × 39.66) would request 118.98, not 118.99.
 */
export function requestFinanceItems(
  lineItems: InvoiceLineItem[],
  currency: string,
): RequestFinanceItem[] {
  const factor = 10 ** currencyDecimals(currency);
  const exact = lineItems.map((item) =>
    roundTo(item.quantity * item.unitPriceTaxIncl * factor, 6),
  );
  const minor = exact.map((value) => Math.floor(value));
  const target = roundTo(
    exact.reduce((sum, value) => sum + value, 0),
    0,
  );
  let remaining = target - minor.reduce((sum, value) => sum + value, 0);
  const byRemainder = exact
    .map((value, index) => ({ index, remainder: value - minor[index] }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (const { index } of byRemainder) {
    if (remaining <= 0) break;
    minor[index] += 1;
    remaining -= 1;
  }

  return lineItems.map((item, index) => {
    const lineTotal = minor[index];
    const { quantity } = item;
    if (
      Number.isInteger(quantity) &&
      quantity > 0 &&
      lineTotal % quantity === 0
    ) {
      return {
        currency,
        name: item.description,
        quantity,
        unitPrice: lineTotal / quantity,
      };
    }
    return {
      currency,
      name: `${item.description} (${formatDecimal(quantity, 4)} × ${formatDecimal(item.unitPriceTaxIncl, 4, 2)})`,
      quantity: 1,
      unitPrice: lineTotal,
    };
  });
}

/** The beneficiary's first name and the rest of the name, or `null`. */
function splitBeneficiary(
  beneficiary: string | null | undefined,
): { firstName: string; lastName: string } | null {
  const name = beneficiary?.trim().replace(/\s+/g, " ");
  if (!name) return null;
  const [firstName, ...rest] = name.split(" ");
  return { firstName, lastName: rest.join(" ") };
}

const RequestFinance: React.FC<RequestFinanceProps> = ({
  documentId,
  docState,
  dispatch,
}) => {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invoiceLink, setInvoiceLink] = useState<string | null>(null);
  const [directPaymentStatus, setDirectPaymentStatus] = useState<string | null>(
    null,
  );
  // A reschedule creates another payment request, so it is confirmed first.
  const [confirming, setConfirming] = useState(false);
  // Set synchronously, so a double click cannot send two requests.
  const isProcessingRef = useRef(false);
  const invoiceStatus = docState.status;
  const isReschedule = invoiceStatus !== "ACCEPTED";

  // Function to call the createDirectPayment mutation
  const createDirectPayment = async (
    paymentData: Record<string, unknown>,
  ): Promise<DirectPaymentResult | undefined> => {
    const url = await findSubgraphUrl("invoice-addon", documentId);
    const response = await fetch(url, {
      method: "POST",
      headers: await subgraphHeaders(),
      body: JSON.stringify({
        query: `
          mutation Invoice_createRequestFinancePayment($paymentData: JSONObject!) {
            Invoice_createRequestFinancePayment(paymentData: $paymentData) {
              success
              data
              error
            }
          }
        `,
        variables: {
          paymentData,
        },
      }),
    });

    let result: CreateRequestFinancePaymentResponse = {};
    try {
      result = (await response.json()) as CreateRequestFinancePaymentResponse;
    } catch {
      result = {};
    }

    if (result.errors?.length) {
      throw new Error(result.errors[0].message);
    }
    if (!response.ok) {
      throw new Error(`The payment service returned HTTP ${response.status}`);
    }
    const payload = result.data?.Invoice_createRequestFinancePayment;
    if (payload?.success) {
      return payload.data;
    }
    throw new Error(payload?.error || "Unknown error");
  };

  const handleRequestFinance = async () => {
    if (isProcessingRef.current) return;
    setConfirming(false);
    setError(null);
    setInvoiceLink(null);
    setDirectPaymentStatus(null);

    const bank = docState.issuer.paymentRouting?.bank;
    if (!bank) {
      setError("Missing bank payment routing details");
      return;
    }
    const beneficiary = splitBeneficiary(bank.beneficiary);
    if (!beneficiary) {
      setError(
        "Add the beneficiary's name to the issuer's bank details before scheduling the payment.",
      );
      return;
    }
    if (!(roundMoney(docState.totalPriceTaxIncl, docState.currency) > 0)) {
      setError(
        "The invoice total must be greater than zero to schedule a payment.",
      );
      return;
    }

    isProcessingRef.current = true;
    setIsLoading(true);

    const bankDetails: {
      currency: string;
      accountNumber: string;
      country: string;
      bankName: string;
      firstName: string;
      lastName: string;
      bicSwift: string | null | undefined;
      routingNumber?: string;
    } = {
      currency: docState.currency,
      accountNumber: bank.accountNum,
      country: bank.address.country?.toUpperCase() ?? "",
      bankName: bank.name,
      firstName: beneficiary.firstName,
      lastName: beneficiary.lastName,
      bicSwift: bank.BIC || bank.SWIFT,
    };
    if (bank.ABA && bank.ABA.trim() !== "") {
      bankDetails.routingNumber = bank.ABA;
    }

    try {
      const invoiceData = {
        meta: {
          format: "rnf_generic",
          version: "0.0.3",
        },
        creationDate: docState.dateIssued,
        invoiceItems: requestFinanceItems(
          docState.lineItems,
          bankDetails.currency,
        ),
        invoiceNumber: docState.invoiceNo,
        buyerInfo: {
          email: docState.payer.contactInfo?.email ?? "",
          firstName: docState.payer.name ?? "",
          businessName: docState.payer.name ?? "",
          address: {
            country: docState.payer.address?.country ?? "",
            city: docState.payer.address?.city ?? "",
            streetAddress: docState.payer.address?.streetAddress ?? "",
            extendedAddress: docState.payer.address?.extendedAddress ?? "",
            postalCode: docState.payer.address?.postalCode ?? "",
            region: docState.payer.address?.stateProvince || "",
          },
        },
        sellerInfo: {
          email: docState.issuer.contactInfo?.email ?? "",
          firstName: docState.issuer.name ?? "",
          lastName: "",
          address: {
            country: docState.issuer.address?.country ?? "",
            city: docState.issuer.address?.city ?? "",
            streetAddress: docState.issuer.address?.streetAddress ?? "",
            extendedAddress: docState.issuer.address?.extendedAddress ?? "",
            postalCode: docState.issuer.address?.postalCode ?? "",
            region: docState.issuer.address?.stateProvince || "",
          },
        },
        paymentOptions: [
          {
            type: "bank-account",
            value: {
              currency: bankDetails.currency,
              paymentInformation: {
                bankAccountDetails: {
                  ...bankDetails,
                },
              },
            },
          },
        ],
      };

      const directPaymentResult = await createDirectPayment(invoiceData);
      // Only an https link is stored and shown as the place to pay.
      const payLink = httpsUrlOrNull(
        directPaymentResult?.response?.invoiceLinks?.pay,
      );

      // Process the response
      if (payLink) {
        setInvoiceLink(payLink);
        if (invoiceStatus === "ACCEPTED") {
          dispatch(
            actions.schedulePayment({
              id: generateId(),
              processorRef: payLink,
            }),
          );
        } else {
          dispatch(
            actions.addPayment({
              id: generateId(),
              processorRef: payLink,
              confirmed: false,
            }),
          );
        }
        setDirectPaymentStatus("Direct payment created successfully");
      } else {
        setError(
          "Request Finance accepted the request but returned no valid payment link.",
        );
      }
    } catch (err: unknown) {
      console.error("Error creating direct payment:", err);
      const errorMessage =
        err instanceof Error ? err.message : "An error occurred";

      setError(`Error creating direct payment: ${errorMessage}`);
      dispatch(
        actions.addPayment({
          id: generateId(),
          processorRef: "",
          confirmed: false,
          issue: errorMessage,
        }),
      );
    } finally {
      setIsLoading(false);
      isProcessingRef.current = false;
    }
  };

  const linkText = "Request Finance [>]";
  const safeInvoiceLink = httpsUrlOrNull(invoiceLink);
  const lastPayment = docState.payments.at(-1);
  const lastPaymentLink = httpsUrlOrNull(lastPayment?.processorRef);
  const actionLabel = isReschedule
    ? "Reschedule Payment in Request Finance"
    : "Schedule Payment in Request Finance";

  return (
    <div className="space-y-3">
      {!confirming && (
        <button
          type="button"
          className="bg-primary text-primary-foreground px-4 py-2 rounded-md hover:bg-primary/90 disabled:opacity-50"
          onClick={() => {
            if (isReschedule) {
              setError(null);
              setConfirming(true);
            } else {
              void handleRequestFinance();
            }
          }}
          disabled={isLoading}
        >
          {isLoading ? "Processing..." : actionLabel}
        </button>
      )}

      {confirming && (
        <div
          role="group"
          aria-label="Confirm the new payment request"
          className="border border-border bg-muted p-4 rounded-md space-y-3 text-foreground"
        >
          <p className="font-medium">
            Create another Request Finance payment request for{" "}
            {formatMoney(docState.totalPriceTaxIncl, docState.currency)}{" "}
            {docState.currency}?
          </p>
          <p className="text-sm text-destructive">
            The earlier payment link stays payable. Cancel it in Request
            Finance, or the invoice can be paid twice.
          </p>
          <div className="flex gap-3">
            <button
              type="button"
              className="bg-primary text-primary-foreground px-4 py-2 rounded-md hover:bg-primary/90 disabled:opacity-50"
              onClick={() => void handleRequestFinance()}
              disabled={isLoading}
            >
              Confirm and reschedule
            </button>
            <button
              type="button"
              className="px-4 py-2 rounded-md border border-border bg-background hover:bg-accent"
              onClick={() => setConfirming(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="text-destructive bg-destructive/15 p-3 rounded-md"
        >
          {error}
        </div>
      )}

      {directPaymentStatus && (
        <div className="direct-payment-status">
          <p className="text-foreground">{directPaymentStatus}</p>
        </div>
      )}

      {safeInvoiceLink && (
        <a
          href={safeInvoiceLink}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary hover:text-primary/80 underline block w-full"
        >
          {linkText}
        </a>
      )}
      {!invoiceLink &&
        !error &&
        invoiceStatus === "PAYMENTSCHEDULED" &&
        lastPayment && (
          <>
            {lastPayment.issue ? (
              <div className="mt-4">
                <p className="text-destructive font-medium">
                  Issue: {lastPayment.issue}
                </p>
              </div>
            ) : lastPaymentLink ? (
              <div className="mt-4">
                <a
                  className="text-primary hover:text-primary/80 underline block w-full"
                  href={lastPaymentLink}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {linkText}
                </a>
              </div>
            ) : null}
          </>
        )}
    </div>
  );
};

export default RequestFinance;
