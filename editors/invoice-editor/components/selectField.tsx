import { Select } from "@powerhousedao/document-engineering/ui";
import { Icon } from "@powerhousedao/design-system";
import { ArrowBigRight, FileCheck } from "lucide-react";
import { type ReactElement, useState } from "react";
import type { Status } from "document-models/invoice";

interface SelectFieldProps {
  /** The invoice's current status. */
  readonly value: string;
  /** Gets the status the user chose to move to. */
  readonly onChange: (value: Status) => void;
  /** False hides "Re-instate Invoice" (the last rejection was final). */
  readonly id?: string;
  readonly className?: string;
}

function WarningIcon() {
  return <Icon name="WarningFill" color="var(--destructive)" />;
}

function ClockIcon() {
  return (
    <FileCheck
      style={{
        width: 24,
        height: 24,
        fill: "var(--muted-foreground)",
        color: "var(--primary-foreground)",
        padding: 0,
        margin: 0,
        borderColor: "var(--muted-foreground)",
      }}
    />
  );
}

function checkCircleIcon(color: string) {
  return function CheckCircleIcon() {
    return (
      <FileCheck
        style={{
          width: 24,
          height: 24,
          fill: color,
          color: "var(--primary-foreground)",
        }}
      />
    );
  };
}

function arrowRightIcon(color: string) {
  return function ArrowRightIcon() {
    return (
      <ArrowBigRight
        style={{ width: 22, height: 22, fill: color, color: color }}
      />
    );
  };
}

interface StatusOption {
  readonly label: string;
  readonly value: string;
  readonly icon?: () => ReactElement;
  /** The status this action moves to; absent on the current-status entry. */
  readonly target?: Status;
}

const PrimaryArrow = arrowRightIcon("var(--primary)");
const MutedArrow = arrowRightIcon("var(--muted-foreground)");
const MutedCheck = checkCircleIcon("var(--muted-foreground)");
const SuccessCheck = checkCircleIcon("var(--status-success)");

/**
 * Per status: the current status first (what the select shows), then the
 * actions that move the invoice on, each with the status it moves to.
 */
const STATUS_ACTIONS: Record<Status, readonly StatusOption[]> = {
  DRAFT: [
    { label: "Draft", value: "DRAFT", icon: PrimaryArrow },
    { label: "Issue Invoice", value: "ISSUE_INVOICE", target: "ISSUED" },
    { label: "Cancel Invoice", value: "CANCEL_INVOICE", target: "CANCELLED" },
  ],
  CANCELLED: [
    { label: "Cancelled", value: "CANCELLED", icon: WarningIcon },
    { label: "Reset Invoice", value: "RESET_INVOICE", target: "DRAFT" },
  ],
  ISSUED: [
    { label: "Issued", value: "ISSUED", icon: MutedArrow },
    { label: "Reject Invoice", value: "REJECT_INVOICE", target: "REJECTED" },
    { label: "Accept Invoice", value: "ACCEPT_INVOICE", target: "ACCEPTED" },
  ],
  REJECTED: [
    { label: "Rejected", value: "REJECTED", icon: WarningIcon },
    {
      label: "Re-instate Invoice",
      value: "RE_INSTATE_INVOICE",
      target: "ISSUED",
    },
  ],
  ACCEPTED: [
    { label: "Accepted", value: "ACCEPTED", icon: MutedCheck },
    {
      label: "Schedule Payment",
      value: "SCHEDULE_PAYMENT",
      target: "PAYMENTSCHEDULED",
    },
    { label: "Close Payment", value: "CLOSE_PAYMENT", target: "PAYMENTCLOSED" },
  ],
  PAYMENTSCHEDULED: [
    { label: "Payment Scheduled", value: "PAYMENTSCHEDULED", icon: ClockIcon },
    {
      label: "Register Payment",
      value: "REGISTER_PAYMENT",
      target: "PAYMENTSENT",
    },
    {
      label: "Report Payment Issue",
      value: "REPORT_PAYMENT_ISSUE",
      target: "PAYMENTISSUE",
    },
    { label: "Close Payment", value: "CLOSE_PAYMENT", target: "PAYMENTCLOSED" },
  ],
  PAYMENTSENT: [
    { label: "Payment Sent", value: "PAYMENTSENT", icon: ClockIcon },
    {
      label: "Report Payment Issue",
      value: "REPORT_PAYMENT_ISSUE",
      target: "PAYMENTISSUE",
    },
    {
      label: "Confirm Payment",
      value: "CONFIRM_PAYMENT",
      target: "PAYMENTRECEIVED",
    },
  ],
  PAYMENTISSUE: [
    { label: "Payment Issue", value: "PAYMENTISSUE", icon: WarningIcon },
    {
      label: "Re-approve Payment",
      value: "RE_APPROVE_PAYMENT",
      target: "ACCEPTED",
    },
    { label: "Close Payment", value: "CLOSE_PAYMENT", target: "PAYMENTCLOSED" },
  ],
  PAYMENTRECEIVED: [
    { label: "Payment Received", value: "PAYMENTRECEIVED", icon: SuccessCheck },
    {
      label: "Report Payment Issue",
      value: "REPORT_PAYMENT_ISSUE",
      target: "PAYMENTISSUE",
    },
  ],
  PAYMENTCLOSED: [
    { label: "Payment Closed", value: "PAYMENTCLOSED", icon: MutedCheck },
    {
      label: "Re-approve Payment",
      value: "RE_APPROVE_PAYMENT",
      target: "ACCEPTED",
    },
  ],
};

function isStatus(value: string): value is Status {
  return Object.hasOwn(STATUS_ACTIONS, value);
}

/**
 * The workflow control: shows the invoice's status and lists the actions that
 * move it on. Choosing an action reports the status it moves to; the select
 * then shows the current status again.
 */
export const SelectField = ({
  value: status,
  onChange,
  id,
  className = "",
}: SelectFieldProps) => {
  // The select keeps the chosen option in its own state; remounting it after a
  // choice shows the current status again.
  const [selectKey, setSelectKey] = useState(0);
  const current: Status = isStatus(status) ? status : "DRAFT";
  const options = STATUS_ACTIONS[current];

  const handleChange = (value: string | string[]) => {
    setSelectKey((k) => k + 1);
    const target = options.find((option) => option.value === value)?.target;
    if (target) onChange(target);
  };

  return (
    <Select
      key={selectKey}
      id={id}
      aria-label="Invoice status"
      options={[...options]}
      value={current}
      onChange={handleChange}
      selectionIcon="checkmark"
      selectionIconPosition="left"
      searchable={false}
      className={`w-[230px] max-w-full text-foreground border-border ${className}`}
      contentClassName="bg-popover border border-border"
    />
  );
};
