/** What happened to an invoice, told from its operations without their private parts. */
import type { Status } from "document-models/invoice";
import type { AssistantContext, InvoiceRecord } from "./invoice-records.js";
import { STATUSES, textsOf } from "./readable.js";

interface Operation {
  index: number;
  /** How many before it no longer count, such as ones that came in the wrong order. */
  skip: number;
  timestampUtcMs: string;
  error?: string | null;
  deniedReason?: string | null;
  action: {
    id: string;
    type: string;
    input: Record<string, unknown> | null;
    context?: { signer?: { user?: { address?: string | null } | null } | null };
  };
}

/** As many operations as are read, and as many rows as are told. */
const MOST_READ = 500;
const MOST_ROWS = 40;

const HISTORY = `query History($id: String!, $since: Int) {
  document(idOrSlug: $id) {
    document {
      state
      operations(filter: { scopes: ["global"], sinceRevision: $since }, paging: { limit: ${MOST_READ} }) {
        items { index skip timestampUtcMs error deniedReason action { id type input context { signer { user { address } } } } }
      }
    }
  }
}`;

/** The status that an operation leads to. */
const LEADS_TO: Record<string, Status> = {
  ISSUE: "ISSUED",
  REINSTATE: "ISSUED",
  ACCEPT: "ACCEPTED",
  REAPPROVE_PAYMENT: "ACCEPTED",
  REJECT: "REJECTED",
  CANCEL: "CANCELLED",
  RESET: "DRAFT",
  SCHEDULE_PAYMENT: "PAYMENTSCHEDULED",
  REGISTER_PAYMENT_TX: "PAYMENTSENT",
  REPORT_PAYMENT_ISSUE: "PAYMENTISSUE",
  CONFIRM_PAYMENT: "PAYMENTRECEIVED",
  CLOSE_PAYMENT: "PAYMENTCLOSED",
};

/** The other operations in words. What was typed in stays out. */
const CHANGED: Record<string, string> = {
  SET_NAME: "filed under another name",
  EDIT_INVOICE: "number, dates, currency or notes changed",
  ADD_LINE_ITEM: "line added",
  EDIT_LINE_ITEM: "line changed",
  DELETE_LINE_ITEM: "line removed",
  EDIT_ISSUER: "issuer's details changed",
  EDIT_ISSUER_BANK: "issuer's bank details changed",
  EDIT_ISSUER_WALLET: "issuer's wallet changed",
  EDIT_PAYER: "payer's details changed",
  EDIT_PAYER_BANK: "payer's bank details changed",
  EDIT_PAYER_WALLET: "payer's wallet changed",
  SET_INVOICE_TAG: "tag set",
  SET_LINE_ITEM_TAG: "tag of a line set",
  SET_BASE_INVOICE: "original file changed",
  SET_TIME_TRACKING_REPORT: "time report changed",
  ADD_LINE_ITEM_RECEIPT: "receipt added",
  REMOVE_LINE_ITEM_RECEIPT: "receipt removed",
  ADD_PAYMENT: "payment noted",
  EDIT_PAYMENT_DATA: "payment's details changed",
  SET_EXPORTED_DATA: "exported for the accounting",
  RETRACT: "a change taken back",
  UNDO: "a change taken back",
  REDO: "a change made again",
};

const statusAfter = ({ action: { type, input } }: Operation): Status | null => {
  if (type !== "EDIT_STATUS") {
    return Object.hasOwn(LEADS_TO, type) ? LEADS_TO[type] : null;
  }
  const status = String(input?.status);
  return Object.hasOwn(STATUSES, status) ? (status as Status) : null;
};

const isoTime = (value: string) =>
  new Date(/^\d+$/.test(value) ? Number(value) : value).toISOString();

export async function historyOf(ctx: AssistantContext, invoice: InvoiceRecord) {
  const { document } = await ctx.ask(null, HISTORY, {
    id: invoice.id,
    since: Math.max(0, invoice.revision - MOST_READ),
  });
  const { state, operations } = (
    document as {
      document: {
        state: { global: unknown };
        operations: { items: Operation[] };
      };
    }
  ).document;
  const text = textsOf(state.global);
  const skipped = operations.items.filter(({ skip }) => skip > 0);
  const takenBack = new Set(
    operations.items.flatMap(({ action: { type, input } }) =>
      type === "RETRACT" ? [String(input?.target)] : [],
    ),
  );
  const held = operations.items.filter(
    ({ index, error, deniedReason, action }) =>
      !error &&
      !deniedReason &&
      !takenBack.has(action.id) &&
      !skipped.some((by) => index < by.index && index >= by.index - by.skip),
  );
  const signerOf = ({ action }: Operation) =>
    action.context?.signer?.user?.address?.toLowerCase();
  const names = await ctx.names([
    ...new Set(held.flatMap((operation) => signerOf(operation) ?? [])),
  ]);

  const rows = held.map((operation) => {
    const { type, input } = operation.action;
    const status = statusAfter(operation);
    const why =
      type === "REJECT"
        ? text(input?.reason)
        : type === "REPORT_PAYMENT_ISSUE"
          ? text(input?.issue)
          : undefined;
    const address = signerOf(operation);
    return {
      at: isoTime(operation.timestampUtcMs),
      // An address never goes out, not even a short form of it.
      by: address ? (names.get(address) ?? "somebody not in this chat") : null,
      status: status ? STATUSES[status].said : undefined,
      what: status ? undefined : (CHANGED[type] ?? "another change"),
      why,
    };
  });
  const last = rows.findLast(({ status }) => status !== undefined);
  return {
    status: STATUSES[invoice.state.status].said,
    // An old one may have got there before the changes that were read.
    inThisStatusSince:
      last?.status === STATUSES[invoice.state.status].said
        ? last.at
        : undefined,
    changes: together(rows).toReversed().slice(0, MOST_ROWS),
  };
}

type Row = {
  at: string;
  by: string | null;
  status: string | undefined;
  what: string | undefined;
  why: string | undefined;
};

/** Typing one invoice makes many changes: the same ones of one person and day are told once. */
function together(rows: readonly Row[]) {
  const told: (Row & { times?: number })[] = [];
  for (const row of rows) {
    const before = told.at(-1);
    const isSame =
      row.what !== undefined &&
      before?.what === row.what &&
      before.by === row.by &&
      before.at.slice(0, 10) === row.at.slice(0, 10);
    if (isSame) before.times = (before.times ?? 1) + 1;
    else told.push({ ...row });
  }
  return told;
}
