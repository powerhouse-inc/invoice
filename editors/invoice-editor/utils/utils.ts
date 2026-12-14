import countries from "world-countries";
import {
  type InvoiceLineItem,
  type InvoiceState,
  sumLineTotals,
} from "document-models/invoice";

type Country = {
  name: {
    common: string;
    official: string;
    native?: Record<string, { common: string; official: string }>;
  };
  cca2: string;
};
const countriesArray = countries as unknown as Country[];

// Function to convert country name to country code
export const getCountryCodeFromName = (
  countryName: string | undefined | null,
): string => {
  if (!countryName) return "";

  // Special case handling for common abbreviations and alternative names
  const specialCases: Record<string, string> = {
    uk: "GB",
    "united kingdom": "GB",
    england: "GB",
    britain: "GB",
    deutschland: "DE",
    germany: "DE",
    usa: "US",
    "united states of america": "US",
    america: "US",
  };

  const lowerCountryName = countryName.toLowerCase().trim();

  // Check special cases first
  if (specialCases[lowerCountryName]) {
    return specialCases[lowerCountryName];
  }

  // Check if input is already a valid country code (2-letter code), in any
  // case and with surrounding spaces: "us" and " de " are codes, not the start
  // of "Australia" or "Austria" for the substring match below.
  const code = countryName.trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(code) && countriesArray.some((c) => c.cca2 === code)) {
    return code;
  }

  // Try exact match first (case-insensitive)
  const exactMatch = countriesArray.find(
    (c) => c.name.common.toLowerCase() === lowerCountryName,
  );
  if (exactMatch) return exactMatch.cca2;

  // Try official name match
  const officialMatch = countriesArray.find(
    (c) => c.name.official.toLowerCase() === lowerCountryName,
  );
  if (officialMatch) return officialMatch.cca2;

  // Try native name matches
  const nativeMatch = countriesArray.find((c) => {
    if (!c.name.native) return false;
    return Object.values(c.name.native).some(
      (n) =>
        n.common.toLowerCase() === lowerCountryName ||
        n.official.toLowerCase() === lowerCountryName,
    );
  });
  if (nativeMatch) return nativeMatch.cca2;

  // Try partial match if no exact match found
  const partialMatch = countriesArray.find(
    (c) =>
      c.name.common.toLowerCase().includes(lowerCountryName) ||
      lowerCountryName.includes(c.name.common.toLowerCase()),
  );
  if (partialMatch) return partialMatch.cca2;

  // If no match found, return original value
  return countryName;
};

// Chain configuration interface
export interface ChainConfig {
  chainName: string;
  chainId: string;
  rpc: string;
}

// Single source of truth for blockchain chain configurations (browser-safe, public RPCs only)
export const CHAIN_CONFIGS: Record<string, ChainConfig> = {
  base: {
    chainName: "Base",
    chainId: "8453",
    rpc: "https://base-mainnet.public.blastapi.io",
  },
  ethereum: {
    chainName: "Ethereum",
    chainId: "1",
    rpc: "https://ethereum-rpc.publicnode.com",
  },
  "arbitrum one": {
    chainName: "Arbitrum One",
    chainId: "42161",
    rpc: "https://arb1.arbitrum.io/rpc",
  },
};

// Default chain configuration (Ethereum)
export const DEFAULT_CHAIN_CONFIG: ChainConfig = CHAIN_CONFIGS.ethereum;

/**
 * Maps a chain name to its full configuration including chainId and RPC endpoint
 * Normalizes case and handles various chain name formats
 * @param chainName - Chain name from various sources (Claude AI, user input, etc.)
 * @returns ChainConfig object with chainName, chainId, and rpc
 */
export function mapChainNameToConfig(
  chainName: string | null | undefined,
): ChainConfig {
  if (!chainName) {
    return DEFAULT_CHAIN_CONFIG;
  }

  const normalizedChainName = chainName.toLowerCase().trim();

  // Looked up by arbitrary names, so a lookup can miss.
  const configs: Partial<Record<string, ChainConfig>> = CHAIN_CONFIGS;

  // Direct lookup
  const directConfig = configs[normalizedChainName];
  if (directConfig) {
    return directConfig;
  }

  // Handle alternative names and variations
  const chainAliases: Partial<Record<string, string>> = {
    eth: "ethereum",
    mainnet: "ethereum",
    arb: "arbitrum one",
    arbitrum: "arbitrum one",
    "arb one": "arbitrum one",
  };

  const aliasedName = chainAliases[normalizedChainName];
  const aliasedConfig = aliasedName ? configs[aliasedName] : undefined;
  if (aliasedConfig) {
    return aliasedConfig;
  }

  // If no match found, return default (Ethereum)
  console.warn(
    `Unknown chain name: "${chainName}". Using default chain: ${DEFAULT_CHAIN_CONFIG.chainName}`,
  );
  return DEFAULT_CHAIN_CONFIG;
}

/**
 * Get all available chain configurations as an array
 * Useful for UI dropdowns and validation
 */
export function getAllChainConfigs(): ChainConfig[] {
  return Object.values(CHAIN_CONFIGS);
}

// ============================================
// Shared Currency, Formatting & Date Utilities
// Single source of truth - React 19 / TS 5.9 best practices 2026
// ============================================

export const currencyList = [
  { ticker: "USDS", crypto: true },
  { ticker: "USDC", crypto: true },
  { ticker: "DAI", crypto: true },
  { ticker: "EURC", crypto: true },
  { ticker: "EURE", crypto: true },
  { ticker: "USD", crypto: false },
  { ticker: "EUR", crypto: false },
  { ticker: "DKK", crypto: false },
  { ticker: "GBP", crypto: false },
  { ticker: "JPY", crypto: false },
  { ticker: "CNY", crypto: false },
  { ticker: "CHF", crypto: false },
];

export type CurrencyInfo = { ticker: string; crypto: boolean };

export function isFiatCurrency(currency: string): boolean {
  const entry = currencyList.find((c) => c.ticker === currency);
  return entry ? entry.crypto === false : false;
}

/**
 * Get decimal precision for a currency.
 * Stablecoins/crypto like USDS/DAI use 6 decimals for display/calc.
 */
export function getCurrencyPrecision(currency: string): number {
  return currency === "USDS" || currency === "DAI" ? 6 : 2;
}

/**
 * Format a number for display (always 2 fraction digits for money presentation).
 * Note: Does not apply currency-specific precision for display.
 */
export function formatNumber(value: number): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/**
 * Converts a date-only string (YYYY-MM-DD) to ISO datetime string (YYYY-MM-DDTHH:mm:ss.sssZ)
 * Used when dispatching date values to match the Zod schema / DateTime scalar requirements.
 */
export function dateToDatetime(
  dateStr: string | null | undefined,
): string | null {
  if (!dateStr || dateStr.trim() === "") return null;
  // If it's already a datetime string, return as is
  if (dateStr.includes("T")) return dateStr;
  // Convert date-only to datetime at midnight UTC
  return `${dateStr}T00:00:00.000Z`;
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The `YYYY-MM-DD` date in `text` when it is a complete, real calendar date
 * (a time part is ignored), otherwise `null`. `"2026-02-30"` and `"202"` are
 * both `null`.
 */
export function toCompleteDate(text: string | null | undefined): string | null {
  const date = (text ?? "").trim().split("T")[0];
  if (!DATE_ONLY.test(date)) return null;
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().startsWith(date) ? date : null;
}

/**
 * Converts an ISO datetime string to date-only string (YYYY-MM-DD) for DatePicker / display.
 */
export function datetimeToDate(datetimeStr: string | null | undefined): string {
  if (!datetimeStr || datetimeStr.trim() === "") return "";
  // Extract date part from datetime string
  return datetimeStr.split("T")[0];
}

/** The totals of the line item being edited, as the reducer will price it. */
export interface EditingItemOverlay {
  id: string;
  totalPriceTaxExcl: number;
  totalPriceTaxIncl: number;
}

/**
 * The invoice totals to show: the stored ones, or, while a line item is being
 * edited, the sums of the line totals with that line's previewed totals, summed
 * the way the reducer sums them.
 */
export function previewInvoiceTotals(
  invoice: Pick<
    InvoiceState,
    "lineItems" | "totalPriceTaxExcl" | "totalPriceTaxIncl"
  >,
  editing: EditingItemOverlay | null,
): { totalPriceTaxExcl: number; totalPriceTaxIncl: number } {
  if (!editing) {
    return {
      totalPriceTaxExcl: invoice.totalPriceTaxExcl,
      totalPriceTaxIncl: invoice.totalPriceTaxIncl,
    };
  }
  return sumLineTotals(
    invoice.lineItems.map((line: InvoiceLineItem) =>
      line.id === editing.id ? editing : line,
    ),
  );
}
