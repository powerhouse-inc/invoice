import { useCallback } from "react";
import {
  type DocumentDispatch,
  OperationRejectedError,
  usePHToast,
} from "@powerhousedao/reactor-browser";
import type { InvoiceAction } from "document-models/invoice";

/** The `dispatch` of an invoice editor, with its `onErrors`/`onSuccess` callbacks. */
export type InvoiceDispatch = DocumentDispatch<InvoiceAction>;

/** The message to show for a failed dispatch: the first error's, or a fallback. */
export function rejectionMessage(errors: readonly Error[]): string {
  return errors[0]?.message || "The change could not be applied.";
}

/**
 * Wraps `dispatch` so that every action the document rejects shows an error
 * toast, unless the caller passes its own `onErrors`. Without this, a rejected
 * action (a reducer error or a denied write) changes nothing and says nothing.
 *
 * The result has the same type as `dispatch`, so it can be passed to any child
 * that takes the editor's dispatch.
 */
export function useInvoiceDispatch(dispatch: InvoiceDispatch): InvoiceDispatch {
  const toast = usePHToast();
  return useCallback<InvoiceDispatch>(
    (actionOrActions, onErrors, onSuccess) => {
      dispatch(
        actionOrActions,
        onErrors ??
          ((errors) => toast?.(rejectionMessage(errors), { type: "error" })),
        onSuccess,
      );
    },
    [dispatch, toast],
  );
}

/**
 * Dispatches `action` and resolves with the errors of the actions the document
 * didn't apply: an empty list when everything applied. Never rejects.
 *
 * `onSuccess` runs whenever the write lands, rejected actions or not; when
 * nothing lands only `onErrors` runs, with the error that stopped the dispatch
 * (one that is not an `OperationRejectedError`).
 */
export function dispatchAsync(
  dispatch: InvoiceDispatch,
  action: InvoiceAction | InvoiceAction[],
): Promise<Error[]> {
  return new Promise((resolve) => {
    dispatch(
      action,
      (errors) => {
        if (!errors.every((e) => OperationRejectedError.isError(e))) {
          resolve(errors);
        }
      },
      (_document, { rejected }) => resolve(rejected),
    );
  });
}

/**
 * Runs `run` with a plain dispatch that records every action it is given, and
 * resolves once all of them have settled, with the errors of those the
 * document rejected. Use it around helpers that dispatch many actions (UBL
 * import, applying an extracted PDF) to report one outcome for the batch.
 */
export async function trackDispatches(
  dispatch: InvoiceDispatch,
  run: (dispatch: (action: InvoiceAction) => void) => void | Promise<void>,
): Promise<Error[]> {
  const outcomes: Promise<Error[]>[] = [];
  await run((action) => {
    outcomes.push(dispatchAsync(dispatch, action));
  });
  return (await Promise.all(outcomes)).flat();
}
