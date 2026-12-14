/**
 * The types of the invoice-addon subgraph, as `ph` descriptors.
 */
import { hostScalars, ph } from "document-model";

export const UploadInvoicePdfChunkOutput = ph.object(
  "UploadInvoicePdfChunkOutput",
  {
    description: "Output type for PDF chunk upload",
    fields: {
      success: ph.Boolean({ required: true }),
      data: hostScalars.JSONObject(),
      error: ph.String(),
    },
  },
);

export const CreateRequestFinancePaymentOutput = ph.object(
  "CreateRequestFinancePaymentOutput",
  {
    description: "Output type for request finance payment",
    fields: {
      success: ph.Boolean({ required: true }),
      data: hostScalars.JSONObject(),
      error: ph.String(),
    },
  },
);

export const ProcessGnosisPaymentOutput = ph.object(
  "ProcessGnosisPaymentOutput",
  {
    description: "Output type for process gnosis payment",
    fields: {
      success: ph.Boolean({ required: true }),
      data: hostScalars.JSONObject(),
      error: ph.String(),
    },
  },
);
