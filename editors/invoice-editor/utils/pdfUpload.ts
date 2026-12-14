/** Maximum size for any uploaded file (PDF invoice, time tracking report, receipt). */
export const MAX_UPLOAD_MB = 15;
const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;

function checkSize(file: File): string | null {
  if (file.size > MAX_UPLOAD_BYTES) {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    return `File is too large (${mb} MB). Maximum is ${MAX_UPLOAD_MB} MB.`;
  }
  return null;
}

/** The lower-cased extension of `name`, with its dot (`".pdf"`), or `""`. */
function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot < 0 ? "" : name.slice(dot).toLowerCase();
}

/**
 * Validates a PDF-only upload (invoice / time tracking report). Returns a
 * human-readable error message, or `null` when the file passes.
 *
 * The input `accept` attribute is only a picker hint, so the type is enforced
 * here, and both the MIME type the browser reports and the extension must say
 * PDF: the type is what the file is stored and later served with, so a file
 * whose type is not `application/pdf` (an HTML page renamed to `x.pdf`, say)
 * is refused.
 */
export function validatePdfUpload(file: File): string | null {
  const isPdf =
    file.type === "application/pdf" && extensionOf(file.name) === ".pdf";
  if (!isPdf) return "Only PDF files are supported.";
  return checkSize(file);
}

/** Receipt MIME types, each with the extensions a file of that type may have. */
const RECEIPT_TYPES: Readonly<Record<string, readonly string[]>> = {
  "application/pdf": [".pdf"],
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"],
  "image/gif": [".gif"],
  "image/avif": [".avif"],
};

/** The `accept` attribute for a receipt file input. */
export const RECEIPT_ACCEPT = Object.keys(RECEIPT_TYPES).join(",");

/**
 * Validates an expense-receipt upload: a PDF or a JPEG/PNG/GIF/AVIF image.
 * Returns a human-readable error message, or `null` when the file passes. The
 * reported MIME type must be one of those, and the extension must match it.
 */
export function validateReceiptUpload(file: File): string | null {
  const extensions = Object.hasOwn(RECEIPT_TYPES, file.type)
    ? RECEIPT_TYPES[file.type]
    : undefined;
  if (!extensions?.includes(extensionOf(file.name))) {
    return "Only PDF, JPEG, PNG, GIF, or AVIF files are supported.";
  }
  return checkSize(file);
}
