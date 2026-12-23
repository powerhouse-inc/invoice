import React, { useState } from "react";
import { actions } from "document-models/invoice";
import { generateId } from "document-model";
import type { InvoiceAction, InvoiceState } from "document-models/invoice";
import { findSubgraphUrl, subgraphHeaders } from "../shared/graphql.js";
import { formatMoney, httpsUrlOrNull, roundMoney } from "./invoiceFormat.js";

interface InvoiceToGnosisProps {
  documentId: string;
  docState: InvoiceState;
  dispatch: React.Dispatch<InvoiceAction>;
}

/** Token contracts per chain (keys upper case). */
const TOKEN_ADDRESSES: Partial<
  Record<string, Partial<Record<string, string>>>
> = {
  BASE: {
    USDC: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    USDS: "0x820C137fa70C8691f0e44Dc420a5e53c168921Dc",
    DAI: "0x50c5725949A6F0c72E6C4a641F24049A917DB0Cb",
    EURC: "0x60a3E35Cc302bFA44Cb288Bc5a4F316Fdb1adb42",
    EURE: "0xbf6e2966A9C3D99C9E4D069E04f7Bdb9C8aa762C",
    // Add more tokens as needed
  },
  ETHEREUM: {
    USDC: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
    USDS: "0xdC035D45d973E3EC169d2276DDab16f1e407384F",
    DAI: "0x6B175474E89094C44Da98b954EedeAC495271d0F",
    EURC: "0x1aBaEA1f7C830bD89Acc67eC4af516284b1bC33c",
    EURE: "0x39b8B6385416f4cA36a20319F70D28621895279D",
    // Add more tokens as needed
  },
  "ARBITRUM ONE": {
    USDC: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831",
    USDS: "0x6491c05A82219b8D1479057361ff1654749b876b",
    DAI: "0xDA10009cBd5D07dd0CeCc66161FC93D7c9000da1",
    EURE: "0x0c06cCF38114ddfc35e07427B9424adcca9F44F8",
    // Add more tokens as needed
  },
  // Add more networks as needed
};

const SIX_DECIMALS_TOKENS = ["EURC", "USDC"];

/** The chain prefix of a Safe app URL, by lower-case chain name. */
const SAFE_CHAIN_PREFIXES: Partial<Record<string, string>> = {
  base: "base",
  ethereum: "eth",
  "arbitrum one": "arb",
};

function isEvmAddress(value: string | null | undefined): value is string {
  return typeof value === "string" && /^0x[0-9a-fA-F]{40}$/.test(value);
}

function getTokenAddress(
  chainName: string,
  symbol: string,
): string | undefined {
  return TOKEN_ADDRESSES[chainName.trim().toUpperCase()]?.[
    symbol.trim().toUpperCase()
  ];
}

/** The Safe app's transaction queue of `safeAddress`, or `null`. */
function safeQueueUrl(chainName: string, safeAddress: string | null) {
  const prefix = SAFE_CHAIN_PREFIXES[chainName.trim().toLowerCase()];
  if (!prefix || !isEvmAddress(safeAddress)) return null;
  return httpsUrlOrNull(
    `https://app.safe.global/transactions/queue?safe=${prefix}:${safeAddress}`,
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** The `data` of the payment mutation: an object, or JSON text of one. */
function readPaymentData(data: unknown): Record<string, unknown> {
  if (typeof data === "string") {
    const parsed: unknown = JSON.parse(data);
    return isRecord(parsed) ? parsed : {};
  }
  return isRecord(data) ? data : {};
}

/** "Amount: 118.99 USDC on Base", from the first entry of `paymentDetails`. */
function describeProposedPayment(
  data: Record<string, unknown>,
  chainName: string,
): string | null {
  const details: unknown[] = Array.isArray(data.paymentDetails)
    ? data.paymentDetails
    : [];
  const first = details[0];
  if (!isRecord(first)) return null;
  const token = isRecord(first.token) ? first.token : {};
  const amount =
    typeof first.amount === "number" || typeof first.amount === "string"
      ? String(first.amount)
      : "?";
  const symbol = typeof token.symbol === "string" ? token.symbol : "";
  return `Amount: ${amount} ${symbol} on ${chainName}`;
}

const InvoiceToGnosis: React.FC<InvoiceToGnosisProps> = ({
  documentId,
  docState,
  dispatch,
}) => {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invoiceStatusResponse, setInvoiceStatusResponse] = useState<
    string | null
  >(null);
  const [safeTxHash, setsafeTxHash] = useState<string | null>(null);
  const [safeAddress, setSafeAddress] = useState<string | null>(null);
  // The confirmation step before a proposal, and (for a reschedule) whether
  // the user acknowledged that it creates a second payable transaction.
  const [confirming, setConfirming] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  // Use ref to prevent race conditions from rapid clicks
  const isProcessingRef = React.useRef(false);

  const currency = docState.currency;
  const wallet = docState.issuer.paymentRouting?.wallet;
  const chainName = wallet?.chainName || "";
  const invoiceStatus = docState.status;
  const isReschedule = invoiceStatus !== "ACCEPTED";

  // Set safeAddress from the last payment's processorRef whenever the number of
  // payments changes (and on mount). Adjusted during render instead of in an
  // effect; null means "not synced yet" so the first render runs it too.
  const paymentsCount = docState.payments.length;
  const [syncedPaymentsCount, setSyncedPaymentsCount] = useState<number | null>(
    null,
  );
  if (paymentsCount !== syncedPaymentsCount) {
    setSyncedPaymentsCount(paymentsCount);
    if (paymentsCount >= 1) {
      const lastPaymentRef =
        docState.payments[paymentsCount - 1].processorRef || "";
      const retrievedSafeAddress = lastPaymentRef.split(":");
      if (retrievedSafeAddress[0]) {
        setSafeAddress(retrievedSafeAddress[0]);
      }
    }
  }

  const tokenAddress = getTokenAddress(chainName, currency);
  const amount = roundMoney(docState.totalPriceTaxIncl, currency);
  const payeeAddress = wallet?.address || "";

  // Why a payment cannot be proposed, if it cannot.
  const blocker = !tokenAddress
    ? null // reported separately below
    : !(Number.isFinite(amount) && amount > 0)
      ? "The invoice total must be greater than zero to schedule a payment."
      : !isEvmAddress(payeeAddress)
        ? "The issuer's wallet address is not a valid address."
        : null;

  // Extract payment details from current-state.json
  const paymentDetails = {
    payeeWallet: {
      address: payeeAddress,
      chainName: wallet?.chainName || "",
      chainId: wallet?.chainId || "",
    },
    token: {
      evmAddress: tokenAddress,
      symbol: docState.currency,
      chainName: wallet?.chainName || "",
      chainId: wallet?.chainId || "",
      decimals: SIX_DECIMALS_TOKENS.includes(docState.currency.toUpperCase())
        ? 6
        : 18,
    },
    amount,
  };

  const recordFailure = (message: string) => {
    setError(message);
    dispatch(
      actions.addPayment({
        id: generateId(),
        processorRef: "",
        confirmed: false,
        issue: message,
      }),
    );
  };

  const handleInvoiceToGnosis = async () => {
    // Prevent concurrent calls using ref (faster than state update)
    if (isProcessingRef.current) return;
    if (blocker || !tokenAddress) return;

    isProcessingRef.current = true;
    setConfirming(false);
    setAcknowledged(false);
    setIsLoading(true);
    setError(null);
    setInvoiceStatusResponse(null);

    try {
      const url = await findSubgraphUrl("invoice-addon", documentId);
      const response = await fetch(url, {
        method: "POST",
        headers: await subgraphHeaders(),
        body: JSON.stringify({
          query: `
            mutation Invoice_processGnosisPayment($chainName: String!, $paymentDetails: JSONObject!, $invoiceNo: String!) {
              Invoice_processGnosisPayment(chainName: $chainName, paymentDetails: $paymentDetails, invoiceNo: $invoiceNo) {
                success
                data
                error
              }
            }
          `,
          variables: {
            chainName: chainName,
            paymentDetails: paymentDetails,
            invoiceNo: docState.invoiceNo,
          },
        }),
      });

      let body: unknown = null;
      try {
        body = await response.json();
      } catch {
        body = null;
      }
      const graphQLErrors: unknown[] =
        isRecord(body) && Array.isArray(body.errors) ? body.errors : [];
      const firstError = graphQLErrors[0];
      if (!response.ok || graphQLErrors.length > 0) {
        const message =
          isRecord(firstError) && typeof firstError.message === "string"
            ? firstError.message
            : `The payment service returned HTTP ${response.status}`;
        recordFailure(message);
        return;
      }

      const payload =
        isRecord(body) && isRecord(body.data)
          ? body.data.Invoice_processGnosisPayment
          : undefined;
      const result = isRecord(payload) ? payload : {};
      if (result.success === true) {
        const dataObj = readPaymentData(result.data);
        const txHash = typeof dataObj.txHash === "string" ? dataObj.txHash : "";
        const responseSafeAddress =
          typeof dataObj.safeAddress === "string" ? dataObj.safeAddress : "";
        setsafeTxHash(txHash);
        setSafeAddress(responseSafeAddress);

        if (invoiceStatus === "ACCEPTED") {
          dispatch(
            actions.schedulePayment({
              id: generateId(),
              processorRef: `${responseSafeAddress}:${txHash}`,
              paymentDate: new Date().toISOString(),
            }),
          );
        } else {
          dispatch(
            actions.addPayment({
              id: generateId(),
              processorRef: `${responseSafeAddress}:${txHash}`,
              confirmed: false,
              paymentDate: new Date().toISOString(),
            }),
          );
        }

        setInvoiceStatusResponse(describeProposedPayment(dataObj, chainName));
      } else {
        recordFailure(
          typeof result.error === "string" && result.error
            ? result.error
            : "Unknown payment error",
        );
      }
    } catch (err: unknown) {
      console.error("Error during transfer:", err);
      recordFailure(
        err instanceof Error
          ? `Could not reach the payment service: ${err.message}`
          : "Could not reach the payment service",
      );
    } finally {
      setIsLoading(false);
      isProcessingRef.current = false;
    }
  };

  if (!currency || !chainName) {
    return null;
  }

  const lastPayment = docState.payments.at(-1);
  const queueUrl = safeQueueUrl(chainName, safeAddress);
  const linkText = "Gnosis Safe [>]";
  const actionLabel = isReschedule
    ? "Reschedule Payment in Gnosis Safe"
    : "Schedule Payment in Gnosis Safe";

  return (
    <div className="space-y-4">
      {!tokenAddress && (
        <div className="text-destructive bg-destructive/15 p-3 rounded-md">
          {currency} is not supported on {chainName}
        </div>
      )}
      {tokenAddress && blocker && (
        <div className="text-destructive bg-destructive/15 p-3 rounded-md">
          {blocker}
        </div>
      )}

      {tokenAddress && !blocker && !confirming && (
        <button
          type="button"
          className="bg-primary text-primary-foreground px-4 py-2 rounded-md hover:bg-primary/90 disabled:opacity-50"
          onClick={() => {
            setError(null);
            setAcknowledged(false);
            setConfirming(true);
          }}
          disabled={isLoading}
        >
          {isLoading ? "Processing..." : actionLabel}
        </button>
      )}

      {tokenAddress && !blocker && confirming && (
        <div
          role="group"
          aria-label="Confirm the Safe payment proposal"
          className="border border-border bg-muted p-4 rounded-md space-y-3 text-foreground"
        >
          <p className="font-medium">
            Propose this payment to the Gnosis Safe?
          </p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            <dt className="text-muted-foreground">Amount</dt>
            <dd className="font-semibold">
              {formatMoney(amount, currency)} {currency}
            </dd>
            <dt className="text-muted-foreground">Token</dt>
            <dd className="font-mono break-all">
              {currency} ({tokenAddress})
            </dd>
            <dt className="text-muted-foreground">Chain</dt>
            <dd>{chainName}</dd>
            <dt className="text-muted-foreground">Payee</dt>
            <dd className="font-mono break-all">{payeeAddress}</dd>
          </dl>
          {isReschedule && (
            <div className="text-destructive bg-destructive/15 p-3 rounded-md text-sm space-y-2">
              <p>
                This creates a second payable Safe transaction. Reject the
                earlier one in the Safe, or the invoice can be paid twice.
              </p>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={acknowledged}
                  onChange={(e) => setAcknowledged(e.target.checked)}
                />
                I understand, propose another transaction
              </label>
            </div>
          )}
          <div className="flex gap-3">
            <button
              type="button"
              className="bg-primary text-primary-foreground px-4 py-2 rounded-md hover:bg-primary/90 disabled:opacity-50"
              onClick={() => void handleInvoiceToGnosis()}
              disabled={isLoading || (isReschedule && !acknowledged)}
            >
              Confirm and propose
            </button>
            <button
              type="button"
              className="px-4 py-2 rounded-md border border-border bg-background hover:bg-accent"
              onClick={() => setConfirming(false)}
              disabled={isLoading}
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

      {safeTxHash && (
        <div className="bg-muted mt-4 rounded-md space-y-2 w-full">
          {queueUrl && (
            <a
              href={queueUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary hover:text-primary/80 underline block w-full"
            >
              {linkText}
            </a>
          )}
          <p className="font-medium text-foreground">
            Safe Transaction Hash:
            <span className="font-mono text-sm ml-2 break-all">
              {safeTxHash}
            </span>
          </p>
        </div>
      )}

      {!safeTxHash &&
        !error &&
        invoiceStatus === "PAYMENTSCHEDULED" &&
        lastPayment && (
          <>
            {lastPayment.issue ? (
              <div className="mt-4 p-4">
                <p className="text-destructive font-medium">
                  Issue: {lastPayment.issue}
                </p>
              </div>
            ) : (
              <div className="mt-4 p-4 space-y-2">
                {queueUrl && (
                  <a
                    className="text-primary hover:text-primary/80 underline block w-full"
                    href={queueUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {linkText}
                  </a>
                )}
                <div className="mt-4 space-y-2 text-foreground">
                  Safe Transaction Hash:
                  <span className="font-mono text-sm ml-2 break-all text-foreground">
                    {lastPayment.processorRef?.split(":")[1] ||
                      lastPayment.processorRef}
                  </span>
                </div>
              </div>
            )}
          </>
        )}

      {invoiceStatusResponse && (
        <div className="bg-muted p-4 rounded-md">
          <p className="font-medium text-foreground">Payment Details:</p>
          <p className="text-muted-foreground">{invoiceStatusResponse}</p>
        </div>
      )}
    </div>
  );
};

export default InvoiceToGnosis;
