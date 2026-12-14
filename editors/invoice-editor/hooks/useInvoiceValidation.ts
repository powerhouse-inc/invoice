import { useState, useCallback, useMemo } from "react";
import type { ValidationResult } from "../validation/validationManager.js";
import {
  type InvoiceValidations,
  NO_VALIDATIONS,
  summarizeFailures,
  validateInvoiceForStatus,
} from "../validation/validationHandler.js";
import type { InvoiceState, Status } from "document-models/invoice";
import type { PHToastFn } from "@powerhousedao/reactor-browser";

/**
 * Field warnings for the last status change the user attempted.
 *
 * Only the attempted target status is kept; the warnings themselves are
 * recomputed from the current state, so each one clears as soon as the user
 * fixes its field (and all of them once the status has moved on).
 */
export function useInvoiceValidation(
  state: InvoiceState | undefined,
  isFiatCurrency: (currency: string) => boolean,
) {
  const [attempted, setAttempted] = useState<Status | null>(null);

  const validations = useMemo(
    () =>
      state && attempted
        ? validateInvoiceForStatus(attempted, state, isFiatCurrency).fields
        : NO_VALIDATIONS,
    [state, attempted, isFiatCurrency],
  );

  /**
   * Checks `state` before a move to `newStatus`. Returns `true` when the move
   * must not go ahead; the failed fields then show warnings and one toast sums
   * them up.
   */
  const validateForStatus = useCallback(
    (newStatus: Status, current: InvoiceState, toast?: PHToastFn) => {
      const { fields, failures } = validateInvoiceForStatus(
        newStatus,
        current,
        isFiatCurrency,
      );
      if (failures.length === 0) {
        setAttempted(null);
        return false;
      }
      setAttempted(newStatus);
      const { message, type } = summarizeFailures(failures, fields.lineItem);
      toast?.(message, { type });
      return true;
    },
    [isFiatCurrency],
  );

  return { validations, validateForStatus };
}

export type { InvoiceValidations, ValidationResult };
