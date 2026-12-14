/**
 * Version 2 of the Invoice document model, under the names
 * its generated code exported, for the editors, processors and tests that
 * use them. The model and what reads it, from ../family.ts.
 * Written by ph migrate. New code can use InvoiceV2 and
 * DocumentOf<typeof InvoiceV2> from the model instead.
 */
import {
  PHDocumentController,
  createBaseState,
  defaultBaseState,
  type DocumentModelUtils,
  type GlobalStateOf,
  type LocalStateOf,
  type PHAuthState,
  type PHBaseState,
  type PHDocument,
  type PHDocumentState,
  type SignalDispatch,
} from "document-model";
import { InvoiceV2, invoiceUpgradeManifest } from "../family.js";
import * as customUtils from "./utils.js";

export const Invoice = InvoiceV2;

export const reducer = Invoice.reducer;

export const actions = Invoice.actions;

export const utils: DocumentModelUtils<InvoicePHState> = {
  ...Invoice.utils,
  ...customUtils,
};

/**
 * The stored specification, as the generated code exported it: the model's
 * documentModel.global without the base state that object also carries.
 */
const { id, name, author, extension, description, specifications } =
  Invoice.documentModel.global;
export const documentModel = {
  id,
  name,
  author,
  extension,
  description,
  specifications,
};

export const { supportedVersions, latestVersion } = invoiceUpgradeManifest;

export type InvoiceGlobalState = GlobalStateOf<typeof Invoice>;

export type InvoiceLocalState = LocalStateOf<typeof Invoice>;

export type InvoicePHState = PHBaseState & {
  global: InvoiceGlobalState;
  local: InvoiceLocalState;
};

export type InvoiceDocument = PHDocument<InvoicePHState>;

export const {
  editInvoice,
  addPayment,
  editPaymentData,
  editStatus,
  setExportedData,
  editIssuerBank,
  editIssuer,
  editIssuerWallet,
  editPayerBank,
  editPayer,
  editPayerWallet,
  addLineItem,
  deleteLineItem,
  editLineItem,
  setInvoiceTag,
  setLineItemTag,
  accept,
  cancel,
  closePayment,
  confirmPayment,
  issue,
  reapprovePayment,
  registerPaymentTx,
  reinstate,
  reject,
  reportPaymentIssue,
  reset,
  schedulePayment,
  setTimeTrackingReport,
  setBaseInvoice,
  addLineItemReceipt,
  removeLineItemReceipt,
} = Invoice.actions;

export type EditInvoiceAction = ReturnType<typeof editInvoice>;

export type AddPaymentAction = ReturnType<typeof addPayment>;

export type EditPaymentDataAction = ReturnType<typeof editPaymentData>;

export type EditStatusAction = ReturnType<typeof editStatus>;

export type SetExportedDataAction = ReturnType<typeof setExportedData>;

export type EditIssuerBankAction = ReturnType<typeof editIssuerBank>;

export type EditIssuerAction = ReturnType<typeof editIssuer>;

export type EditIssuerWalletAction = ReturnType<typeof editIssuerWallet>;

export type EditPayerBankAction = ReturnType<typeof editPayerBank>;

export type EditPayerAction = ReturnType<typeof editPayer>;

export type EditPayerWalletAction = ReturnType<typeof editPayerWallet>;

export type AddLineItemAction = ReturnType<typeof addLineItem>;

export type DeleteLineItemAction = ReturnType<typeof deleteLineItem>;

export type EditLineItemAction = ReturnType<typeof editLineItem>;

export type SetInvoiceTagAction = ReturnType<typeof setInvoiceTag>;

export type SetLineItemTagAction = ReturnType<typeof setLineItemTag>;

export type AcceptAction = ReturnType<typeof accept>;

export type CancelAction = ReturnType<typeof cancel>;

export type ClosePaymentAction = ReturnType<typeof closePayment>;

export type ConfirmPaymentAction = ReturnType<typeof confirmPayment>;

export type IssueAction = ReturnType<typeof issue>;

export type ReapprovePaymentAction = ReturnType<typeof reapprovePayment>;

export type RegisterPaymentTxAction = ReturnType<typeof registerPaymentTx>;

export type ReinstateAction = ReturnType<typeof reinstate>;

export type RejectAction = ReturnType<typeof reject>;

export type ReportPaymentIssueAction = ReturnType<typeof reportPaymentIssue>;

export type ResetAction = ReturnType<typeof reset>;

export type SchedulePaymentAction = ReturnType<typeof schedulePayment>;

export type SetTimeTrackingReportAction = ReturnType<
  typeof setTimeTrackingReport
>;

export type SetBaseInvoiceAction = ReturnType<typeof setBaseInvoice>;

export type AddLineItemReceiptAction = ReturnType<typeof addLineItemReceipt>;

export type RemoveLineItemReceiptAction = ReturnType<
  typeof removeLineItemReceipt
>;

export type InvoiceGeneralAction =
  | EditInvoiceAction
  | AddPaymentAction
  | EditPaymentDataAction
  | EditStatusAction
  | SetExportedDataAction;

export interface InvoiceGeneralOperations {
  editInvoiceOperation: (
    state: InvoiceGlobalState,
    action: EditInvoiceAction,
    dispatch?: SignalDispatch,
  ) => void;
  addPaymentOperation: (
    state: InvoiceGlobalState,
    action: AddPaymentAction,
    dispatch?: SignalDispatch,
  ) => void;
  editPaymentDataOperation: (
    state: InvoiceGlobalState,
    action: EditPaymentDataAction,
    dispatch?: SignalDispatch,
  ) => void;
  editStatusOperation: (
    state: InvoiceGlobalState,
    action: EditStatusAction,
    dispatch?: SignalDispatch,
  ) => void;
  setExportedDataOperation: (
    state: InvoiceGlobalState,
    action: SetExportedDataAction,
    dispatch?: SignalDispatch,
  ) => void;
}

export const invoiceGeneralActions = {
  editInvoice,
  addPayment,
  editPaymentData,
  editStatus,
  setExportedData,
};

export type InvoicePartiesAction =
  | EditIssuerBankAction
  | EditIssuerAction
  | EditIssuerWalletAction
  | EditPayerBankAction
  | EditPayerAction
  | EditPayerWalletAction;

export interface InvoicePartiesOperations {
  editIssuerBankOperation: (
    state: InvoiceGlobalState,
    action: EditIssuerBankAction,
    dispatch?: SignalDispatch,
  ) => void;
  editIssuerOperation: (
    state: InvoiceGlobalState,
    action: EditIssuerAction,
    dispatch?: SignalDispatch,
  ) => void;
  editIssuerWalletOperation: (
    state: InvoiceGlobalState,
    action: EditIssuerWalletAction,
    dispatch?: SignalDispatch,
  ) => void;
  editPayerBankOperation: (
    state: InvoiceGlobalState,
    action: EditPayerBankAction,
    dispatch?: SignalDispatch,
  ) => void;
  editPayerOperation: (
    state: InvoiceGlobalState,
    action: EditPayerAction,
    dispatch?: SignalDispatch,
  ) => void;
  editPayerWalletOperation: (
    state: InvoiceGlobalState,
    action: EditPayerWalletAction,
    dispatch?: SignalDispatch,
  ) => void;
}

export const invoicePartiesActions = {
  editIssuerBank,
  editIssuer,
  editIssuerWallet,
  editPayerBank,
  editPayer,
  editPayerWallet,
};

export type InvoiceItemsAction =
  | AddLineItemAction
  | DeleteLineItemAction
  | EditLineItemAction
  | SetInvoiceTagAction
  | SetLineItemTagAction;

export interface InvoiceItemsOperations {
  addLineItemOperation: (
    state: InvoiceGlobalState,
    action: AddLineItemAction,
    dispatch?: SignalDispatch,
  ) => void;
  deleteLineItemOperation: (
    state: InvoiceGlobalState,
    action: DeleteLineItemAction,
    dispatch?: SignalDispatch,
  ) => void;
  editLineItemOperation: (
    state: InvoiceGlobalState,
    action: EditLineItemAction,
    dispatch?: SignalDispatch,
  ) => void;
  setInvoiceTagOperation: (
    state: InvoiceGlobalState,
    action: SetInvoiceTagAction,
    dispatch?: SignalDispatch,
  ) => void;
  setLineItemTagOperation: (
    state: InvoiceGlobalState,
    action: SetLineItemTagAction,
    dispatch?: SignalDispatch,
  ) => void;
}

export const invoiceItemsActions = {
  addLineItem,
  deleteLineItem,
  editLineItem,
  setInvoiceTag,
  setLineItemTag,
};

export type InvoiceTransitionsAction =
  | AcceptAction
  | CancelAction
  | ClosePaymentAction
  | ConfirmPaymentAction
  | IssueAction
  | ReapprovePaymentAction
  | RegisterPaymentTxAction
  | ReinstateAction
  | RejectAction
  | ReportPaymentIssueAction
  | ResetAction
  | SchedulePaymentAction;

export interface InvoiceTransitionsOperations {
  acceptOperation: (
    state: InvoiceGlobalState,
    action: AcceptAction,
    dispatch?: SignalDispatch,
  ) => void;
  cancelOperation: (
    state: InvoiceGlobalState,
    action: CancelAction,
    dispatch?: SignalDispatch,
  ) => void;
  closePaymentOperation: (
    state: InvoiceGlobalState,
    action: ClosePaymentAction,
    dispatch?: SignalDispatch,
  ) => void;
  confirmPaymentOperation: (
    state: InvoiceGlobalState,
    action: ConfirmPaymentAction,
    dispatch?: SignalDispatch,
  ) => void;
  issueOperation: (
    state: InvoiceGlobalState,
    action: IssueAction,
    dispatch?: SignalDispatch,
  ) => void;
  reapprovePaymentOperation: (
    state: InvoiceGlobalState,
    action: ReapprovePaymentAction,
    dispatch?: SignalDispatch,
  ) => void;
  registerPaymentTxOperation: (
    state: InvoiceGlobalState,
    action: RegisterPaymentTxAction,
    dispatch?: SignalDispatch,
  ) => void;
  reinstateOperation: (
    state: InvoiceGlobalState,
    action: ReinstateAction,
    dispatch?: SignalDispatch,
  ) => void;
  rejectOperation: (
    state: InvoiceGlobalState,
    action: RejectAction,
    dispatch?: SignalDispatch,
  ) => void;
  reportPaymentIssueOperation: (
    state: InvoiceGlobalState,
    action: ReportPaymentIssueAction,
    dispatch?: SignalDispatch,
  ) => void;
  resetOperation: (
    state: InvoiceGlobalState,
    action: ResetAction,
    dispatch?: SignalDispatch,
  ) => void;
  schedulePaymentOperation: (
    state: InvoiceGlobalState,
    action: SchedulePaymentAction,
    dispatch?: SignalDispatch,
  ) => void;
}

export const invoiceTransitionsActions = {
  accept,
  cancel,
  closePayment,
  confirmPayment,
  issue,
  reapprovePayment,
  registerPaymentTx,
  reinstate,
  reject,
  reportPaymentIssue,
  reset,
  schedulePayment,
};

export type InvoiceAttachmentsAction =
  | SetTimeTrackingReportAction
  | SetBaseInvoiceAction
  | AddLineItemReceiptAction
  | RemoveLineItemReceiptAction;

export interface InvoiceAttachmentsOperations {
  setTimeTrackingReportOperation: (
    state: InvoiceGlobalState,
    action: SetTimeTrackingReportAction,
    dispatch?: SignalDispatch,
  ) => void;
  setBaseInvoiceOperation: (
    state: InvoiceGlobalState,
    action: SetBaseInvoiceAction,
    dispatch?: SignalDispatch,
  ) => void;
  addLineItemReceiptOperation: (
    state: InvoiceGlobalState,
    action: AddLineItemReceiptAction,
    dispatch?: SignalDispatch,
  ) => void;
  removeLineItemReceiptOperation: (
    state: InvoiceGlobalState,
    action: RemoveLineItemReceiptAction,
    dispatch?: SignalDispatch,
  ) => void;
}

export const invoiceAttachmentsActions = {
  setTimeTrackingReport,
  setBaseInvoice,
  addLineItemReceipt,
  removeLineItemReceipt,
};

export type InvoiceAction =
  | InvoiceGeneralAction
  | InvoicePartiesAction
  | InvoiceItemsAction
  | InvoiceTransitionsAction
  | InvoiceAttachmentsAction;

// Assertion functions need an explicitly typed receiver.
const modelUtils: DocumentModelUtils<InvoicePHState> = Invoice.utils;

export function isInvoiceDocument(
  document: unknown,
): document is InvoiceDocument {
  return modelUtils.isDocumentOfType(document);
}

export function assertIsInvoiceDocument(
  document: unknown,
): asserts document is InvoiceDocument {
  modelUtils.assertIsDocumentOfType(document);
}

export function isInvoiceState(state: unknown): state is InvoicePHState {
  return modelUtils.isStateOfType(state);
}

export function assertIsInvoiceState(
  state: unknown,
): asserts state is InvoicePHState {
  modelUtils.assertIsStateOfType(state);
}

export const initialGlobalState: InvoiceGlobalState =
  Invoice.utils.createState().global;

export const initialLocalState: InvoiceLocalState =
  Invoice.utils.createState().local;

export function defaultGlobalState(): InvoiceGlobalState {
  return Invoice.utils.createState().global;
}

export function defaultLocalState(): InvoiceLocalState {
  return Invoice.utils.createState().local;
}

export function defaultPHState(): InvoicePHState {
  return {
    ...defaultBaseState(),
    global: defaultGlobalState(),
    local: defaultLocalState(),
  };
}

export function createGlobalState(
  state?: Partial<InvoiceGlobalState>,
): InvoiceGlobalState {
  return { ...defaultGlobalState(), ...(state || {}) };
}

export function createLocalState(
  state?: Partial<InvoiceLocalState>,
): InvoiceLocalState {
  return { ...defaultLocalState(), ...(state || {}) } as InvoiceLocalState;
}

export function createState(
  baseState?: Partial<PHBaseState>,
  globalState?: Partial<InvoiceGlobalState>,
  localState?: Partial<InvoiceLocalState>,
): InvoicePHState {
  return {
    ...createBaseState(baseState?.auth, baseState?.document),
    global: createGlobalState(globalState),
    local: createLocalState(localState),
  };
}

export function createInvoiceDocument(
  state?: Partial<{
    auth?: Partial<PHAuthState>;
    document?: Partial<PHDocumentState>;
    global?: Partial<InvoiceGlobalState>;
    local?: Partial<InvoiceLocalState>;
  }>,
): InvoiceDocument {
  return Invoice.utils.createDocument(
    createState(
      createBaseState(state?.auth, { version: 2, ...state?.document }),
      state?.global,
      state?.local,
    ),
  );
}

export const InvoiceController = PHDocumentController.forDocumentModel<
  InvoicePHState,
  InvoiceAction
>(Invoice);
