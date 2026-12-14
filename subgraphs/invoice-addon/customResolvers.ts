import {
  executeTransferProposal,
  PaymentProposalError,
  type PaymentDetail,
  type TransferResult,
} from "../../scripts/invoice/gnosisTransactionBuilder.js";
import { requestDirectPayment } from "../../scripts/invoice/requestFinance.js";
import { actions } from "document-models/invoice";
import type { InvoiceDocument } from "document-models/invoice";
import { uploadPdfAndGetJsonClaude } from "../../scripts/invoice/pdfToClaudeAI.js";
import type { IReactorClient } from "@powerhousedao/reactor";
import * as crypto from "node:crypto";
import { z } from "zod";
import {
  createPdfChunkSessions,
  type UploadInvoicePdfChunkArgs,
} from "./pdfChunks.js";

// --- Type definitions for resolver args and external interfaces ---

interface GnosisPaymentArgs {
  chainName: string;
  /** A JSONObject: checked against PaymentDetailSchema before it is used. */
  paymentDetails: Record<string, unknown>;
  invoiceNo: string;
}

/** The fields executeTransferProposal reads; other fields pass through. */
const PaymentDetailSchema = z.looseObject({
  payeeWallet: z.looseObject({ address: z.string() }),
  token: z.looseObject({
    symbol: z.string(),
    evmAddress: z.string(),
    decimals: z.number(),
  }),
  amount: z.union([z.string(), z.number()]),
});

interface RequestFinancePaymentArgs {
  paymentData: Record<string, unknown>;
}

/**
 * The output of every mutation of this subgraph (see ./schema.ts): `data` and
 * `error` are nullable, but always present.
 */
type ResolverResult<
  T extends Record<string, unknown> = Record<string, unknown>,
> = {
  success: boolean;
  data: T | null;
  error: string | null;
};

type GnosisPaymentResult = ResolverResult<TransferResult>;

interface PendingTransaction {
  invoiceNo: string;
  chainName: string;
  paymentDetails: PaymentDetail | PaymentDetail[];
  timestamp: number;
}

/** One activity of an Alchemy address-activity webhook; others are skipped. */
const AlchemyActivitySchema = z.looseObject({
  category: z.string(),
  fromAddress: z.string().optional(),
  toAddress: z.string().optional(),
  rawContract: z.looseObject({ address: z.string() }).optional(),
  hash: z.string().optional(),
  value: z.number().optional(),
});

const AlchemyWebhookPayloadSchema = z.looseObject({
  event: z.looseObject({ activity: z.unknown().optional() }).optional(),
});

interface WebhookRequest {
  /** The body exactly as received: Alchemy signs these bytes. */
  rawBody: string;
  headers: Record<string, string | undefined>;
}

interface WebhookResponse {
  status(code: number): WebhookResponse;
  json(body: Record<string, unknown>): WebhookResponse;
}

// Store pending transactions for webhook matching
const pendingTransactions: Record<string, PendingTransaction> = {};
const MAX_PENDING_TRANSACTIONS = 1000;

// Add a set to track processed transaction hashes to avoid duplicate processing
let processedTransactions: Set<string> = new Set();

// Track matching payments while their proposal is in flight.
const inFlightPayments: Map<string, Promise<GnosisPaymentResult>> = new Map();

const addPdfChunk = createPdfChunkSessions();

let reactorClient: IReactorClient | undefined;

function gnosisPaymentFailure(error: unknown): GnosisPaymentResult {
  let detail = error instanceof Error ? error.message : "Unknown error";
  for (const secret of [
    process.env.ALCHEMY_API_KEY,
    process.env.SAFE_API_KEY,
    process.env.SIGNER_PRIVATE_KEY,
  ]) {
    if (secret) detail = detail.replaceAll(secret, "[redacted]");
  }
  detail = detail.replace(/https?:\/\/[^\s"'<>]+/gi, "[redacted URL]");
  console.error("Error processing Gnosis payment:", detail);
  return {
    success: false,
    data: null,
    error:
      error instanceof PaymentProposalError
        ? error.publicMessage
        : "Could not propose Gnosis payment",
  };
}

export const Invoice_processGnosisPayment = async (
  _: unknown,
  args: GnosisPaymentArgs,
): Promise<GnosisPaymentResult> => {
  try {
    const { chainName, invoiceNo } = args;

    console.log("Processing gnosis payment:", {
      chainName,
      invoiceNo,
      paymentDetails: args.paymentDetails,
    });

    const parsedDetails = PaymentDetailSchema.safeParse(args.paymentDetails);
    if (!parsedDetails.success) {
      return {
        success: false,
        data: null,
        error: `Invalid paymentDetails: ${z.prettifyError(parsedDetails.error)}`,
      };
    }
    const paymentDetails: PaymentDetail = parsedDetails.data;

    const paymentKey = JSON.stringify([
      chainName.trim().toLowerCase(),
      invoiceNo,
      paymentDetails.payeeWallet.address,
      paymentDetails.token.evmAddress,
      paymentDetails.token.decimals,
      String(paymentDetails.amount).trim(),
    ]);
    const inFlight = inFlightPayments.get(paymentKey);
    if (inFlight) {
      console.log(
        `Payment request already in progress for invoice ${invoiceNo}, returning existing promise`,
      );
      return await inFlight;
    }

    // Create a promise for this payment request
    const paymentPromise = (async (): Promise<GnosisPaymentResult> => {
      try {
        const result = await executeTransferProposal(chainName, paymentDetails);

        console.log("Token transfer result:", result);

        // Store the transaction information for later matching with webhook
        if (result.txHash) {
          const transactionId = `gnosis-${chainName.trim().toLowerCase()}-${result.txHash}`;

          // Store the transaction with all the details needed for matching
          pendingTransactions[transactionId] = {
            invoiceNo,
            chainName,
            paymentDetails,
            timestamp: Date.now(),
          };
          cleanupOldPendingTransactions();

          console.log(
            `Stored pending transaction ${transactionId} for invoice ${invoiceNo}`,
          );
        }

        // Return the result without updating the document status yet
        // The status will be updated when the webhook confirms the transaction
        return {
          success: true,
          error: null,
          data: result,
        };
      } catch (error) {
        return gnosisPaymentFailure(error);
      } finally {
        // Remove from in-flight payments when done (success or error)
        inFlightPayments.delete(paymentKey);
        console.log(
          `Removed payment request for invoice ${invoiceNo} from in-flight tracking`,
        );
      }
    })();

    // Store the promise to prevent concurrent requests
    inFlightPayments.set(paymentKey, paymentPromise);

    // Wait for the payment to complete
    return await paymentPromise;
  } catch (error) {
    return gnosisPaymentFailure(error);
  }
};

export const Invoice_createRequestFinancePayment = async (
  _: unknown,
  args: RequestFinancePaymentArgs,
): Promise<ResolverResult> => {
  try {
    const { paymentData } = args;
    const response = await requestDirectPayment(paymentData);
    if (response.errors && response.errors.length > 0) {
      return {
        success: false,
        data: response.id ? { invoiceId: response.id } : null,
        error: response.errors[0] ?? null,
      };
    }
    return {
      success: true,
      error: null,
      data: {
        message: "Direct payment request received successfully",
        response,
      },
    };
  } catch (error) {
    console.error("Error creating direct payment:", error);
    return {
      success: false,
      data: null,
      error: "Could not create Request Finance payment",
    };
  }
};

export const Invoice_uploadInvoicePdfChunk = async (
  _: unknown,
  args: UploadInvoicePdfChunkArgs,
): Promise<ResolverResult> => {
  try {
    const result = addPdfChunk(args);
    if (result.status === "rejected") {
      return { success: false, data: null, error: result.error };
    }
    if (result.status === "incomplete") {
      return {
        success: true,
        error: null,
        data: {
          message: `Chunk ${args.chunkIndex + 1}/${args.totalChunks} received`,
          progress: result.progress,
        },
      };
    }

    console.log("Processing PDF with Claude Haiku 4.5...");
    const startTime = Date.now();
    const claudeResult = await uploadPdfAndGetJsonClaude(result.file);
    const processingTime = Date.now() - startTime;
    console.log(`PDF processing completed in ${processingTime}ms`);

    return {
      success: true,
      error: null,
      data: {
        ...claudeResult,
        processingMetadata: {
          provider: "claude-haiku-4-5-20251001",
          processingTimeMs: processingTime,
          processingTimestamp: new Date().toISOString(),
        },
      },
    };
  } catch (error) {
    console.error("Error processing PDF chunk:", error);
    return {
      success: false,
      data: null,
      error: "Could not process invoice PDF",
    };
  }
};

// Function to set the reactor client instance
export const setReactorClient = (client: IReactorClient) => {
  reactorClient = client;
};

// Export the pendingTransactions for use in webhook handling
export { pendingTransactions };

// Add a method to clean up old pending transactions
export const cleanupOldPendingTransactions = () => {
  const now = Date.now();
  const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days in milliseconds
  const MAX_PROCESSED_TRANSACTIONS = 1000; // Limit the size of the processed transactions set

  let cleanupCount = 0;
  for (const [txHash, txInfo] of Object.entries(pendingTransactions)) {
    if (now - txInfo.timestamp > MAX_AGE_MS) {
      delete pendingTransactions[txHash];
      cleanupCount++;
    }
  }

  const pendingKeys = Object.keys(pendingTransactions);
  const overflow = pendingKeys.length - MAX_PENDING_TRANSACTIONS;
  if (overflow > 0) {
    for (const key of pendingKeys.slice(0, overflow)) {
      delete pendingTransactions[key];
    }
  }

  // Also clean up the processed transactions set if it gets too large
  if (processedTransactions.size > MAX_PROCESSED_TRANSACTIONS) {
    // Convert to array, keep only the most recent transactions
    const txArray = Array.from(processedTransactions);
    const toKeep = txArray.slice(-MAX_PROCESSED_TRANSACTIONS / 2); // Keep the most recent half
    processedTransactions = new Set(toKeep);
    console.log(
      `Cleaned up processed transactions set from ${txArray.length} to ${toKeep.length} items`,
    );
  }

  if (cleanupCount > 0) {
    console.log(`Cleaned up ${cleanupCount} old pending transactions`);
  }
};

// Function to validate Alchemy signature: the hex HMAC-SHA256 of the raw body
function isValidSignatureForStringBody(
  body: string,
  signature: string,
  signingKey: string,
): boolean {
  const hmac = crypto.createHmac("sha256", signingKey);
  hmac.update(body, "utf8");
  const digest = Buffer.from(hmac.digest("hex"), "utf8");
  const received = Buffer.from(signature, "utf8");
  return (
    received.length === digest.length &&
    crypto.timingSafeEqual(received, digest)
  );
}

const updateDocumentStatus = async (invoiceNo: string): Promise<void> => {
  if (!reactorClient) {
    throw new Error("No reactor client: call setReactorClient first");
  }
  try {
    const invoiceResults = await reactorClient.find({
      type: "powerhouse/invoice",
    });
    const invoiceDocs = invoiceResults.results as InvoiceDocument[];

    if (invoiceDocs.length === 0) {
      console.log(`No documents found for invoice ${invoiceNo}`);
      throw new Error(`No documents found for invoice ${invoiceNo}`);
    }

    const matchingDoc = invoiceDocs.find(
      (doc) => doc.state.global.invoiceNo === invoiceNo,
    );

    if (matchingDoc) {
      console.log(`Changing status of Invoice No: ${invoiceNo} to PAID`);
      await reactorClient.execute(matchingDoc.header.id, "main", [
        actions.editStatus({ status: "PAYMENTRECEIVED" }),
      ]);
    }
  } catch (error) {
    console.error(`Error finding document for invoice ${invoiceNo}:`, error);
    throw error;
  }
};

// Webhook handler method
export const handleWebhook = async (
  req: WebhookRequest,
  res: WebhookResponse,
) => {
  try {
    console.log("Webhook received");

    // Reject anything that isn't signed by Alchemy with our signing key
    const signingKey = process.env.ALCHEMY_SIGNING_KEY;
    if (!signingKey) {
      console.error("ALCHEMY_SIGNING_KEY is not set; rejecting webhook");
      return res.status(500).json({ error: "Webhook is not configured" });
    }
    const signature = req.headers["x-alchemy-signature"];
    if (
      !signature ||
      !isValidSignatureForStringBody(req.rawBody, signature, signingKey)
    ) {
      console.warn("Rejected webhook: missing or invalid signature");
      return res.status(401).json({ error: "Invalid signature" });
    }

    let body: unknown;
    try {
      body = JSON.parse(req.rawBody);
    } catch {
      return res.status(400).json({ error: "Body is not JSON" });
    }
    const payload = AlchemyWebhookPayloadSchema.safeParse(body);
    if (!payload.success) {
      return res.status(400).json({ error: "Unexpected webhook payload" });
    }

    // Check if this is a transaction confirmation webhook
    const activity = payload.data.event?.activity;
    if (activity !== undefined) {
      const activities = (Array.isArray(activity) ? activity : [activity])
        .map((entry) => AlchemyActivitySchema.safeParse(entry))
        .flatMap((parsed) => (parsed.success ? [parsed.data] : []));

      for (const activity of activities) {
        // Check if this is a transaction with relevant details
        if (
          activity.category === "token" &&
          activity.fromAddress &&
          activity.toAddress &&
          activity.rawContract
        ) {
          console.log(
            `Processing token transfer from ${activity.fromAddress} to ${activity.toAddress}`,
          );

          // Check if we've already processed this transaction
          if (activity.hash && processedTransactions.has(activity.hash)) {
            console.log(
              `Transaction ${activity.hash} has already been processed, skipping`,
            );
            continue;
          }

          // Extract transaction details from the activity
          const fromAddress = activity.fromAddress.toLowerCase();
          const toAddress = activity.toAddress.toLowerCase();
          const tokenAddress = activity.rawContract.address.toLowerCase();
          const tokenValue = activity.value || 0;

          console.log(
            `Token transfer details: ${tokenValue} of token ${tokenAddress} from ${fromAddress} to ${toAddress}`,
          );

          // Look for matching pending transactions based on transaction details
          let matchedInvoiceNo: string | null = null;

          for (const txInfo of Object.values(pendingTransactions)) {
            const paymentDetailsList = Array.isArray(txInfo.paymentDetails)
              ? txInfo.paymentDetails
              : [txInfo.paymentDetails];

            for (const payment of paymentDetailsList) {
              // Check if recipient address matches
              if (payment.payeeWallet.address.toLowerCase() === toAddress) {
                // Check if token address matches
                if (payment.token.evmAddress.toLowerCase() === tokenAddress) {
                  // Check if amount is similar (allowing for some precision loss)
                  const expectedAmount = parseFloat(String(payment.amount));
                  const actualAmount = parseFloat(String(tokenValue));

                  // Allow for a small difference due to precision issues
                  const amountDifference = Math.abs(
                    expectedAmount - actualAmount,
                  );
                  const isAmountSimilar =
                    amountDifference < 0.0001 ||
                    (expectedAmount > 0 &&
                      amountDifference / expectedAmount < 0.01); // 1% tolerance

                  if (isAmountSimilar) {
                    console.log(
                      `Found matching transaction for invoice ${txInfo.invoiceNo}`,
                    );
                    console.log(
                      `Expected: ${expectedAmount}, Actual: ${actualAmount}`,
                    );
                    matchedInvoiceNo = txInfo.invoiceNo;
                    break;
                  } else {
                    console.log(
                      `Token amounts don't match. Expected: ${expectedAmount}, Actual: ${actualAmount}`,
                    );
                  }
                } else {
                  console.log(
                    `Token addresses don't match. Expected: ${payment.token.evmAddress}, Actual: ${tokenAddress}`,
                  );
                }
              } else {
                console.log(
                  `Recipient addresses don't match. Expected: ${payment.payeeWallet.address}, Actual: ${toAddress}`,
                );
              }
            }

            if (matchedInvoiceNo) break;
          }

          // If we found a matching transaction, update the invoice status
          if (matchedInvoiceNo) {
            await updateDocumentStatus(matchedInvoiceNo);

            // Remove all related transactions from pending
            for (const [txHash, txInfo] of Object.entries(
              pendingTransactions,
            )) {
              if (txInfo.invoiceNo === matchedInvoiceNo) {
                delete pendingTransactions[txHash];
                console.log(
                  `Removed pending transaction ${txHash} for invoice ${matchedInvoiceNo}`,
                );
              }
            }

            // Add to processed transactions to avoid duplicate processing
            if (activity.hash) {
              processedTransactions.add(activity.hash);
            }
          } else {
            console.log(
              "No matching pending transaction found for this activity",
            );
          }
        }
      }
    }

    // For testing, just acknowledge receipt
    return res.status(200).json({
      success: true,
      message: "Webhook received successfully",
    });
  } catch (error) {
    console.error("Error processing webhook:", error);
    return res.status(500).json({
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
};
