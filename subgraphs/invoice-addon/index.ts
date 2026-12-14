import {
  Invoice_createRequestFinancePayment,
  Invoice_processGnosisPayment,
  Invoice_uploadInvoicePdfChunk,
} from "./customResolvers.js";
import {
  Subgraph,
  type SchemaBuilder,
  type SubgraphSchemaEntry,
} from "@powerhousedao/reactor-api";
import { hostScalars, ph } from "document-model";
import {
  CreateRequestFinancePaymentOutput,
  ProcessGnosisPaymentOutput,
  UploadInvoicePdfChunkOutput,
} from "./schema.js";

export class InvoiceAddonSubgraph extends Subgraph {
  static override readonly subgraphName = "invoice-addon";
  additionalContextFields = {};
  async onSetup() {}
  async onDisconnect() {}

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
        resolve: ({ parent, args }) =>
          Invoice_processGnosisPayment(parent, args),
      }),
      schema.mutation("Invoice_createRequestFinancePayment", {
        args: { paymentData: hostScalars.JSONObject({ required: true }) },
        type: ph.ref(CreateRequestFinancePaymentOutput),
        resolve: ({ parent, args }) =>
          Invoice_createRequestFinancePayment(parent, args),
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
        resolve: ({ parent, args }) =>
          Invoice_uploadInvoicePdfChunk(parent, args),
      }),
    ];
  }
}
