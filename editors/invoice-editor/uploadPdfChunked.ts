/**
 * Uploads a base64-encoded PDF to the invoice-addon subgraph in chunks
 * (`Invoice_uploadInvoicePdfChunk`); the last chunk's response carries the
 * extraction result.
 */

import { getSubgraphUrl } from "../shared/graphql.js";

const GRAPHQL_URL = getSubgraphUrl("invoice-addon");

/** The largest chunk the server accepts, in base64 characters. */
export const MAX_PDF_CHUNK_SIZE = 600_000;
/** The most chunks the server accepts for one upload. */
export const MAX_PDF_CHUNKS = 1000;
/** 512 KB of base64 per request: a 15 MB PDF takes about 40 requests. */
export const DEFAULT_PDF_CHUNK_SIZE = 512 * 1024;

/** 30 s per chunk; 2 minutes for the last, when the extraction runs. */
const CHUNK_TIMEOUT_MS = 30_000;
const LAST_CHUNK_TIMEOUT_MS = 120_000;

/** The `Invoice_uploadInvoicePdfChunk` payload returned by the server. */
export interface UploadPdfChunkResult {
  success: boolean;
  /** Extraction result JSON (sent with the last chunk); unvalidated. */
  data?: unknown;
  error?: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/**
 * Reads `data.Invoice_uploadInvoicePdfChunk` from a raw GraphQL response
 * body, or `undefined` when the response has no such payload.
 */
function readChunkResult(body: unknown): UploadPdfChunkResult | undefined {
  if (!isRecord(body) || !isRecord(body.data)) return undefined;
  const payload = body.data.Invoice_uploadInvoicePdfChunk;
  if (!isRecord(payload)) return undefined;
  return {
    success: Boolean(payload.success),
    data: payload.data,
    error: typeof payload.error === "string" ? payload.error : null,
  };
}

/** The first GraphQL error message of a response body, if it has errors. */
function readGraphQLError(body: unknown): string | undefined {
  if (!isRecord(body) || !Array.isArray(body.errors)) return undefined;
  const errors: unknown[] = body.errors;
  const first = errors[0];
  if (isRecord(first) && typeof first.message === "string") {
    return first.message;
  }
  return errors.length > 0 ? "The server reported an error" : undefined;
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown;
  } catch {
    return undefined;
  }
}

const UPLOAD_MUTATION = `
  mutation Invoice_uploadInvoicePdfChunk(
    $chunk: String!
    $chunkIndex: Int!
    $totalChunks: Int!
    $fileName: String!
    $sessionId: String!
  ) {
    Invoice_uploadInvoicePdfChunk(
      chunk: $chunk
      chunkIndex: $chunkIndex
      totalChunks: $totalChunks
      fileName: $fileName
      sessionId: $sessionId
    ) {
      success
      data
      error
    }
  }
`;

/**
 * Uploads `pdfData` (base64) chunk by chunk and resolves with the last
 * chunk's result. It stops at the first chunk that fails (HTTP error,
 * GraphQL error, `success: false`, timeout or network error) and resolves
 * with `success: false` and the reason; it never rejects.
 *
 * @param pdfData Base64 encoded PDF data
 * @param endpoint GraphQL endpoint
 * @param chunkSize Characters per chunk (default 512 KB, at most 600,000)
 * @param onProgress Called with the percentage uploaded after each chunk
 * @param signal Cancels the upload; it then resolves with "Upload cancelled"
 */
export async function uploadPdfChunked(
  pdfData: string,
  endpoint: string = GRAPHQL_URL,
  chunkSize: number = DEFAULT_PDF_CHUNK_SIZE,
  onProgress?: (progress: number) => void,
  signal?: AbortSignal,
): Promise<UploadPdfChunkResult> {
  const size = Math.min(
    Math.max(1, Math.floor(chunkSize) || DEFAULT_PDF_CHUNK_SIZE),
    MAX_PDF_CHUNK_SIZE,
  );
  const totalChunks = Math.ceil(pdfData.length / size);
  if (totalChunks === 0) {
    return { success: false, error: "The PDF is empty" };
  }
  if (totalChunks > MAX_PDF_CHUNKS) {
    return { success: false, error: "The PDF is too large to upload" };
  }

  // Generate a unique session ID for this upload
  const sessionId = `upload_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`;
  const fileName = `invoice_${Date.now()}.pdf`;
  const cancelled: UploadPdfChunkResult = {
    success: false,
    error: "Upload cancelled",
  };

  for (let i = 0; i < totalChunks; i++) {
    if (signal?.aborted) return cancelled;
    const isLast = i === totalChunks - 1;
    const chunk = pdfData.substring(i * size, (i + 1) * size);
    const where = `chunk ${i + 1} of ${totalChunks}`;

    const controller = new AbortController();
    const abortFromCaller = () => controller.abort();
    signal?.addEventListener("abort", abortFromCaller, { once: true });
    const timeout = { fired: false };
    const timeoutId = setTimeout(
      () => {
        timeout.fired = true;
        controller.abort();
      },
      isLast ? LAST_CHUNK_TIMEOUT_MS : CHUNK_TIMEOUT_MS,
    );

    let result: UploadPdfChunkResult | undefined;
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          query: UPLOAD_MUTATION,
          variables: { chunk, chunkIndex: i, totalChunks, fileName, sessionId },
        }),
      });
      const body = await readJson(response);
      const graphQLError = readGraphQLError(body);
      if (!response.ok) {
        return {
          success: false,
          error: `Upload failed at ${where}: ${graphQLError ?? `HTTP ${response.status}`}`,
        };
      }
      if (graphQLError) {
        return { success: false, error: graphQLError };
      }
      result = readChunkResult(body);
    } catch (error) {
      if (signal?.aborted) return cancelled;
      return {
        success: false,
        error: timeout.fired
          ? `Upload timed out at ${where}`
          : `Upload failed at ${where}: ${error instanceof Error ? error.message : "network error"}`,
      };
    } finally {
      clearTimeout(timeoutId);
      signal?.removeEventListener("abort", abortFromCaller);
    }

    if (!result) {
      return {
        success: false,
        error: `Unexpected response from the server at ${where}`,
      };
    }
    if (!result.success) {
      return {
        ...result,
        error: result.error || `The server rejected ${where}`,
      };
    }

    onProgress?.(((i + 1) / totalChunks) * 100);
    if (isLast) return result;
  }

  return { success: false, error: "Failed to upload all chunks" };
}
