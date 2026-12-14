import { type FocusEvent, useState } from "react";
import { DatePicker } from "@powerhousedao/document-engineering/ui";
import { datetimeToDate, toCompleteDate } from "../utils/utils.js";

interface InvoiceDateFieldProps {
  readonly id?: string;
  readonly name: string;
  /** The stored date: an ISO datetime, a `YYYY-MM-DD` date, or empty. */
  readonly value: string | null | undefined;
  /** Gets a complete `YYYY-MM-DD` date that differs from `value`. */
  readonly onCommit: (date: string) => void;
  readonly className?: string;
  readonly autoClose?: boolean;
  readonly disabled?: boolean;
  readonly warnings?: string[];
}

/**
 * A date field over document-engineering's `DatePicker` that only reports
 * finished dates.
 *
 * The picker fires `onChange` on every keystroke ("2", "20", "202", …) and
 * keeps the text it shows in its own state, ignoring later `value` changes. So
 * this field:
 * - commits only a calendar pick or a complete, valid `YYYY-MM-DD` that differs
 *   from the stored value;
 * - reverts to the stored date when the user leaves the field with an
 *   incomplete or invalid date;
 * - remounts the picker (new `key`) when the stored date changes, for example
 *   after a PDF or UBL import, unless the user is typing in it at the time, in
 *   which case it catches up when the field loses focus.
 */
export function InvoiceDateField({
  id,
  name,
  value,
  onCommit,
  className = "w-full bg-background border border-border",
  autoClose = true,
  disabled,
  warnings,
}: InvoiceDateFieldProps) {
  const stored = datetimeToDate(value);
  // The text the picker shows, as far as this field knows it.
  const [shown, setShown] = useState(stored);
  // The stored date the field last synced to.
  const [synced, setSynced] = useState(stored);
  const [pickerKey, setPickerKey] = useState(0);
  const [focused, setFocused] = useState(false);

  // The stored date changed (an import, another user, a commit landing): show
  // it, unless the user is typing. Adjusted during render, so the picker never
  // renders the old date first.
  if (stored !== synced && !focused) {
    setSynced(stored);
    if (stored !== shown) {
      setShown(stored);
      setPickerKey((k) => k + 1);
    }
  }

  function handleChange(raw: string) {
    // A calendar pick arrives as `YYYY-MM-DDT00:00:00…`; typing as plain text.
    setShown(raw.includes("T") ? raw.split("T")[0] : raw);
    const date = toCompleteDate(raw);
    if (date && date !== stored) onCommit(date);
  }

  function isTextInput(e: FocusEvent<HTMLDivElement>) {
    return e.target instanceof HTMLInputElement;
  }

  return (
    <div
      onFocus={(e) => {
        if (isTextInput(e)) setFocused(true);
      }}
      onBlur={(e) => {
        if (!isTextInput(e)) return;
        setFocused(false);
        // Leaving a half-typed date shows the stored one again.
        if (!toCompleteDate(shown) && shown !== stored) {
          setShown(stored);
          setPickerKey((k) => k + 1);
        }
      }}
    >
      <DatePicker
        key={pickerKey}
        id={id}
        name={name}
        dateFormat="YYYY-MM-DD"
        className={className}
        value={toCompleteDate(shown) ?? ""}
        onChange={(e) => handleChange(e.target.value)}
        autoClose={autoClose}
        disabled={disabled}
        warnings={warnings}
      />
    </div>
  );
}
