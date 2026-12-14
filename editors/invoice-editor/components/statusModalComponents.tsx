import type { Payment, Rejection } from "document-models/invoice";
import {
  Textarea,
  Checkbox,
  Select,
  TextInput,
} from "@powerhousedao/document-engineering/ui";
import { focusNextOnEnter } from "../utils/inputHelpers.js";
import { datetimeToDate, formatNumber } from "../utils/utils.js";
import type { ModalFields, SetModalField } from "../hooks/useStatusWorkflow.js";
import { InvoiceDateField } from "./invoiceDateField.js";

/** Props every input modal gets: the modal's fields and their setter. */
interface ModalFieldProps {
  readonly fields: ModalFields;
  readonly setField: SetModalField;
}

const LABEL = "block mb-1 text-left text-sm text-foreground";

const CLOSURE_REASON_OPTIONS = [
  { label: "Underpaid", value: "UNDERPAID" },
  { label: "Overpaid", value: "OVERPAID" },
  { label: "Cancelled", value: "CANCELLED" },
] as const;

function isClosureReason(
  value: string,
): value is (typeof CLOSURE_REASON_OPTIONS)[number]["value"] {
  return CLOSURE_REASON_OPTIONS.some((option) => option.value === value);
}

export function IssueInvoiceModalContent({
  fields,
  setField,
}: ModalFieldProps) {
  return (
    <div className="w-full">
      <div>
        <label htmlFor="issue-modal-invoice-no" className={LABEL}>
          Invoice Number:
        </label>
        <TextInput
          id="issue-modal-invoice-no"
          placeholder="Add invoice number"
          value={fields.invoiceNo}
          onChange={(e) => setField("invoiceNo", e.target.value)}
          onKeyDown={focusNextOnEnter}
        />
      </div>
      <div className="mt-4">
        <label htmlFor="issue-modal-date" className={LABEL}>
          Issue Date:
        </label>
        <InvoiceDateField
          id="issue-modal-date"
          name="issueDate"
          value={fields.issueDate}
          onCommit={(date) => setField("issueDate", date)}
        />
      </div>
    </div>
  );
}

export function RejectInvoiceModalContent({
  fields,
  setField,
}: ModalFieldProps) {
  return (
    <div className="w-full">
      <div>
        <label htmlFor="reject-modal-reason" className={LABEL}>
          Reason:
        </label>
        <Textarea
          id="reject-modal-reason"
          autoExpand={true}
          placeholder="Add reason"
          value={fields.rejectReason}
          onChange={(e) => setField("rejectReason", e.target.value)}
        />
      </div>
      <div className="mt-4 flex justify-center gap-2">
        <Checkbox
          label="Final"
          value={fields.finalRejection}
          onChange={(checked: boolean) => setField("finalRejection", checked)}
        />
      </div>
    </div>
  );
}

export function FinalRejectionModalContent({
  rejection,
}: {
  readonly rejection: Rejection | undefined;
}) {
  return (
    <div>
      This invoice was rejected as final
      {rejection?.reason ? `, with the reason: ${rejection.reason}` : ""}. It
      can&apos;t be re-issued.
    </div>
  );
}

export function SchedulePaymentModalContent({
  fields,
  setField,
}: ModalFieldProps) {
  return (
    <div className="w-full">
      <label htmlFor="schedule-modal-ref" className={LABEL}>
        Payment Reference:
      </label>
      <Textarea
        id="schedule-modal-ref"
        autoExpand={true}
        placeholder="Add payment reference"
        value={fields.paymentRef}
        onChange={(e) => setField("paymentRef", e.target.value)}
      />
    </div>
  );
}

export function ClosePaymentModalContent({
  fields,
  setField,
}: ModalFieldProps) {
  return (
    <div className="w-full max-w-[250px]">
      <label htmlFor="close-modal-reason" className={LABEL}>
        Closure Reason:
      </label>
      <Select
        id="close-modal-reason"
        className="text-foreground"
        options={[...CLOSURE_REASON_OPTIONS]}
        value={fields.closureReason}
        placeholder="Choose a reason"
        searchable={false}
        onChange={(value) => {
          const reason = Array.isArray(value) ? value[0] : value;
          setField("closureReason", isClosureReason(reason) ? reason : "");
        }}
      />
    </div>
  );
}

export function RegisterPaymentTxModalContent({
  fields,
  setField,
}: ModalFieldProps) {
  return (
    <div className="w-full">
      <div>
        <label htmlFor="register-modal-date" className={LABEL}>
          Payment Date:
        </label>
        <InvoiceDateField
          id="register-modal-date"
          name="paymentDate"
          value={fields.paymentDate}
          onCommit={(date) => setField("paymentDate", date)}
        />
      </div>
      <div className="mt-4">
        <label htmlFor="register-modal-tx" className={LABEL}>
          Transaction Reference:
        </label>
        <Textarea
          id="register-modal-tx"
          autoExpand={true}
          placeholder="Add transaction reference"
          value={fields.txnRef}
          onChange={(e) => setField("txnRef", e.target.value)}
        />
      </div>
    </div>
  );
}

export function ReportPaymentIssueModalContent({
  fields,
  setField,
}: ModalFieldProps) {
  return (
    <div className="w-full">
      <label htmlFor="issue-report-modal-text" className={LABEL}>
        Payment Issue:
      </label>
      <Textarea
        id="issue-report-modal-text"
        autoExpand={true}
        placeholder="Add payment issue"
        value={fields.paymentIssue}
        onChange={(e) => setField("paymentIssue", e.target.value)}
      />
    </div>
  );
}

interface ConfirmPaymentModalContentProps extends ModalFieldProps {
  readonly payment: Payment | undefined;
  readonly currency: string;
}

export function ConfirmPaymentModalContent({
  fields,
  setField,
  payment,
  currency,
}: ConfirmPaymentModalContentProps) {
  const details = [
    ["Processor Reference", payment?.processorRef],
    ["Payment Date", datetimeToDate(payment?.paymentDate)],
    ["Transaction Reference", payment?.txnRef],
  ] as const;
  return (
    <div className="w-full text-left">
      <dl className="flex flex-col gap-4">
        {details.map(([term, value]) => (
          <div key={term} className="flex flex-col gap-1">
            <dt className="text-sm font-bold text-foreground">{term}</dt>
            <dd className="break-all max-w-full">{value || "—"}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4">
        <label
          htmlFor="confirm-modal-amount"
          className="block mb-1 text-sm font-bold text-foreground"
        >
          Payment Amount{currency ? ` (${currency})` : ""}:
        </label>
        <input
          id="confirm-modal-amount"
          className="w-full rounded-md border border-input px-3 py-2 bg-background text-foreground placeholder:text-muted-foreground"
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          name="paymentAmount"
          placeholder={formatNumber(0)}
          value={fields.paymentAmount}
          onChange={(e) => setField("paymentAmount", e.target.value)}
        />
      </div>
    </div>
  );
}
