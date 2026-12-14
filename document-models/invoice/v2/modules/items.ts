/**
 * The Invoice items operations of version 2: their errors and reducers.
 *
 * Unlike version 1, which only checked that the prices it was sent agreed,
 * version 2 prices a line itself: from the quantity, the tax rate and the one
 * price a caller sends (see ../pricing.ts). An editor and an API client send
 * the same thing and get the same result.
 */
import {
  AddLineItemInput,
  DeleteLineItemInput,
  EditLineItemInput,
  invoiceModel,
  SetInvoiceTagInput,
  SetLineItemTagInput,
} from "../definition.js";
import {
  changesLineItemPrice,
  type LineItemPricing,
  resolveLineItemPrices,
  sumLineTotals,
} from "../pricing.js";
import type { InvoiceLineItem, InvoiceState, InvoiceTag } from "../schema.js";

/** Declared by both line-item operations that take prices. */
const PRICE_ERRORS = {
  LineItemPriceError: {
    code: "LINE_ITEM_PRICE_INVALID",
    description:
      "Rejected because a quantity, tax rate or price is missing or unusable: a new line needs a quantity and one price, numbers must be finite, tax 0 or more, and a total price needs a quantity other than 0.",
  },
  LineItemPriceConflictError: {
    code: "LINE_ITEM_PRICE_CONFLICT",
    description:
      "Rejected because several prices were sent and they disagree. Send one price; the reducer derives the others.",
  },
} as const;

/**
 * Statuses in which invoice *content* may still be edited. Workflow operations
 * (status transitions, payments, accounting tags) are deliberately not gated —
 * they are how an issued invoice progresses.
 */
const EDITABLE_STATUSES: string[] = ["DRAFT", "REJECTED"];

export const invoiceItems = invoiceModel.module("items", {
  operations: (scopes) => ({
    addLineItem: scopes.global({
      input: AddLineItemInput,
      errors: {
        LineItemNotAddableError: {
          code: "LINE_ITEM_NOT_ADDABLE",
          description:
            "Rejected because the invoice status does not permit content edits. Only DRAFT and REJECTED invoices may be edited.",
        },
        ...PRICE_ERRORS,
      },
      reduce(state, _input, { action, errors }) {
        if (!EDITABLE_STATUSES.includes(state.status)) {
          throw new errors.LineItemNotAddableError(
            `Cannot add a line item while the invoice is ${state.status}; only DRAFT and REJECTED invoices may be edited`,
          );
        }
        if (state.lineItems.find((x) => x.id === action.input.id))
          throw new Error("Duplicate input.id");

        const prices = pricedOrThrow(
          resolveLineItemPrices(null, action.input),
          errors,
        );
        const item: InvoiceLineItem = {
          id: action.input.id,
          description: action.input.description,
          currency: action.input.currency,
          ...prices,
          lineItemTag: [],
          receipts: [],
        };
        state.lineItems.push(item);
        updateTotals(state);
      },
    }),
    deleteLineItem: scopes.global({
      input: DeleteLineItemInput,
      errors: {
        LineItemNotDeletableError: {
          code: "LINE_ITEM_NOT_DELETABLE",
          description:
            "Rejected because the invoice status does not permit content edits. Only DRAFT and REJECTED invoices may be edited.",
        },
      },
      reduce(state, _input, { action, errors: { LineItemNotDeletableError } }) {
        if (!EDITABLE_STATUSES.includes(state.status)) {
          throw new LineItemNotDeletableError(
            `Cannot delete a line item while the invoice is ${state.status}; only DRAFT and REJECTED invoices may be edited`,
          );
        }
        state.lineItems = state.lineItems.filter(
          (x) => x.id !== action.input.id,
        );
        updateTotals(state);
      },
    }),
    editLineItem: scopes.global({
      input: EditLineItemInput,
      errors: {
        LineItemNotEditableError: {
          code: "LINE_ITEM_NOT_EDITABLE",
          description:
            "Rejected because the invoice status does not permit content edits. Only DRAFT and REJECTED invoices may be edited.",
        },
        ...PRICE_ERRORS,
      },
      reduce(state, _input, { action, errors }) {
        if (!EDITABLE_STATUSES.includes(state.status)) {
          throw new errors.LineItemNotEditableError(
            `Cannot edit a line item while the invoice is ${state.status}; only DRAFT and REJECTED invoices may be edited`,
          );
        }
        const stateItem = state.lineItems.find((x) => x.id === action.input.id);
        if (!stateItem) throw new Error("Item matching input.id not found");

        // An omitted field keeps the stored value whether it arrives as null
        // or (locally, before serialization) as undefined.
        const sanitizedInput = Object.fromEntries(
          Object.entries(action.input).filter(([, value]) => value != null),
        ) as Partial<InvoiceLineItem>;

        // Ensure lineItemTag is always an array if provided
        if ("lineItemTag" in action.input) {
          sanitizedInput.lineItemTag = ((
            action.input as Record<string, unknown>
          ).lineItemTag ?? []) as InvoiceTag[];
        }

        // A new quantity, tax rate or price reprices the line; an edit of the
        // description alone leaves the stored prices as they are.
        const prices = changesLineItemPrice(action.input)
          ? pricedOrThrow(
              resolveLineItemPrices(stateItem, action.input),
              errors,
            )
          : {};
        Object.assign(stateItem, sanitizedInput, prices);
        updateTotals(state);
      },
    }),
    setInvoiceTag: scopes.global({
      input: SetInvoiceTagInput,
      reduce(state, _input, { action }) {
        // if tag already exists with the same dimension, update the value and label
        const existingTag = state.invoiceTags.find(
          (tag) => tag.dimension === action.input.dimension,
        );
        if (existingTag) {
          existingTag.value = action.input.value;
          existingTag.label = action.input.label || null;
        } else {
          // if tag does not exist, add it
          const newTag: InvoiceTag = {
            dimension: action.input.dimension,
            value: action.input.value,
            label: action.input.label || null,
          };
          state.invoiceTags.push(newTag);
        }
      },
    }),
    setLineItemTag: scopes.global({
      input: SetLineItemTagInput,
      reduce(state, _input, { action }) {
        const stateItem = state.lineItems.find(
          (x) => x.id === action.input.lineItemId,
        );
        if (!stateItem) throw new Error("Item matching input.id not found");

        // if tag already exists with the same dimension, update the value and label
        const existingTag = stateItem.lineItemTag.find(
          (tag) => tag.dimension === action.input.dimension,
        );
        if (existingTag) {
          existingTag.value = action.input.value;
          existingTag.label = action.input.label || null;
        } else {
          // if tag does not exist, add it
          const newTag: InvoiceTag = {
            dimension: action.input.dimension,
            value: action.input.value,
            label: action.input.label || null,
          };
          stateItem.lineItemTag.push(newTag);
        }
      },
    }),
  }),
});

/** The prices, or the declared error that says why there are none. */
function pricedOrThrow(
  pricing: LineItemPricing,
  errors: {
    LineItemPriceError: new (message: string) => Error;
    LineItemPriceConflictError: new (message: string) => Error;
  },
) {
  if (pricing.ok) return pricing.prices;
  throw pricing.reason === "conflict"
    ? new errors.LineItemPriceConflictError(pricing.message)
    : new errors.LineItemPriceError(pricing.message);
}

/** The invoice totals follow the line totals. */
function updateTotals(state: InvoiceState) {
  const totals = sumLineTotals(state.lineItems);
  state.totalPriceTaxExcl = totals.totalPriceTaxExcl;
  state.totalPriceTaxIncl = totals.totalPriceTaxIncl;
}
