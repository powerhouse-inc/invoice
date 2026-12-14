import { useState, useCallback, useRef } from "react";
import { generateId } from "document-model";
import {
  actions,
  type ClosureReason,
  type InvoiceAction,
  type InvoiceState,
  type Payment,
} from "document-models/invoice";
import type { PHToastFn } from "@powerhousedao/reactor-browser";
import {
  dateToDatetime,
  datetimeToDate,
  toCompleteDate,
} from "../utils/utils.js";
import {
  type InvoiceDispatch,
  dispatchAsync,
  rejectionMessage,
} from "./useInvoiceDispatch.js";

export type ActiveModal =
  | null
  | "issueInvoice"
  | "rejectInvoice"
  | "finalRejection"
  | "schedulePayment"
  | "registerPayment"
  | "reportPaymentIssue"
  | "confirmPayment"
  | "closePayment";

/** The inputs of the status modals. Every opening starts from fresh values. */
export interface ModalFields {
  invoiceNo: string;
  /** `YYYY-MM-DD` */
  issueDate: string;
  rejectReason: string;
  finalRejection: boolean;
  paymentRef: string;
  closureReason: ClosureReason | "";
  /** `YYYY-MM-DD` */
  paymentDate: string;
  txnRef: string;
  paymentIssue: string;
  paymentAmount: string;
}

export type SetModalField = <K extends keyof ModalFields>(
  key: K,
  value: ModalFields[K],
) => void;

/** Today as a local `YYYY-MM-DD` date. */
function today(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function initialFields(
  state: InvoiceState | undefined,
  invoiceNo: string,
): ModalFields {
  return {
    invoiceNo,
    issueDate: datetimeToDate(state?.dateIssued) || today(),
    rejectReason: "",
    finalRejection: false,
    paymentRef: "",
    closureReason: "",
    paymentDate: today(),
    txnRef: "",
    paymentIssue: "",
    paymentAmount: "",
  };
}

/** The rejection that ended the invoice for good, if any. */
export function finalRejectionOf(state: InvoiceState) {
  return state.rejections.find((rejection) => rejection.final);
}

/**
 * Why the active modal can't continue yet, or `null` when it can. Mirrors the
 * reducers' checks, so Continue is disabled instead of sending an action the
 * document would reject.
 */
export function modalBlocker(
  modal: ActiveModal,
  fields: ModalFields,
  payment: Payment | undefined,
): string | null {
  const needsPayment =
    modal === "registerPayment" ||
    modal === "reportPaymentIssue" ||
    modal === "confirmPayment";
  if (needsPayment && !payment) return "This invoice has no scheduled payment.";
  switch (modal) {
    case "issueInvoice":
      if (!fields.invoiceNo.trim()) return "Enter an invoice number.";
      if (!toCompleteDate(fields.issueDate)) return "Choose the issue date.";
      return null;
    case "rejectInvoice":
      return fields.rejectReason.trim() ? null : "Enter the rejection reason.";
    case "schedulePayment":
      return fields.paymentRef.trim() ? null : "Enter the payment reference.";
    case "closePayment":
      return fields.closureReason ? null : "Choose the closure reason.";
    case "registerPayment":
      // The payment date must be a full date; the transaction reference may
      // be left empty, as the reducer allows.
      return toCompleteDate(fields.paymentDate)
        ? null
        : "Choose the payment date.";
    case "reportPaymentIssue":
      return fields.paymentIssue.trim() ? null : "Describe the payment issue.";
    case "confirmPayment": {
      const amount = Number(fields.paymentAmount);
      return Number.isFinite(amount) && amount > 0
        ? null
        : "Enter the amount received (more than 0).";
    }
    default:
      return null;
  }
}

/** The action the active modal sends. Throws when an input is invalid. */
function actionFor(
  modal: Exclude<ActiveModal, null | "finalRejection">,
  fields: ModalFields,
  payment: Payment | undefined,
): InvoiceAction {
  const paymentId = payment?.id ?? "";
  switch (modal) {
    case "issueInvoice":
      return actions.issue({
        invoiceNo: fields.invoiceNo,
        dateIssued: dateToDatetime(fields.issueDate) ?? "",
      });
    case "rejectInvoice":
      return actions.reject({
        id: generateId(),
        reason: fields.rejectReason.trim(),
        final: fields.finalRejection,
      });
    case "schedulePayment":
      return actions.schedulePayment({
        id: generateId(),
        processorRef: fields.paymentRef.trim(),
      });
    case "closePayment":
      if (!fields.closureReason) throw new Error("Choose a closure reason.");
      return actions.closePayment({ closureReason: fields.closureReason });
    case "registerPayment":
      return actions.registerPaymentTx({
        id: paymentId,
        timestamp: dateToDatetime(fields.paymentDate) ?? "",
        txRef: fields.txnRef.trim(),
      });
    case "reportPaymentIssue":
      return actions.reportPaymentIssue({
        id: paymentId,
        issue: fields.paymentIssue.trim(),
      });
    case "confirmPayment":
      return actions.confirmPayment({
        id: paymentId,
        amount: Number(fields.paymentAmount),
      });
  }
}

/**
 * The status modals: which one is open, its inputs, and its Continue.
 *
 * Opening a modal resets every input. Continue is blocked while
 * {@link modalBlocker} reports something missing; otherwise it sends the
 * modal's action and closes the modal only once the document has applied it.
 * An invalid input or a rejected action shows an error toast and leaves the
 * modal open.
 */
export function useStatusWorkflow(
  state: InvoiceState | undefined,
  dispatch: InvoiceDispatch,
  invoiceNoInput: string,
  toast: PHToastFn | undefined,
) {
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [fields, setFields] = useState<ModalFields>(() =>
    initialFields(undefined, ""),
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Bumped per opening and per close, so the outcome of a submission only
  // closes the modal it was sent from.
  const sessionRef = useRef(0);

  const payment = state?.payments.at(-1);
  const blocker = modalBlocker(activeModal, fields, payment);

  const setField = useCallback<SetModalField>((key, value) => {
    setFields((prev) => ({ ...prev, [key]: value }));
  }, []);

  const openModal = useCallback(
    (modal: ActiveModal) => {
      sessionRef.current++;
      setFields(initialFields(state, invoiceNoInput));
      setIsSubmitting(false);
      setActiveModal(modal);
    },
    [state, invoiceNoInput],
  );

  const closeModal = useCallback(() => {
    sessionRef.current++;
    setActiveModal(null);
    setIsSubmitting(false);
  }, []);

  const handleContinue = useCallback(() => {
    if (!activeModal || isSubmitting) return;
    if (activeModal === "finalRejection") {
      closeModal();
      return;
    }
    if (blocker) return;

    let action: InvoiceAction;
    try {
      action = actionFor(activeModal, fields, payment);
    } catch (error) {
      console.error("Invalid status change input:", error);
      toast?.("Couldn't submit: check the fields and try again.", {
        type: "error",
      });
      return;
    }

    const session = sessionRef.current;
    setIsSubmitting(true);
    void dispatchAsync(dispatch, action).then((errors) => {
      if (session !== sessionRef.current) return;
      if (errors.length === 0) {
        closeModal();
        return;
      }
      setIsSubmitting(false);
      toast?.(rejectionMessage(errors), { type: "error" });
    });
  }, [
    activeModal,
    isSubmitting,
    blocker,
    fields,
    payment,
    dispatch,
    toast,
    closeModal,
  ]);

  return {
    activeModal,
    fields,
    setField,
    blocker,
    isSubmitting,
    openModal,
    closeModal,
    handleContinue,
  };
}
