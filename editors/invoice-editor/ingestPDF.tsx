import React, { useRef, useState } from "react";
import {
  type InvoiceAction,
  actions,
  deriveLineItemPrices,
  InvoiceAccountTypeInputSchema,
  resolveLineItemPrices,
} from "document-models/invoice";
import { generateId } from "document-model";
import {
  DEFAULT_PDF_CHUNK_SIZE,
  uploadPdfChunked,
} from "./uploadPdfChunked.js";
import { getCountryCodeFromName, mapChainNameToConfig } from "./utils/utils.js";
import { LoaderCircle } from "lucide-react";
import { findSubgraphUrl } from "../shared/graphql.js";
import type {
  FieldConfidence,
  PDFReviewData,
} from "./components/PDFReviewModal.js";
import { validatePdfUpload } from "./utils/pdfUpload.js";
import { calendarDate, deriveLinePrices } from "./invoiceFormat.js";

/** A JSON object (server response, extracted invoice) whose fields are unchecked. */
type JsonObject = Record<string, unknown>;

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null;
}

/**
 * The fields of `value` when it is an object. Anything else (missing, null, a
 * primitive) has no fields, so reading one yields `undefined` — the same as
 * the `?.` / property reads on the raw JSON did.
 */
function fieldsOf(value: unknown): JsonObject {
  return isJsonObject(value) ? value : {};
}

/** The elements of `value` when it is an array, otherwise none. */
function itemsOf(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function stringsOf(value: unknown): string[] {
  return itemsOf(value).filter(
    (item): item is string => typeof item === "string",
  );
}

function isFieldConfidence(value: unknown): value is FieldConfidence {
  if (!isJsonObject(value)) return false;
  const { level, evidence } = value;
  return (
    (level === "high" || level === "medium" || level === "low") &&
    (evidence === undefined ||
      evidence === null ||
      typeof evidence === "string")
  );
}

/** The well-formed per-field confidence entries of the server's `confidence` map. */
function confidenceOf(value: unknown): Record<string, FieldConfidence> {
  const confidence: Record<string, FieldConfidence> = {};
  for (const [field, entry] of Object.entries(fieldsOf(value))) {
    if (isFieldConfidence(entry)) confidence[field] = entry;
  }
  return confidence;
}

export function loadPDFFile({
  file,
}: {
  file: File | null | undefined;
  dispatch: (action: InvoiceAction) => void;
}): Promise<File> {
  if (!file) return Promise.reject(new Error("No file provided"));

  if (file.type !== "application/pdf") {
    return Promise.reject(new Error("Please upload a PDF file"));
  }

  return Promise.resolve(file);
}

interface PDFUploaderProps {
  documentId: string;
  changeDropdownOpen: (open: boolean) => void;
  /**
   * Called when an upload finishes successfully. The editor lifts state up
   * to its own level so the review modal survives the dropdown unmounting
   * (the dropdown closes on any outside click). Dispatches are deferred to
   * the editor's Accept handler.
   */
  onUploadComplete: (
    data: PDFReviewData,
    base64Pdf: string,
    fileName: string,
    /**
     * The parsed source PDF. The editor uploads it to the attachment service
     * (hash-first: dispatch the ref, then stream the bytes) and stores it as the
     * base invoice.
     */
    file: File,
  ) => void;
  /**
   * Optional: told when the upload and extraction start (`true`) and end
   * (`false`). The dropdown can unmount this component meanwhile; the upload
   * goes on and still calls `onUploadComplete` or `onError`.
   */
  onLoadingChange?: (loading: boolean) => void;
  /** Optional: told the message when the PDF cannot be read or extracted. */
  onError?: (message: string) => void;
}

/**
 * Extracts the actual error message from Claude API error format
 * Format: "Claude API error: 400 - {...json...}"
 */
function extractErrorMessage(errorMsg: string): string {
  if (errorMsg.includes("Claude API error")) {
    try {
      const jsonMatch = errorMsg.match(/Claude API error: \d+ - (.+)/);
      if (jsonMatch) {
        const errorJson = fieldsOf(JSON.parse(jsonMatch[1]));
        const nestedMessage = fieldsOf(errorJson.error).message;
        if (typeof nestedMessage === "string" && nestedMessage) {
          return nestedMessage;
        } else if (typeof errorJson.message === "string" && errorJson.message) {
          return errorJson.message;
        }
      }
    } catch (parseError) {
      // If parsing fails, use the original error message
      console.error("Failed to parse error message:", parseError);
    }
  }
  return errorMsg;
}

/**
 * Reads extracted values into action inputs and records every value that
 * does not fit, so the whole invoice can be checked before anything is
 * dispatched.
 */
class ExtractedReader {
  readonly errors: string[] = [];

  /** Text, or `fallback` when the value is missing or empty. */
  text<T extends string | null>(value: unknown, field: string, fallback: T) {
    if (value === undefined || value === null || value === "") return fallback;
    if (typeof value === "string") return value;
    this.errors.push(`${field} must be text.`);
    return fallback;
  }

  /** A finite number, or `null` (recorded as an error unless `optional`). */
  number(value: unknown, field: string, optional = false): number | null {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (!optional || (value !== undefined && value !== null && value !== "")) {
      this.errors.push(`${field} must be a number.`);
    }
    return null;
  }

  /** A date written YYYY-MM-DD (a time may follow), or `fallback`. */
  date<T extends string | null>(value: unknown, field: string, fallback: T) {
    const text = this.text(value, field, null);
    if (text === null) return fallback;
    const day = calendarDate(text);
    const valid =
      /^\d{4}-\d{2}-\d{2}/.test(text.trim()) &&
      day !== null &&
      !Number.isNaN(new Date(`${day}T00:00:00Z`).getTime()) &&
      new Date(`${day}T00:00:00Z`).toISOString().startsWith(day);
    if (!valid) {
      this.errors.push(`${field} must be a date (YYYY-MM-DD).`);
      return fallback;
    }
    return text.trim();
  }
}

/**
 * The net unit price of an extracted line: the net price, else (when only
 * the gross price was printed) the gross price with the tax backed out.
 */
function netUnitPrice(
  unitPriceTaxExcl: number | null,
  unitPriceTaxIncl: number | null,
  taxPercent: number | null,
): number | null {
  if (
    (unitPriceTaxExcl === null || unitPriceTaxExcl === 0) &&
    unitPriceTaxIncl !== null &&
    unitPriceTaxIncl !== 0 &&
    taxPercent !== null
  ) {
    return deriveLineItemPrices(
      1,
      taxPercent,
      "unitPriceTaxIncl",
      unitPriceTaxIncl,
    ).unitPriceTaxExcl;
  }
  return unitPriceTaxExcl;
}

function finiteOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * An extracted line item with its gross unit price and totals re-derived
 * from quantity, net unit price and tax % (as `applyExtractedInvoice` will
 * apply them), for the review modal to show. A line without those numbers
 * is returned unchanged.
 */
export function withDerivedLinePrices(
  item: Record<string, unknown>,
): Record<string, unknown> {
  const quantity = finiteOrNull(item.quantity);
  const taxPercent = finiteOrNull(item.taxPercent);
  const unitPriceTaxExcl = netUnitPrice(
    finiteOrNull(item.unitPriceTaxExcl),
    finiteOrNull(item.unitPriceTaxIncl),
    taxPercent,
  );
  if (quantity === null || taxPercent === null || unitPriceTaxExcl === null) {
    return item;
  }
  return {
    ...item,
    unitPriceTaxExcl,
    ...deriveLinePrices(quantity, unitPriceTaxExcl, taxPercent),
  };
}

/** The extracted line item, its prices derived the way the reducer checks them. */
function readLineItem(
  reader: ExtractedReader,
  entry: unknown,
  index: number,
  invoiceCurrency: string,
  usedIds: Set<string>,
): InvoiceAction[] {
  const label = `Line item ${index + 1}`;
  const item = fieldsOf(entry);
  const description = reader.text(
    item.description,
    `${label}: description`,
    "",
  );
  const quantity = reader.number(item.quantity, `${label}: quantity`);
  const taxPercent = reader.number(item.taxPercent, `${label}: tax %`);
  const currency = reader.text(item.currency, `${label}: currency`, null);
  const unitPriceTaxExcl = netUnitPrice(
    reader.number(item.unitPriceTaxExcl, `${label}: unit price`, true),
    reader.number(
      item.unitPriceTaxIncl,
      `${label}: unit price incl. tax`,
      true,
    ),
    taxPercent,
  );
  if (taxPercent !== null && taxPercent < 0) {
    reader.errors.push(`${label}: tax % cannot be negative.`);
  }
  if (unitPriceTaxExcl === null) {
    reader.errors.push(`${label}: unit price must be a number.`);
  }

  // A stable id from the review keeps a retried import from adding the line
  // twice (the reducer rejects a repeated id); generate one only if missing.
  let id = typeof item.id === "string" && item.id.trim() ? item.id : "";
  if (!id || usedIds.has(id)) id = generateId();
  usedIds.add(id);

  if (quantity === null || taxPercent === null || unitPriceTaxExcl === null) {
    return [];
  }
  // Priced by the model, so a line it would refuse is caught before anything
  // is dispatched. All four prices are sent: a version 1 invoice needs them.
  const pricing = resolveLineItemPrices(null, {
    quantity,
    taxPercent,
    unitPriceTaxExcl,
  });
  if (!pricing.ok) {
    reader.errors.push(`${label}: ${pricing.message}`);
    return [];
  }
  const line = pricing.prices;

  const lineActions: InvoiceAction[] = [
    actions.addLineItem({
      id,
      description,
      currency: currency ?? invoiceCurrency,
      ...line,
    }),
  ];
  itemsOf(item.lineItemTag).forEach((entryTag, tagIndex) => {
    const tag = fieldsOf(entryTag);
    const tagLabel = `${label}, tag ${tagIndex + 1}`;
    const dimension = reader.text(tag.dimension, `${tagLabel}: dimension`, "");
    const value = reader.text(tag.value, `${tagLabel}: value`, "");
    if (!dimension || !value) {
      reader.errors.push(`${tagLabel} needs a dimension and a value.`);
      return;
    }
    lineActions.push(
      actions.setLineItemTag({
        lineItemId: id,
        dimension,
        value,
        label: reader.text(tag.label, `${tagLabel}: label`, null),
      }),
    );
  });
  return lineActions;
}

/** The country code of a party: its address country, else its own `country`. */
function partyCountry(
  reader: ExtractedReader,
  party: JsonObject,
  address: JsonObject,
  field: string,
): string {
  const name =
    reader.text(address.country, `${field}: country`, null) ??
    reader.text(party.country, `${field}: country`, null);
  return getCountryCodeFromName(name) || "";
}

/**
 * The actions that apply an (already user-reviewed) extracted invoice, or
 * the reasons it cannot be applied. Nothing is dispatched here, so the
 * review modal can check an invoice before its Accept.
 *
 * Line prices are derived from quantity, net unit price and tax % exactly as
 * the reducer checks them: printed (rounded) gross prices would fail its
 * `validatePrices` and the line would be dropped.
 */
export function prepareExtractedInvoice(invoiceData: Record<string, unknown>): {
  actions: InvoiceAction[];
  errors: string[];
} {
  const reader = new ExtractedReader();
  const today = new Date().toISOString().split("T")[0];
  const currency = reader.text(invoiceData.currency, "Currency", "USD");
  const planned: InvoiceAction[] = [
    actions.editInvoice({
      invoiceNo: reader.text(invoiceData.invoiceNo, "Invoice number", ""),
      dateIssued: reader.date(invoiceData.dateIssued, "Invoice date", today),
      dateDelivered: reader.date(
        invoiceData.dateDelivered,
        "Delivery date",
        null,
      ),
      dateDue: reader.date(invoiceData.dateDue, "Due date", today),
      currency,
    }),
  ];

  const usedIds = new Set<string>();
  itemsOf(invoiceData.lineItems).forEach((lineItem, index) => {
    planned.push(...readLineItem(reader, lineItem, index, currency, usedIds));
  });

  if (invoiceData.issuer) {
    const issuer = fieldsOf(invoiceData.issuer);
    const address = fieldsOf(issuer.address);
    const contactInfo = fieldsOf(issuer.contactInfo);
    planned.push(
      actions.editIssuer({
        name: reader.text(issuer.name, "Issuer name", ""),
        country: partyCountry(reader, issuer, address, "Issuer"),
        streetAddress: reader.text(address.streetAddress, "Issuer street", ""),
        extendedAddress: reader.text(
          address.extendedAddress,
          "Issuer address line 2",
          "",
        ),
        city: reader.text(address.city, "Issuer city", ""),
        postalCode: reader.text(address.postalCode, "Issuer postal code", ""),
        stateProvince: reader.text(
          address.stateProvince,
          "Issuer state / province",
          "",
        ),
        tel: reader.text(contactInfo.tel, "Issuer phone", ""),
        email: reader.text(contactInfo.email, "Issuer email", ""),
        id: reader.text(fieldsOf(issuer.id).taxId, "Issuer tax ID", ""),
      }),
    );

    const paymentRouting = fieldsOf(issuer.paymentRouting);

    if (paymentRouting.bank) {
      const bank = fieldsOf(paymentRouting.bank);
      const bankAddress = fieldsOf(bank.address);
      const accountType = InvoiceAccountTypeInputSchema.safeParse(
        typeof bank.accountType === "string"
          ? bank.accountType.trim().toUpperCase()
          : "CHECKING",
      );
      planned.push(
        actions.editIssuerBank({
          name: reader.text(bank.name, "Bank name", ""),
          accountNum: reader.text(bank.accountNum, "Bank account", ""),
          ABA: reader.text(bank.ABA, "ABA", ""),
          BIC: reader.text(bank.BIC, "BIC", ""),
          SWIFT: reader.text(bank.SWIFT, "SWIFT", ""),
          accountType: accountType.success ? accountType.data : "CHECKING",
          beneficiary: reader.text(bank.beneficiary, "Beneficiary", ""),
          memo: reader.text(bank.memo, "Bank memo", ""),
          streetAddress: reader.text(
            bankAddress.streetAddress,
            "Bank street",
            "",
          ),
          city: reader.text(bankAddress.city, "Bank city", ""),
          stateProvince: reader.text(
            bankAddress.stateProvince,
            "Bank state / province",
            "",
          ),
          postalCode: reader.text(
            bankAddress.postalCode,
            "Bank postal code",
            "",
          ),
          country:
            getCountryCodeFromName(
              reader.text(bankAddress.country, "Bank country", null),
            ) || "",
          extendedAddress: reader.text(
            bankAddress.extendedAddress,
            "Bank address line 2",
            "",
          ),
        }),
      );
    }

    if (paymentRouting.wallet) {
      const wallet = fieldsOf(paymentRouting.wallet);
      const chainName = reader.text(wallet.chainName, "Wallet chain", null);
      const chainConfig = mapChainNameToConfig(chainName);
      planned.push(
        actions.editIssuerWallet({
          address: reader.text(wallet.address, "Wallet address", ""),
          chainId: reader.text(
            wallet.chainId,
            "Wallet chain id",
            chainConfig.chainId,
          ),
          chainName: chainName ?? chainConfig.chainName,
          rpc: reader.text(wallet.rpc, "Wallet RPC", chainConfig.rpc),
        }),
      );
    }
  }

  if (invoiceData.payer) {
    const payer = fieldsOf(invoiceData.payer);
    const address = fieldsOf(payer.address);
    const contactInfo = fieldsOf(payer.contactInfo);
    planned.push(
      actions.editPayer({
        name: reader.text(payer.name, "Payer name", ""),
        country: partyCountry(reader, payer, address, "Payer"),
        streetAddress: reader.text(address.streetAddress, "Payer street", ""),
        extendedAddress: reader.text(
          address.extendedAddress,
          "Payer address line 2",
          "",
        ),
        city: reader.text(address.city, "Payer city", ""),
        postalCode: reader.text(address.postalCode, "Payer postal code", ""),
        stateProvince: reader.text(
          address.stateProvince,
          "Payer state / province",
          "",
        ),
        tel: reader.text(contactInfo.tel, "Payer phone", ""),
        email: reader.text(contactInfo.email, "Payer email", ""),
        id: reader.text(fieldsOf(payer.id).taxId, "Payer tax ID", ""),
      }),
    );

    // Payer payment routing intentionally not dispatched — the payer is the
    // party SENDING funds, so their bank/wallet doesn't belong on the invoice.
  }

  return reader.errors.length > 0
    ? { actions: [], errors: reader.errors }
    : { actions: planned, errors: [] };
}

/**
 * Dispatches all the document actions to apply an (already user-reviewed)
 * invoice payload to the document. Exported so the editor (which now owns
 * the review modal state) can call it from its Accept handler.
 *
 * The whole payload is checked first: when any value is invalid this throws
 * (listing the problems) and dispatches nothing, so an import is never half
 * applied and a retry cannot add lines twice.
 */
export function applyExtractedInvoice(
  dispatch: (action: InvoiceAction) => void,
  invoiceData: Record<string, unknown>,
) {
  const { actions: planned, errors } = prepareExtractedInvoice(invoiceData);
  if (errors.length > 0) {
    const shown = errors.slice(0, 3).join(" ");
    const more = errors.length > 3 ? ` (and ${errors.length - 3} more)` : "";
    throw new Error(`The invoice was not applied. ${shown}${more}`);
  }
  for (const action of planned) dispatch(action);
}

export default function PDFUploader({
  changeDropdownOpen,
  onUploadComplete,
  onLoadingChange,
  onError,
  documentId,
}: PDFUploaderProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // The dropdown may unmount this component while the upload runs, so the
  // optional callbacks carry the loading state and errors to the editor.
  const setLoading = (loading: boolean) => {
    setIsLoading(loading);
    onLoadingChange?.(loading);
  };
  const fail = (message: string) => {
    setError(message);
    onError?.(message);
  };

  const processFile = async (file: File) => {
    try {
      const dataUrl = await readAsDataUrl(file);
      const base64Data = dataUrl.split(",")[1];
      if (!base64Data) {
        throw new Error("Failed to read file");
      }

      const result = await uploadPdfChunked(
        base64Data,
        await findSubgraphUrl("invoice-addon", documentId),
        DEFAULT_PDF_CHUNK_SIZE,
      );

      if (!result.success) {
        throw new Error(
          extractErrorMessage(result.error || "Failed to process PDF"),
        );
      }
      const data = fieldsOf(result.data);
      const review: PDFReviewData = {
        invoiceData: fieldsOf(data.invoiceData),
        warnings: stringsOf(data.warnings),
        invalidFields: stringsOf(data.invalidFields),
        confidence: confidenceOf(data.confidence),
        groundingAvailable: Boolean(data.groundingAvailable),
        retried: Boolean(data.retried),
        truncated: Boolean(data.truncated),
      };
      // Hand the parsed result AND the source File up to the editor before
      // closing the dropdown (the dropdown unmounts this component on close).
      // The editor owns dispatch, so it runs the hash-first attachment flow:
      // dispatch the ref, then upload the bytes.
      onUploadComplete(review, base64Data, file.name, file);
      changeDropdownOpen(false);
    } catch (error) {
      console.error("Error processing PDF:", error);
      fail(
        extractErrorMessage(
          error instanceof Error
            ? error.message
            : "An error occurred while processing the PDF",
        ),
      );
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    event.target.value = ""; // allow selecting the same file again

    // Reject non-PDF / oversized files before the expensive parse + upload.
    const validationError = validatePdfUpload(file);
    if (validationError) {
      fail(validationError);
      return;
    }

    setError(null);
    setLoading(true);
    void processFile(file);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        {/* A button, unlike a label, is reachable from the keyboard. */}
        <button
          type="button"
          role="menuitem"
          disabled={isLoading}
          onClick={() => fileInputRef.current?.click()}
          className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm text-foreground hover:bg-accent focus:bg-accent focus:outline-none cursor-pointer disabled:cursor-wait"
        >
          {isLoading && (
            <LoaderCircle className="w-4 h-4 text-primary animate-spin" />
          )}
          {isLoading ? "Uploading..." : "Upload PDF"}
        </button>
        <input
          ref={fileInputRef}
          id="pdf-upload"
          type="file"
          accept="application/pdf"
          onChange={handleFileChange}
          className="hidden"
          tabIndex={-1}
          disabled={isLoading}
        />

        {error && <p className="text-destructive text-sm mt-2">{error}</p>}
      </div>
    </div>
  );
}

/** The file as a `data:` URL. */
function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Failed to read file"));
    };
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });
}
