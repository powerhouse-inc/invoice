/**
 * The Invoice document model. Each version is a named export, and
 * Invoice is the latest one. The names the latest version's generated
 * code exported come from ./v2/index.ts. Written by ph migrate.
 */
export {
  Invoice,
  invoiceUpgradeManifest,
  InvoiceV1,
  InvoiceV2,
} from "./family.js";

export * from "./v2/index.js";
