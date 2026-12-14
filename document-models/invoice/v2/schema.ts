/**
 * Version 2 of the Invoice document model, under the names
 * its generated code exported, for the editors, processors and tests that
 * use them. The types and schemas, which read only ./definition.ts.
 * Written by ph migrate. New code can use InvoiceV2 and
 * DocumentOf<typeof InvoiceV2> from the model instead.
 */
import {
  BaseDocumentHeaderSchema,
  BaseDocumentStateSchema,
  type InputOf,
  type SourceOf,
} from "document-model";
import { z } from "zod";
import * as declared from "./definition.js";

export const invoiceDocumentType = "powerhouse/invoice";

type Mutable<T> = T extends readonly (infer TItem)[]
  ? Mutable<TItem>[]
  : T extends object
    ? { -readonly [K in keyof T]: Mutable<T[K]> }
    : T;

export type InvoiceState = Mutable<SourceOf<typeof declared.InvoiceState>>;

export type ClosureReason = Mutable<SourceOf<typeof declared.ClosureReason>>;

export type Rejection = Mutable<SourceOf<typeof declared.Rejection>>;

export type ExportedData = Mutable<SourceOf<typeof declared.ExportedData>>;

export type Payment = Mutable<SourceOf<typeof declared.Payment>>;

export type Token = Mutable<SourceOf<typeof declared.Token>>;

export type LegalEntity = Mutable<SourceOf<typeof declared.LegalEntity>>;

export type Address = Mutable<SourceOf<typeof declared.InvoiceAddress>>;

export type ContactInfo = Mutable<SourceOf<typeof declared.ContactInfo>>;

export type PaymentRouting = Mutable<SourceOf<typeof declared.PaymentRouting>>;

export type Bank = Mutable<SourceOf<typeof declared.Bank>>;

export type IntermediaryBank = Mutable<
  SourceOf<typeof declared.IntermediaryBank>
>;

export type InvoiceWallet = Mutable<SourceOf<typeof declared.InvoiceWallet>>;

export type InvoiceLineItem = Mutable<
  SourceOf<typeof declared.InvoiceLineItem>
>;

export type InvoiceTag = Mutable<SourceOf<typeof declared.InvoiceTag>>;

export type LegalEntityId = Mutable<SourceOf<typeof declared.LegalEntityId>>;

export type Status = Mutable<SourceOf<typeof declared.Status>>;

export type InvoiceAccountType = Mutable<
  SourceOf<typeof declared.InvoiceAccountType>
>;

export type InvoiceAccountTypeInput = Mutable<
  SourceOf<typeof declared.InvoiceAccountTypeInput>
>;

export type EditInvoiceInput = InputOf<typeof declared.EditInvoiceInput>;

export type AddPaymentInput = InputOf<typeof declared.AddPaymentInput>;

export type EditPaymentDataInput = InputOf<
  typeof declared.EditPaymentDataInput
>;

export type EditStatusInput = InputOf<typeof declared.EditStatusInput>;

export type SetExportedDataInput = InputOf<
  typeof declared.SetExportedDataInput
>;

export type EditIssuerBankInput = InputOf<typeof declared.EditIssuerBankInput>;

export type EditIssuerInput = InputOf<typeof declared.EditIssuerInput>;

export type EditIssuerWalletInput = InputOf<
  typeof declared.EditIssuerWalletInput
>;

export type EditPayerBankInput = InputOf<typeof declared.EditPayerBankInput>;

export type EditPayerInput = InputOf<typeof declared.EditPayerInput>;

export type EditPayerWalletInput = InputOf<
  typeof declared.EditPayerWalletInput
>;

export type AddLineItemInput = InputOf<typeof declared.AddLineItemInput>;

export type DeleteLineItemInput = InputOf<typeof declared.DeleteLineItemInput>;

export type EditLineItemInput = InputOf<typeof declared.EditLineItemInput>;

export type SetInvoiceTagInput = InputOf<typeof declared.SetInvoiceTagInput>;

export type SetLineItemTagInput = InputOf<typeof declared.SetLineItemTagInput>;

export type AcceptInput = InputOf<typeof declared.AcceptInput>;

export type CancelInput = InputOf<typeof declared.CancelInput>;

export type ClosePaymentInput = InputOf<typeof declared.ClosePaymentInput>;

export type ClosureReasonInput = Mutable<
  SourceOf<typeof declared.ClosureReasonInput>
>;

export type ConfirmPaymentInput = InputOf<typeof declared.ConfirmPaymentInput>;

export type IssueInput = InputOf<typeof declared.IssueInput>;

export type ReapprovePaymentInput = InputOf<
  typeof declared.ReapprovePaymentInput
>;

export type RegisterPaymentTxInput = InputOf<
  typeof declared.RegisterPaymentTxInput
>;

export type ReinstateInput = InputOf<typeof declared.ReinstateInput>;

export type RejectInput = InputOf<typeof declared.RejectInput>;

export type ReportPaymentIssueInput = InputOf<
  typeof declared.ReportPaymentIssueInput
>;

export type ResetInput = InputOf<typeof declared.ResetInput>;

export type SchedulePaymentInput = InputOf<
  typeof declared.SchedulePaymentInput
>;

export type SetTimeTrackingReportInput = InputOf<
  typeof declared.SetTimeTrackingReportInput
>;

export type SetBaseInvoiceInput = InputOf<typeof declared.SetBaseInvoiceInput>;

export type AddLineItemReceiptInput = InputOf<
  typeof declared.AddLineItemReceiptInput
>;

export type RemoveLineItemReceiptInput = InputOf<
  typeof declared.RemoveLineItemReceiptInput
>;

export const InvoiceDocumentHeaderSchema = BaseDocumentHeaderSchema.extend({
  documentType: z.literal(invoiceDocumentType),
});

export const InvoicePHStateSchema = BaseDocumentStateSchema.extend({
  global: declared.InvoiceState.validator,
});

export const InvoiceDocumentSchema = z.object({
  header: InvoiceDocumentHeaderSchema,
  state: InvoicePHStateSchema,
  initialState: InvoicePHStateSchema,
});

export type Maybe<T> = T | null | undefined;

export type InputMaybe<T> = T | null | undefined;

export type Exact<T extends { [key: string]: unknown }> = {
  [K in keyof T]: T[K];
};

export type MakeOptional<T, K extends keyof T> = Omit<T, K> & {
  [SubKey in K]?: Maybe<T[SubKey]>;
};

export type MakeMaybe<T, K extends keyof T> = Omit<T, K> & {
  [SubKey in K]: Maybe<T[SubKey]>;
};

export type MakeEmpty<
  T extends { [key: string]: unknown },
  K extends keyof T,
> = { [_ in K]?: never };

export type Incremental<T> =
  | T
  | {
      [P in keyof T]?: P extends " $fragmentName" | "__typename" ? T[P] : never;
    };

export type Scalars = {
  ID: { input: string; output: string };
  String: { input: string; output: string };
  Boolean: { input: boolean; output: boolean };
  Int: { input: number; output: number };
  Float: { input: number; output: number };
  Amount: {
    input: { unit?: string; value?: number };
    output: { unit?: string; value?: number };
  };
  Amount_Crypto: {
    input: { unit: string; value: string };
    output: { unit: string; value: string };
  };
  Amount_Currency: {
    input: { unit: string; value: string };
    output: { unit: string; value: string };
  };
  Amount_Fiat: {
    input: { unit: string; value: number };
    output: { unit: string; value: number };
  };
  Amount_Money: { input: number; output: number };
  Amount_Percentage: { input: number; output: number };
  Amount_Tokens: { input: number; output: number };
  AttachmentRef: {
    input: `attachment://v${number}:${string}`;
    output: `attachment://v${number}:${string}`;
  };
  Currency: { input: string; output: string };
  Date: { input: string; output: string };
  DateTime: { input: string; output: string };
  EmailAddress: { input: string; output: string };
  EthereumAddress: { input: string; output: string };
  OID: { input: string; output: string };
  OLabel: { input: string; output: string };
  PHID: { input: string; output: string };
  URL: { input: string; output: string };
  Unknown: { input: unknown; output: unknown };
  Upload: { input: File; output: File };
};

export function AcceptInputSchema(): z.ZodObject<Properties<AcceptInput>> {
  return declared.AcceptInput.validator as unknown as z.ZodObject<
    Properties<AcceptInput>
  >;
}

export function AddLineItemInputSchema(): z.ZodObject<
  Properties<AddLineItemInput>
> {
  return declared.AddLineItemInput.validator as unknown as z.ZodObject<
    Properties<AddLineItemInput>
  >;
}

export function AddLineItemReceiptInputSchema(): z.ZodObject<
  Properties<AddLineItemReceiptInput>
> {
  return declared.AddLineItemReceiptInput.validator as unknown as z.ZodObject<
    Properties<AddLineItemReceiptInput>
  >;
}

export function AddPaymentInputSchema(): z.ZodObject<
  Properties<AddPaymentInput>
> {
  return declared.AddPaymentInput.validator as unknown as z.ZodObject<
    Properties<AddPaymentInput>
  >;
}

export function AddressSchema(): z.ZodObject<Properties<Address>> {
  return declared.InvoiceAddress.validator as unknown as z.ZodObject<
    Properties<Address>
  >;
}

export function BankSchema(): z.ZodObject<Properties<Bank>> {
  return declared.Bank.validator as unknown as z.ZodObject<Properties<Bank>>;
}

export function CancelInputSchema(): z.ZodObject<Properties<CancelInput>> {
  return declared.CancelInput.validator as unknown as z.ZodObject<
    Properties<CancelInput>
  >;
}

export function ClosePaymentInputSchema(): z.ZodObject<
  Properties<ClosePaymentInput>
> {
  return declared.ClosePaymentInput.validator as unknown as z.ZodObject<
    Properties<ClosePaymentInput>
  >;
}

export function ConfirmPaymentInputSchema(): z.ZodObject<
  Properties<ConfirmPaymentInput>
> {
  return declared.ConfirmPaymentInput.validator as unknown as z.ZodObject<
    Properties<ConfirmPaymentInput>
  >;
}

export function ContactInfoSchema(): z.ZodObject<Properties<ContactInfo>> {
  return declared.ContactInfo.validator as unknown as z.ZodObject<
    Properties<ContactInfo>
  >;
}

export function DeleteLineItemInputSchema(): z.ZodObject<
  Properties<DeleteLineItemInput>
> {
  return declared.DeleteLineItemInput.validator as unknown as z.ZodObject<
    Properties<DeleteLineItemInput>
  >;
}

export function EditInvoiceInputSchema(): z.ZodObject<
  Properties<EditInvoiceInput>
> {
  return declared.EditInvoiceInput.validator as unknown as z.ZodObject<
    Properties<EditInvoiceInput>
  >;
}

export function EditIssuerBankInputSchema(): z.ZodObject<
  Properties<EditIssuerBankInput>
> {
  return declared.EditIssuerBankInput.validator as unknown as z.ZodObject<
    Properties<EditIssuerBankInput>
  >;
}

export function EditIssuerInputSchema(): z.ZodObject<
  Properties<EditIssuerInput>
> {
  return declared.EditIssuerInput.validator as unknown as z.ZodObject<
    Properties<EditIssuerInput>
  >;
}

export function EditIssuerWalletInputSchema(): z.ZodObject<
  Properties<EditIssuerWalletInput>
> {
  return declared.EditIssuerWalletInput.validator as unknown as z.ZodObject<
    Properties<EditIssuerWalletInput>
  >;
}

export function EditLineItemInputSchema(): z.ZodObject<
  Properties<EditLineItemInput>
> {
  return declared.EditLineItemInput.validator as unknown as z.ZodObject<
    Properties<EditLineItemInput>
  >;
}

export function EditPayerBankInputSchema(): z.ZodObject<
  Properties<EditPayerBankInput>
> {
  return declared.EditPayerBankInput.validator as unknown as z.ZodObject<
    Properties<EditPayerBankInput>
  >;
}

export function EditPayerInputSchema(): z.ZodObject<
  Properties<EditPayerInput>
> {
  return declared.EditPayerInput.validator as unknown as z.ZodObject<
    Properties<EditPayerInput>
  >;
}

export function EditPayerWalletInputSchema(): z.ZodObject<
  Properties<EditPayerWalletInput>
> {
  return declared.EditPayerWalletInput.validator as unknown as z.ZodObject<
    Properties<EditPayerWalletInput>
  >;
}

export function EditPaymentDataInputSchema(): z.ZodObject<
  Properties<EditPaymentDataInput>
> {
  return declared.EditPaymentDataInput.validator as unknown as z.ZodObject<
    Properties<EditPaymentDataInput>
  >;
}

export function EditStatusInputSchema(): z.ZodObject<
  Properties<EditStatusInput>
> {
  return declared.EditStatusInput.validator as unknown as z.ZodObject<
    Properties<EditStatusInput>
  >;
}

export function ExportedDataSchema(): z.ZodObject<Properties<ExportedData>> {
  return declared.ExportedData.validator as unknown as z.ZodObject<
    Properties<ExportedData>
  >;
}

export function IntermediaryBankSchema(): z.ZodObject<
  Properties<IntermediaryBank>
> {
  return declared.IntermediaryBank.validator as unknown as z.ZodObject<
    Properties<IntermediaryBank>
  >;
}

export function InvoiceLineItemSchema(): z.ZodObject<
  Properties<InvoiceLineItem>
> {
  return declared.InvoiceLineItem.validator as unknown as z.ZodObject<
    Properties<InvoiceLineItem>
  >;
}

export function InvoiceStateSchema(): z.ZodObject<Properties<InvoiceState>> {
  return declared.InvoiceState.validator as unknown as z.ZodObject<
    Properties<InvoiceState>
  >;
}

export function InvoiceTagSchema(): z.ZodObject<Properties<InvoiceTag>> {
  return declared.InvoiceTag.validator as unknown as z.ZodObject<
    Properties<InvoiceTag>
  >;
}

export function InvoiceWalletSchema(): z.ZodObject<Properties<InvoiceWallet>> {
  return declared.InvoiceWallet.validator as unknown as z.ZodObject<
    Properties<InvoiceWallet>
  >;
}

export function IssueInputSchema(): z.ZodObject<Properties<IssueInput>> {
  return declared.IssueInput.validator as unknown as z.ZodObject<
    Properties<IssueInput>
  >;
}

export function LegalEntitySchema(): z.ZodObject<Properties<LegalEntity>> {
  return declared.LegalEntity.validator as unknown as z.ZodObject<
    Properties<LegalEntity>
  >;
}

export function LegalEntityIdSchema(): z.ZodObject<Properties<LegalEntityId>> {
  return declared.LegalEntityId.validator as unknown as z.ZodObject<
    Properties<LegalEntityId>
  >;
}

export function PaymentSchema(): z.ZodObject<Properties<Payment>> {
  return declared.Payment.validator as unknown as z.ZodObject<
    Properties<Payment>
  >;
}

export function PaymentRoutingSchema(): z.ZodObject<
  Properties<PaymentRouting>
> {
  return declared.PaymentRouting.validator as unknown as z.ZodObject<
    Properties<PaymentRouting>
  >;
}

export function ReapprovePaymentInputSchema(): z.ZodObject<
  Properties<ReapprovePaymentInput>
> {
  return declared.ReapprovePaymentInput.validator as unknown as z.ZodObject<
    Properties<ReapprovePaymentInput>
  >;
}

export function RegisterPaymentTxInputSchema(): z.ZodObject<
  Properties<RegisterPaymentTxInput>
> {
  return declared.RegisterPaymentTxInput.validator as unknown as z.ZodObject<
    Properties<RegisterPaymentTxInput>
  >;
}

export function ReinstateInputSchema(): z.ZodObject<
  Properties<ReinstateInput>
> {
  return declared.ReinstateInput.validator as unknown as z.ZodObject<
    Properties<ReinstateInput>
  >;
}

export function RejectInputSchema(): z.ZodObject<Properties<RejectInput>> {
  return declared.RejectInput.validator as unknown as z.ZodObject<
    Properties<RejectInput>
  >;
}

export function RejectionSchema(): z.ZodObject<Properties<Rejection>> {
  return declared.Rejection.validator as unknown as z.ZodObject<
    Properties<Rejection>
  >;
}

export function RemoveLineItemReceiptInputSchema(): z.ZodObject<
  Properties<RemoveLineItemReceiptInput>
> {
  return declared.RemoveLineItemReceiptInput
    .validator as unknown as z.ZodObject<
    Properties<RemoveLineItemReceiptInput>
  >;
}

export function ReportPaymentIssueInputSchema(): z.ZodObject<
  Properties<ReportPaymentIssueInput>
> {
  return declared.ReportPaymentIssueInput.validator as unknown as z.ZodObject<
    Properties<ReportPaymentIssueInput>
  >;
}

export function ResetInputSchema(): z.ZodObject<Properties<ResetInput>> {
  return declared.ResetInput.validator as unknown as z.ZodObject<
    Properties<ResetInput>
  >;
}

export function SchedulePaymentInputSchema(): z.ZodObject<
  Properties<SchedulePaymentInput>
> {
  return declared.SchedulePaymentInput.validator as unknown as z.ZodObject<
    Properties<SchedulePaymentInput>
  >;
}

export function SetBaseInvoiceInputSchema(): z.ZodObject<
  Properties<SetBaseInvoiceInput>
> {
  return declared.SetBaseInvoiceInput.validator as unknown as z.ZodObject<
    Properties<SetBaseInvoiceInput>
  >;
}

export function SetExportedDataInputSchema(): z.ZodObject<
  Properties<SetExportedDataInput>
> {
  return declared.SetExportedDataInput.validator as unknown as z.ZodObject<
    Properties<SetExportedDataInput>
  >;
}

export function SetInvoiceTagInputSchema(): z.ZodObject<
  Properties<SetInvoiceTagInput>
> {
  return declared.SetInvoiceTagInput.validator as unknown as z.ZodObject<
    Properties<SetInvoiceTagInput>
  >;
}

export function SetLineItemTagInputSchema(): z.ZodObject<
  Properties<SetLineItemTagInput>
> {
  return declared.SetLineItemTagInput.validator as unknown as z.ZodObject<
    Properties<SetLineItemTagInput>
  >;
}

export function SetTimeTrackingReportInputSchema(): z.ZodObject<
  Properties<SetTimeTrackingReportInput>
> {
  return declared.SetTimeTrackingReportInput
    .validator as unknown as z.ZodObject<
    Properties<SetTimeTrackingReportInput>
  >;
}

export function TokenSchema(): z.ZodObject<Properties<Token>> {
  return declared.Token.validator as unknown as z.ZodObject<Properties<Token>>;
}

export type definedNonNullAny = NonNullable<unknown>;

export const isDefinedNonNullAny = (v: any): v is definedNonNullAny =>
  v !== undefined && v !== null;

export const definedNonNullAnySchema = z
  .any()
  .refine((v) => isDefinedNonNullAny(v));

export const ClosureReasonSchema = declared.ClosureReason
  .validator as unknown as z.ZodEnum<{ [K in ClosureReason]: K }>;

export const ClosureReasonInputSchema = declared.ClosureReasonInput
  .validator as unknown as z.ZodEnum<{ [K in ClosureReasonInput]: K }>;

export const InvoiceAccountTypeSchema = declared.InvoiceAccountType
  .validator as unknown as z.ZodEnum<{ [K in InvoiceAccountType]: K }>;

export const InvoiceAccountTypeInputSchema = declared.InvoiceAccountTypeInput
  .validator as unknown as z.ZodEnum<{ [K in InvoiceAccountTypeInput]: K }>;

export const StatusSchema = declared.Status.validator as unknown as z.ZodEnum<{
  [K in Status]: K;
}>;

type Properties<T> = Required<{ [K in keyof T]: z.ZodType<T[K]> }>;
