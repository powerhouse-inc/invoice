/**
 * Version 2 of the Invoice document model: its metadata, its state
 * types and its operations' inputs. Migrated from the stored specification by
 * ph migrate; with the modules, this file is now the model's source of truth.
 */
import { defineDocumentModel, ph } from "document-model";

export const Status = ph.enum("Status", {
  values: [
    "DRAFT",
    "ISSUED",
    "CANCELLED",
    "ACCEPTED",
    "REJECTED",
    "PAYMENTSCHEDULED",
    "PAYMENTSENT",
    "PAYMENTISSUE",
    "PAYMENTRECEIVED",
    "PAYMENTCLOSED",
  ],
});

export const LegalEntityId = ph.object("LegalEntityId", {
  fields: { taxId: ph.String(), corpRegId: ph.String() },
});

export const InvoiceAddress = ph.object("InvoiceAddress", {
  fields: {
    streetAddress: ph.String(),
    extendedAddress: ph.String(),
    city: ph.String(),
    postalCode: ph.String(),
    country: ph.String(),
    stateProvince: ph.String(),
  },
});

export const ContactInfo = ph.object("ContactInfo", {
  fields: { tel: ph.String(), email: ph.String() },
});

export const InvoiceAccountType = ph.enum("InvoiceAccountType", {
  values: ["CHECKING", "SAVINGS", "TRUST", "WALLET"],
});

export const IntermediaryBank = ph.object("IntermediaryBank", {
  fields: {
    name: ph.String({ required: true }),
    address: ph.ref(InvoiceAddress, { required: true }),
    ABA: ph.String(),
    BIC: ph.String(),
    SWIFT: ph.String(),
    accountNum: ph.String({ required: true }),
    accountType: ph.ref(InvoiceAccountType),
    beneficiary: ph.String(),
    memo: ph.String(),
  },
});

export const Bank = ph.object("Bank", {
  fields: {
    name: ph.String({ required: true }),
    address: ph.ref(InvoiceAddress, { required: true }),
    ABA: ph.String(),
    BIC: ph.String(),
    SWIFT: ph.String(),
    accountNum: ph.String({ required: true }),
    accountType: ph.ref(InvoiceAccountType),
    beneficiary: ph.String(),
    intermediaryBank: ph.ref(IntermediaryBank),
    memo: ph.String(),
  },
});

export const InvoiceWallet = ph.object("InvoiceWallet", {
  fields: {
    rpc: ph.String(),
    chainName: ph.String(),
    chainId: ph.String(),
    address: ph.String(),
  },
});

export const PaymentRouting = ph.object("PaymentRouting", {
  fields: { bank: ph.ref(Bank), wallet: ph.ref(InvoiceWallet) },
});

export const LegalEntity = ph.object("LegalEntity", {
  fields: {
    id: ph.ref(LegalEntityId),
    name: ph.String(),
    address: ph.ref(InvoiceAddress),
    contactInfo: ph.ref(ContactInfo),
    country: ph.String(),
    paymentRouting: ph.ref(PaymentRouting),
  },
});

export const InvoiceTag = ph.object("InvoiceTag", {
  fields: {
    dimension: ph.String({ required: true }),
    value: ph.String({ required: true }),
    label: ph.String(),
  },
});

export const InvoiceLineItem = ph.object("InvoiceLineItem", {
  fields: {
    id: ph.OID({ required: true }),
    description: ph.String({ required: true }),
    taxPercent: ph.Float({ required: true }),
    quantity: ph.Float({ required: true }),
    currency: ph.String({ required: true }),
    unitPriceTaxExcl: ph.Float({ required: true }),
    unitPriceTaxIncl: ph.Float({ required: true }),
    totalPriceTaxExcl: ph.Float({ required: true }),
    totalPriceTaxIncl: ph.Float({ required: true }),
    lineItemTag: ph.list(ph.ref(InvoiceTag, { required: true }), {
      required: true,
    }),
    receipts: ph.list(ph.AttachmentRef({ required: true }), { required: true }),
  },
});

export const Rejection = ph.object("Rejection", {
  fields: {
    id: ph.OID({ required: true }),
    reason: ph.String({ required: true }),
    final: ph.Boolean({ required: true }),
  },
});

export const Payment = ph.object("Payment", {
  fields: {
    id: ph.OID({ required: true }),
    processorRef: ph.String(),
    paymentDate: ph.DateTime(),
    txnRef: ph.String(),
    confirmed: ph.Boolean({ required: true }),
    issue: ph.String(),
    amount: ph.Float(),
  },
});

export const ExportedData = ph.object("ExportedData", {
  fields: {
    timestamp: ph.DateTime(),
    exportedLineItems: ph.list(
      ph.list(ph.String({ required: true }), { required: true }),
      { required: true },
    ),
  },
});

export const ClosureReason = ph.enum("ClosureReason", {
  values: ["UNDERPAID", "OVERPAID", "CANCELLED"],
});

export const InvoiceState = ph.object("InvoiceState", {
  fields: {
    status: ph.ref(Status, { required: true }),
    invoiceNo: ph.String({ required: true }),
    dateIssued: ph.Date(),
    dateDue: ph.Date(),
    dateDelivered: ph.Date(),
    issuer: ph.ref(LegalEntity, { required: true }),
    payer: ph.ref(LegalEntity, { required: true }),
    currency: ph.String({ required: true }),
    lineItems: ph.list(ph.ref(InvoiceLineItem, { required: true }), {
      required: true,
    }),
    totalPriceTaxExcl: ph.Float({ required: true }),
    totalPriceTaxIncl: ph.Float({ required: true }),
    notes: ph.String(),
    rejections: ph.list(ph.ref(Rejection, { required: true }), {
      required: true,
    }),
    payments: ph.list(ph.ref(Payment, { required: true }), { required: true }),
    payAfter: ph.DateTime(),
    invoiceTags: ph.list(ph.ref(InvoiceTag, { required: true }), {
      required: true,
    }),
    exported: ph.ref(ExportedData, { required: true }),
    closureReason: ph.ref(ClosureReason),
    baseInvoice: ph.AttachmentRef(),
    timeTrackingReport: ph.AttachmentRef(),
  },
});

export const Token = ph.object("Token", {
  fields: {
    evmAddress: ph.String(),
    symbol: ph.String(),
    chainName: ph.String(),
    chainId: ph.String(),
    rpc: ph.String(),
  },
});

export const InvoiceAccountTypeInput = ph.enum("InvoiceAccountTypeInput", {
  values: ["CHECKING", "SAVINGS", "TRUST", "WALLET"],
});

export const EditInvoiceInput = ph.input("EditInvoiceInput", {
  fields: {
    invoiceNo: ph.String(),
    dateIssued: ph.String(),
    dateDelivered: ph.String(),
    dateDue: ph.String(),
    currency: ph.String(),
    notes: ph.String(),
  },
});

export const AddPaymentInput = ph.input("AddPaymentInput", {
  fields: {
    id: ph.OID({ required: true }),
    processorRef: ph.String(),
    paymentDate: ph.DateTime(),
    txnRef: ph.String(),
    confirmed: ph.Boolean({ required: true }),
    issue: ph.String(),
  },
});

export const EditPaymentDataInput = ph.input("EditPaymentDataInput", {
  fields: {
    id: ph.OID({ required: true }),
    processorRef: ph.String(),
    paymentDate: ph.DateTime(),
    txnRef: ph.String(),
    // Optional: an edit that omits it keeps the stored value.
    confirmed: ph.Boolean(),
    issue: ph.String(),
  },
});

export const EditStatusInput = ph.input("EditStatusInput", {
  fields: { status: ph.ref(Status, { required: true }) },
});

export const SetExportedDataInput = ph.input("SetExportedDataInput", {
  fields: {
    timestamp: ph.DateTime({ required: true }),
    exportedLineItems: ph.list(
      ph.list(ph.String({ required: true }), { required: true }),
      { required: true },
    ),
  },
});

export const EditIssuerBankInput = ph.input("EditIssuerBankInput", {
  fields: {
    name: ph.String(),
    streetAddress: ph.String(),
    extendedAddress: ph.String(),
    city: ph.String(),
    postalCode: ph.String(),
    country: ph.String(),
    stateProvince: ph.String(),
    ABA: ph.String(),
    BIC: ph.String(),
    SWIFT: ph.String(),
    accountNum: ph.String(),
    accountType: ph.ref(InvoiceAccountTypeInput),
    beneficiary: ph.String(),
    memo: ph.String(),
    nameIntermediary: ph.String(),
    streetAddressIntermediary: ph.String(),
    extendedAddressIntermediary: ph.String(),
    cityIntermediary: ph.String(),
    postalCodeIntermediary: ph.String(),
    countryIntermediary: ph.String(),
    stateProvinceIntermediary: ph.String(),
    ABAIntermediary: ph.String(),
    BICIntermediary: ph.String(),
    SWIFTIntermediary: ph.String(),
    accountNumIntermediary: ph.String(),
    accountTypeIntermediary: ph.ref(InvoiceAccountTypeInput),
    beneficiaryIntermediary: ph.String(),
    memoIntermediary: ph.String(),
  },
});

export const EditIssuerInput = ph.input("EditIssuerInput", {
  fields: {
    id: ph.String(),
    name: ph.String(),
    streetAddress: ph.String(),
    extendedAddress: ph.String(),
    city: ph.String(),
    postalCode: ph.String(),
    country: ph.String(),
    stateProvince: ph.String(),
    tel: ph.String(),
    email: ph.String(),
  },
});

export const EditIssuerWalletInput = ph.input("EditIssuerWalletInput", {
  fields: {
    rpc: ph.String(),
    chainName: ph.String(),
    chainId: ph.String(),
    address: ph.String(),
  },
});

export const EditPayerBankInput = ph.input("EditPayerBankInput", {
  fields: {
    name: ph.String(),
    streetAddress: ph.String(),
    extendedAddress: ph.String(),
    city: ph.String(),
    postalCode: ph.String(),
    country: ph.String(),
    stateProvince: ph.String(),
    ABA: ph.String(),
    BIC: ph.String(),
    SWIFT: ph.String(),
    accountNum: ph.String(),
    accountType: ph.ref(InvoiceAccountTypeInput),
    beneficiary: ph.String(),
    memo: ph.String(),
    nameIntermediary: ph.String(),
    streetAddressIntermediary: ph.String(),
    extendedAddressIntermediary: ph.String(),
    cityIntermediary: ph.String(),
    postalCodeIntermediary: ph.String(),
    countryIntermediary: ph.String(),
    stateProvinceIntermediary: ph.String(),
    ABAIntermediary: ph.String(),
    BICIntermediary: ph.String(),
    SWIFTIntermediary: ph.String(),
    accountNumIntermediary: ph.String(),
    accountTypeIntermediary: ph.ref(InvoiceAccountTypeInput),
    beneficiaryIntermediary: ph.String(),
    memoIntermediary: ph.String(),
  },
});

export const EditPayerInput = ph.input("EditPayerInput", {
  fields: {
    id: ph.String(),
    name: ph.String(),
    streetAddress: ph.String(),
    extendedAddress: ph.String(),
    city: ph.String(),
    postalCode: ph.String(),
    country: ph.String(),
    stateProvince: ph.String(),
    tel: ph.String(),
    email: ph.String(),
  },
});

export const EditPayerWalletInput = ph.input("EditPayerWalletInput", {
  fields: {
    rpc: ph.String(),
    chainName: ph.String(),
    chainId: ph.String(),
    address: ph.String(),
  },
});

/**
 * A new line: its quantity and one price; the reducer derives the other three
 * prices. More than one price is accepted only when they agree. The tax rate
 * defaults to 0.
 */
export const AddLineItemInput = ph.input("AddLineItemInput", {
  fields: {
    id: ph.OID({ required: true }),
    description: ph.String({ required: true }),
    taxPercent: ph.Float(),
    quantity: ph.Float({ required: true }),
    currency: ph.String({ required: true }),
    unitPriceTaxExcl: ph.Float(),
    unitPriceTaxIncl: ph.Float(),
    totalPriceTaxExcl: ph.Float(),
    totalPriceTaxIncl: ph.Float(),
  },
});

export const DeleteLineItemInput = ph.input("DeleteLineItemInput", {
  fields: { id: ph.OID({ required: true }) },
});

/**
 * Changes to a line. A new quantity, tax rate or price reprices it: the price
 * sent is kept and the others are derived; with none sent, the unit price
 * excluding tax is kept.
 */
export const EditLineItemInput = ph.input("EditLineItemInput", {
  fields: {
    id: ph.OID({ required: true }),
    description: ph.String(),
    taxPercent: ph.Float(),
    quantity: ph.Float(),
    currency: ph.String(),
    unitPriceTaxExcl: ph.Float(),
    unitPriceTaxIncl: ph.Float(),
    totalPriceTaxExcl: ph.Float(),
    totalPriceTaxIncl: ph.Float(),
  },
});

export const SetInvoiceTagInput = ph.input("SetInvoiceTagInput", {
  fields: {
    dimension: ph.String({ required: true }),
    value: ph.String({ required: true }),
    label: ph.String(),
  },
});

export const SetLineItemTagInput = ph.input("SetLineItemTagInput", {
  fields: {
    lineItemId: ph.OID({ required: true }),
    dimension: ph.String({ required: true }),
    value: ph.String({ required: true }),
    label: ph.String(),
  },
});

export const AcceptInput = ph.input("AcceptInput", {
  fields: { payAfter: ph.DateTime() },
});

export const CancelInput = ph.input("CancelInput", {
  fields: {},
});

export const ClosureReasonInput = ph.enum("ClosureReasonInput", {
  values: ["UNDERPAID", "OVERPAID", "CANCELLED"],
});

export const ClosePaymentInput = ph.input("ClosePaymentInput", {
  fields: { closureReason: ph.ref(ClosureReasonInput) },
});

export const ConfirmPaymentInput = ph.input("ConfirmPaymentInput", {
  fields: {
    id: ph.OID({ required: true }),
    amount: ph.Float({ required: true }),
  },
});

export const IssueInput = ph.input("IssueInput", {
  fields: {
    invoiceNo: ph.String({ required: true }),
    dateIssued: ph.String({ required: true }),
  },
});

export const ReapprovePaymentInput = ph.input("ReapprovePaymentInput", {
  fields: {},
});

export const RegisterPaymentTxInput = ph.input("RegisterPaymentTxInput", {
  fields: {
    id: ph.OID({ required: true }),
    timestamp: ph.DateTime({ required: true }),
    txRef: ph.String({ required: true }),
  },
});

export const ReinstateInput = ph.input("ReinstateInput", {
  fields: {},
});

export const RejectInput = ph.input("RejectInput", {
  fields: {
    id: ph.OID({ required: true }),
    reason: ph.String({ required: true }),
    final: ph.Boolean({ required: true }),
  },
});

export const ReportPaymentIssueInput = ph.input("ReportPaymentIssueInput", {
  fields: {
    id: ph.OID({ required: true }),
    issue: ph.String({ required: true }),
  },
});

export const ResetInput = ph.input("ResetInput", {
  fields: {},
});

export const SchedulePaymentInput = ph.input("SchedulePaymentInput", {
  fields: {
    id: ph.OID({ required: true }),
    processorRef: ph.String({ required: true }),
    paymentDate: ph.DateTime(),
  },
});

export const SetTimeTrackingReportInput = ph.input(
  "SetTimeTrackingReportInput",
  { fields: { timeTrackingReport: ph.AttachmentRef() } },
);

export const SetBaseInvoiceInput = ph.input("SetBaseInvoiceInput", {
  fields: { baseInvoice: ph.AttachmentRef() },
});

export const AddLineItemReceiptInput = ph.input("AddLineItemReceiptInput", {
  fields: {
    lineItemId: ph.OID({ required: true }),
    receipt: ph.AttachmentRef({ required: true }),
  },
});

export const RemoveLineItemReceiptInput = ph.input(
  "RemoveLineItemReceiptInput",
  {
    fields: {
      lineItemId: ph.OID({ required: true }),
      receipt: ph.AttachmentRef({ required: true }),
    },
  },
);

export const invoiceModel = defineDocumentModel({
  id: "powerhouse/invoice",
  name: "Invoice",
  description:
    "The Invoice document model that allows a contributor to request compensation based on their contributions.",
  extension: "",
  version: 2,
  author: { name: "Powerhouse", website: "https://powerhouse.io" },

  scopes: {
    auxiliaryTypes: [Token],
    global: {
      schema: InvoiceState,
      initialValue: {
        status: "DRAFT",
        invoiceNo: "",
        dateIssued: null,
        dateDue: null,
        dateDelivered: null,
        issuer: {
          id: null,
          name: null,
          address: null,
          contactInfo: null,
          country: null,
          paymentRouting: null,
        },
        payer: {
          id: null,
          name: null,
          address: null,
          contactInfo: null,
          country: null,
          paymentRouting: null,
        },
        currency: "",
        lineItems: [],
        totalPriceTaxExcl: 0,
        totalPriceTaxIncl: 0,
        notes: null,
        rejections: [],
        payments: [],
        payAfter: null,
        invoiceTags: [],
        exported: {
          timestamp: null,
          exportedLineItems: [],
        },
        closureReason: null,
        baseInvoice: null,
        timeTrackingReport: null,
      },
    },
  },
});
