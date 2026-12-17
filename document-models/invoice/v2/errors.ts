/**
 * The operation errors of version 2 of powerhouse/invoice.
 * Each operation lists the errors it throws.
 */
import { ph } from "document-model";

export const TimeTrackingReportNotEditableError = ph.error(
  "TimeTrackingReportNotEditableError",
  {
    code: "TIME_TRACKING_REPORT_NOT_EDITABLE",
    description:
      "Rejected because the invoice status does not permit content edits. Only DRAFT and REJECTED invoices may be edited.",
  },
);

export const BaseInvoiceNotEditableError = ph.error(
  "BaseInvoiceNotEditableError",
  {
    code: "BASE_INVOICE_NOT_EDITABLE",
    description:
      "Rejected because the invoice status does not permit content edits. Only DRAFT and REJECTED invoices may be edited.",
  },
);

export const ReceiptNotAddableError = ph.error("ReceiptNotAddableError", {
  code: "RECEIPT_NOT_ADDABLE",
  description:
    "Rejected because the invoice status does not permit content edits. Only DRAFT and REJECTED invoices may be edited.",
});

export const ReceiptNotRemovableError = ph.error("ReceiptNotRemovableError", {
  code: "RECEIPT_NOT_REMOVABLE",
  description:
    "Rejected because the invoice status does not permit content edits. Only DRAFT and REJECTED invoices may be edited.",
});

export const InvoiceNotEditableError = ph.error("InvoiceNotEditableError", {
  code: "INVOICE_NOT_EDITABLE",
  description:
    "Rejected because the invoice status does not permit content edits. Only DRAFT and REJECTED invoices may be edited.",
});

export const LineItemNotAddableError = ph.error("LineItemNotAddableError", {
  code: "LINE_ITEM_NOT_ADDABLE",
  description:
    "Rejected because the invoice status does not permit content edits. Only DRAFT and REJECTED invoices may be edited.",
});

export const LineItemPriceError = ph.error("LineItemPriceError", {
  code: "LINE_ITEM_PRICE_INVALID",
  description:
    "Rejected because a quantity, tax rate or price is missing or unusable: a new line needs a quantity and one price, numbers must be finite, tax 0 or more, and a total price needs a quantity other than 0.",
});

export const LineItemPriceConflictError = ph.error(
  "LineItemPriceConflictError",
  {
    code: "LINE_ITEM_PRICE_CONFLICT",
    description:
      "Rejected because several prices were sent and they disagree. Send one price; the reducer derives the others.",
  },
);

export const LineItemNotDeletableError = ph.error("LineItemNotDeletableError", {
  code: "LINE_ITEM_NOT_DELETABLE",
  description:
    "Rejected because the invoice status does not permit content edits. Only DRAFT and REJECTED invoices may be edited.",
});

export const LineItemNotEditableError = ph.error("LineItemNotEditableError", {
  code: "LINE_ITEM_NOT_EDITABLE",
  description:
    "Rejected because the invoice status does not permit content edits. Only DRAFT and REJECTED invoices may be edited.",
});

export const IssuerBankNotEditableError = ph.error(
  "IssuerBankNotEditableError",
  {
    code: "ISSUER_BANK_NOT_EDITABLE",
    description:
      "Rejected because the invoice status does not permit content edits. Only DRAFT and REJECTED invoices may be edited.",
  },
);

export const IssuerNotEditableError = ph.error("IssuerNotEditableError", {
  code: "ISSUER_NOT_EDITABLE",
  description:
    "Rejected because the invoice status does not permit content edits. Only DRAFT and REJECTED invoices may be edited.",
});

export const IssuerWalletNotEditableError = ph.error(
  "IssuerWalletNotEditableError",
  {
    code: "ISSUER_WALLET_NOT_EDITABLE",
    description:
      "Rejected because the invoice status does not permit content edits. Only DRAFT and REJECTED invoices may be edited.",
  },
);

export const PayerBankNotEditableError = ph.error("PayerBankNotEditableError", {
  code: "PAYER_BANK_NOT_EDITABLE",
  description:
    "Rejected because the invoice status does not permit content edits. Only DRAFT and REJECTED invoices may be edited.",
});

export const PayerNotEditableError = ph.error("PayerNotEditableError", {
  code: "PAYER_NOT_EDITABLE",
  description:
    "Rejected because the invoice status does not permit content edits. Only DRAFT and REJECTED invoices may be edited.",
});

export const PayerWalletNotEditableError = ph.error(
  "PayerWalletNotEditableError",
  {
    code: "PAYER_WALLET_NOT_EDITABLE",
    description:
      "Rejected because the invoice status does not permit content edits. Only DRAFT and REJECTED invoices may be edited.",
  },
);
