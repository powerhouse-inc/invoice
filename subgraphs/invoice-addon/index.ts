import {
  Invoice_createRequestFinancePayment,
  Invoice_processGnosisPayment,
  Invoice_uploadInvoicePdfChunk,
} from "./customResolvers.js";
import {
  AuthenticationRequiredError,
  ForbiddenError,
  Subgraph,
  type Context,
  type SchemaBuilder,
  type SubgraphSchemaEntry,
} from "@powerhousedao/reactor-api";
import { hostScalars, ph } from "document-model";
import { offerAssistant } from "./assistant.js";
import {
  CreateRequestFinancePaymentOutput,
  ProcessGnosisPaymentOutput,
  UploadInvoicePdfChunkOutput,
} from "./schema.js";

/** The addresses in `INVOICE_PAYERS`, in lowercase. */
function payers(): string[] {
  return (process.env.INVOICE_PAYERS ?? "")
    .split(",")
    .map((address) => address.trim().toLowerCase())
    .filter(Boolean);
}

export class InvoiceAddonSubgraph extends Subgraph {
  static override readonly subgraphName = "invoice-addon";
  additionalContextFields = {};
  onSetup() {
    offerAssistant();
    return Promise.resolve();
  }
  async onDisconnect() {}

  /**
   * A payment spends the company's money, so access to an invoice isn't enough:
   * anyone who signs in may create documents, and so own an invoice. Only an
   * admin of this Switchboard or an address in `INVOICE_PAYERS` may request
   * one. Without sign-in (the `OPEN` policy) every caller counts as an admin.
   */
  assertCanPay(request: Context): void {
    const address = request.user?.address;
    if (this.authorizationService.isSupremeAdmin(address)) return;
    if (address && payers().includes(address.toLowerCase())) return;
    if (!address) throw new AuthenticationRequiredError("to request payments");
    throw new ForbiddenError(
      "to request payments. An admin can add your address to INVOICE_PAYERS",
    );
  }

  /** A PDF import costs AI credits: for whoever may create documents here. */
  assertCanImport(request: Context): void {
    const address = request.user?.address;
    if (this.authorizationService.canCreate(address)) return;
    if (!address) throw new AuthenticationRequiredError("to import a PDF");
    throw new ForbiddenError("to import a PDF");
  }

  static override getSchema(
    schema: SchemaBuilder<InvoiceAddonSubgraph>,
  ): readonly SubgraphSchemaEntry<InvoiceAddonSubgraph>[] {
    return [
      schema.root("mutation", { description: "Subgraph definition" }),
      schema.mutation("Invoice_processGnosisPayment", {
        args: {
          chainName: ph.String({ required: true }),
          paymentDetails: hostScalars.JSONObject({ required: true }),
          invoiceNo: ph.String({ required: true }),
        },
        type: ph.ref(ProcessGnosisPaymentOutput),
        resolve: ({ parent, args, request, subgraph }) => {
          subgraph.assertCanPay(request);
          return Invoice_processGnosisPayment(parent, args);
        },
      }),
      schema.mutation("Invoice_createRequestFinancePayment", {
        args: { paymentData: hostScalars.JSONObject({ required: true }) },
        type: ph.ref(CreateRequestFinancePaymentOutput),
        resolve: ({ parent, args, request, subgraph }) => {
          subgraph.assertCanPay(request);
          return Invoice_createRequestFinancePayment(parent, args);
        },
      }),
      schema.mutation("Invoice_uploadInvoicePdfChunk", {
        args: {
          chunk: ph.String({ required: true }),
          chunkIndex: ph.Int({ required: true }),
          totalChunks: ph.Int({ required: true }),
          fileName: ph.String({ required: true }),
          sessionId: ph.String({ required: true }),
        },
        type: ph.ref(UploadInvoicePdfChunkOutput),
        resolve: ({ parent, args, request, subgraph }) => {
          subgraph.assertCanImport(request);
          return Invoice_uploadInvoicePdfChunk(parent, args);
        },
      }),
    ];
  }
}
