/**
 * Version 1 to version 2. The state keeps its shape; what changes is how the
 * line-item operations treat prices. In version 2 the reducer derives every
 * price of a line from its quantity, its tax rate and the one price it is
 * given, so an API client can send what it knows instead of a set of numbers
 * that must already agree. The stored prices of version 1 documents already
 * satisfy those relations, so the transition carries the document over as is.
 */
import type { Action, DocumentOf, UpgradeTransition } from "document-model";
import type { InvoiceV1, InvoiceV2 } from "../family.js";

function upgradeReducer(
  document: DocumentOf<typeof InvoiceV1>,
  _action: Action,
): DocumentOf<typeof InvoiceV2> {
  return {
    ...document,
    state: { ...document.state },
    initialState: { ...document.initialState },
  };
}

export const v2: UpgradeTransition = {
  toVersion: 2,
  upgradeReducer,
  description:
    "Line-item prices are derived by the reducer from quantity, tax and one given price.",
};
