import safeApiModule from "@safe-global/api-kit";
import safeProtocolModule from "@safe-global/protocol-kit";
import { OperationType } from "@safe-global/types-kit";
import { ethers, AbiCoder } from "ethers";
import dotenv from "dotenv";
import {
  CHAIN_CONFIGS,
  type ChainConfig,
} from "../../editors/invoice-editor/utils/utils.js";

if (process.env.PH_NO_DOTENV === undefined) {
  dotenv.config();
}

// The SDKs publish CommonJS-shaped declarations alongside ESM default classes.
type SafeApiKitClass = typeof safeApiModule.default;
type SafeProtocolClass = typeof safeProtocolModule.default;
const SafeApiKit =
  typeof safeApiModule === "function"
    ? (safeApiModule as SafeApiKitClass)
    : safeApiModule.default;
const Safe =
  typeof safeProtocolModule === "function"
    ? (safeProtocolModule as SafeProtocolClass)
    : safeProtocolModule.default;

// --- Type definitions ---
export interface PayerWallet {
  rpc: string;
  chainName: string;
  chainId: string;
  address: string;
  fallbackRpcs: string[];
}

export interface PayeeWallet {
  address: string;
}

export interface TokenInfo {
  symbol: string;
  evmAddress: string;
  decimals: number;
}

export type PaymentDetail = {
  payeeWallet: PayeeWallet;
  token: TokenInfo;
  amount: string | number;
};

export type TransferResult = {
  success: true;
  txHash: string;
  safeAddress: string;
  paymentDetails: PaymentDetail[];
};

export class PaymentProposalError extends Error {
  constructor(
    readonly publicMessage: string,
    detail = publicMessage,
  ) {
    super(detail);
  }
}

/** Round to the nearest token unit, rounding half units up. */
export function amountToUnits(
  amount: number | string,
  decimals: number,
): bigint {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 255) {
    throw new PaymentProposalError(
      "Token decimals must be an integer from 0 to 255",
    );
  }

  const decimal = String(amount).trim();
  const numericAmount = Number(decimal);
  if (
    !/^\+?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(decimal) ||
    !Number.isFinite(numericAmount) ||
    numericAmount <= 0
  ) {
    throw new PaymentProposalError(
      "Payment amount must be a finite positive number",
    );
  }

  const [mantissa, exponent = "0"] = decimal
    .replace(/^\+/, "")
    .toLowerCase()
    .split("e");
  const [whole, fraction = ""] = mantissa.split(".");
  // Keep the original decimal digits, especially for strings with 18 decimals.
  const digits = (whole + fraction).replace(/^0+/, "");
  const shift = Number(exponent) + decimals - fraction.length;
  if (shift >= 0) {
    return BigInt(digits + "0".repeat(shift));
  }

  const split = digits.length + shift;
  const units = split > 0 ? BigInt(digits.slice(0, split)) : 0n;
  return split >= 0 && digits[split] >= "5" ? units + 1n : units;
}

// Alchemy RPC endpoints (server-side only, requires ALCHEMY_API_KEY)
const ALCHEMY_RPC: Record<string, string> = {
  base: "https://base-mainnet.g.alchemy.com/v2",
  ethereum: "https://eth-mainnet.g.alchemy.com/v2",
  "arbitrum one": "https://arb-mainnet.g.alchemy.com/v2",
};

function getAlchemyRpc(chainKey: string): string {
  const apiKey = process.env.ALCHEMY_API_KEY;
  const baseUrl = ALCHEMY_RPC[chainKey];
  if (!apiKey || !baseUrl) return "";
  return `${baseUrl}/${apiKey}`;
}

// Public RPC fallbacks per chain
const FALLBACK_RPCS: Record<string, string[]> = {
  base: [
    "https://base-mainnet.public.blastapi.io",
    "https://base-rpc.publicnode.com",
  ],
  ethereum: [
    "https://ethereum-rpc.publicnode.com",
    "https://eth-mainnet.public.blastapi.io",
    "https://1rpc.io/eth",
  ],
  "arbitrum one": [
    "https://arb1.arbitrum.io/rpc",
    "https://arbitrum-one-rpc.publicnode.com",
    "https://arbitrum-one.public.blastapi.io",
  ],
};

// Resolved lazily so a missing env var only breaks Gnosis-payment calls,
// not module import (which would take down the whole subgraph bundle).
let cachedSafeAddress: string | undefined;
function getSafeAddress(): string {
  if (cachedSafeAddress) return cachedSafeAddress;
  const isProduction = process.env.NODE_ENV === "production";
  const value = isProduction
    ? process.env.PRODUCTION_SAFE_ADDRESS
    : process.env.DEV_STAGING_SAFE_ADDRESS;
  if (!value) {
    const envVarName = isProduction
      ? "PRODUCTION_SAFE_ADDRESS"
      : "DEV_STAGING_SAFE_ADDRESS";
    throw new PaymentProposalError(
      "Payment service is not configured",
      `Missing ${envVarName} in .env (NODE_ENV=${process.env.NODE_ENV || "undefined"})`,
    );
  }
  console.log(
    `----- GNOSIS TRANSACTION BUILDER ----- Using ${isProduction ? "PRODUCTION" : "DEV/STAGING"} Safe address: ${value}`,
  );
  cachedSafeAddress = value;
  return value;
}

function buildPayerWallet(chainKey: string, config: ChainConfig): PayerWallet {
  const alchemyRpc = getAlchemyRpc(chainKey);
  return {
    chainName: config.chainName,
    chainId: config.chainId,
    rpc: alchemyRpc || config.rpc,
    address: getSafeAddress(),
    fallbackRpcs: FALLBACK_RPCS[chainKey] ?? [],
  };
}

let proposalQueue = Promise.resolve();

/**
 * Retry helper with exponential backoff for Safe API calls
 * Handles rate limiting (429 errors) and temporary failures
 */
async function withRetry<T>(
  fn: () => Promise<T>,
  maxRetries = 3,
  initialDelay = 1000,
  operationName = "API call",
): Promise<T> {
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error: unknown) {
      const errMsg = error instanceof Error ? error.message : String(error);
      const errStatus =
        error instanceof Object && "status" in error
          ? (error as { status: number }).status
          : undefined;
      const isRateLimit =
        errMsg.includes("Too Many Requests") ||
        errMsg.includes("429") ||
        errStatus === 429;

      if (isRateLimit && attempt < maxRetries - 1) {
        const waitTime = initialDelay * Math.pow(2, attempt);
        console.log(
          `[${operationName}] Rate limited, retrying in ${waitTime}ms... (attempt ${attempt + 1}/${maxRetries})`,
        );
        await new Promise((resolve) => setTimeout(resolve, waitTime));
        continue;
      }

      throw error;
    }
  }
  throw new Error(`${operationName}: Max retries (${maxRetries}) exceeded`);
}

// --- Implementation ---
async function initSafeProtocolKit(
  rpcs: string[],
  privateKey: string,
  walletAddress: string,
) {
  for (const rpc of rpcs) {
    const host = new URL(rpc).hostname;
    try {
      console.log(`Trying RPC: ${host}`);
      const kit = await Safe.init({
        provider: rpc,
        signer: privateKey,
        safeAddress: walletAddress,
      });
      console.log(`Connected via RPC: ${host}`);
      return kit;
    } catch {
      console.warn(`RPC failed (${host})`);
    }
  }
  throw new Error("Could not connect to any RPC endpoint");
}

async function executeTransferProposal(
  chainName: string,
  paymentDetailsInput: PaymentDetail | PaymentDetail[],
): Promise<TransferResult> {
  const chainKey = chainName.trim().toLowerCase();
  if (!Object.hasOwn(CHAIN_CONFIGS, chainKey)) {
    throw new PaymentProposalError("Unsupported payment chain");
  }

  const paymentDetails = Array.isArray(paymentDetailsInput)
    ? paymentDetailsInput
    : [paymentDetailsInput];

  const privateKey = process.env.SIGNER_PRIVATE_KEY;
  if (!privateKey?.trim()) {
    throw new PaymentProposalError(
      "Payment service is not configured",
      "Missing SIGNER_PRIVATE_KEY",
    );
  }
  const apiKey = process.env.SAFE_API_KEY;
  if (!apiKey?.trim()) {
    throw new PaymentProposalError(
      "Payment service is not configured",
      "Missing SAFE_API_KEY",
    );
  }
  const payerWallet = buildPayerWallet(chainKey, CHAIN_CONFIGS[chainKey]);

  console.log("\n=== Safe Transfer Initialization ===");
  console.log(`Chain: ${payerWallet.chainName} (${payerWallet.chainId})`);
  console.log(`Safe Address: ${payerWallet.address}`);

  // Build ordered list of RPCs: primary + fallbacks
  const rpcs: string[] = [payerWallet.rpc, ...payerWallet.fallbackRpcs];

  const senderAddress = new ethers.Wallet(privateKey).address;

  // Safe API and Protocol Kit instances
  const safeApiKit = new SafeApiKit({
    chainId: BigInt(payerWallet.chainId),
    apiKey,
  });

  // Build the batch of ERC-20 transfer calls
  const coder = AbiCoder.defaultAbiCoder();
  const transactions = paymentDetails.map((pd) => {
    const { payeeWallet, token, amount } = pd;
    const amountSmall = amountToUnits(amount, token.decimals);
    if (amountSmall === 0n) {
      throw new PaymentProposalError(
        "Payment amount rounds to zero token units",
      );
    }

    console.log("\n--- Preparing transfer ---");
    console.log(`Token: ${token.symbol} @ ${token.evmAddress}`);
    console.log(`To: ${payeeWallet.address}`);
    console.log(`Amount: ${amount} → ${amountSmall}`);

    // a9059cbb is the ERC-20 transfer method ID
    const data =
      "0xa9059cbb" +
      coder
        .encode(["address", "uint256"], [payeeWallet.address, amountSmall])
        .slice(2);

    return {
      to: ethers.getAddress(token.evmAddress),
      value: "0",
      data,
      operation: OperationType.Call,
    };
  });

  const protocolKit = await initSafeProtocolKit(
    rpcs,
    privateKey,
    payerWallet.address,
  );

  // Keep the nonce lookup and proposal in the same process-wide queue entry.
  const proposal = proposalQueue.then(async (): Promise<TransferResult> => {
    const nextNonce = Number(
      await withRetry(
        () => safeApiKit.getNextNonce(payerWallet.address),
        3,
        1000,
        "getNextNonce",
      ),
    );
    if (!Number.isSafeInteger(nextNonce) || nextNonce < 0) {
      throw new Error("Safe Transaction Service returned an invalid nonce");
    }

    console.log("Creating Safe transaction with nonce", nextNonce);
    const safeTx = await protocolKit.createTransaction({
      transactions,
      options: { nonce: nextNonce },
    });
    const safeTxHash = await protocolKit.getTransactionHash(safeTx);
    const signature = await protocolKit.signHash(safeTxHash);

    await withRetry(
      () =>
        safeApiKit.proposeTransaction({
          safeAddress: payerWallet.address,
          safeTransactionData: safeTx.data,
          safeTxHash,
          senderAddress,
          senderSignature: signature.data,
        }),
      3,
      1000,
      "proposeTransaction",
    );

    return {
      success: true,
      txHash: safeTxHash,
      safeAddress: payerWallet.address,
      paymentDetails,
    };
  });

  // Release the queue on both outcomes so a failed proposal cannot block later payments.
  proposalQueue = proposal.then(
    () => undefined,
    () => undefined,
  );
  return proposal;
}

export { executeTransferProposal };
