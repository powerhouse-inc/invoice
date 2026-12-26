/**
 * What Invoice brings along for an AI of another app on this Switchboard, such
 * as a bot in Power Chat: how invoices are meant, tools that answer what is
 * open and what adds up to what, and which of their fields an AI may read.
 *
 * It is left in a registry that all packages share (`powerhouse.assistants` on
 * globalThis, a Map by package name), so neither side imports the other. Who
 * uses it checks who may read the drive, and passes `ask`: queries to this
 * Switchboard, in process, with the access of the person it answers for.
 */
import {
  formatMoney,
  roundMoney,
} from "../../editors/invoice-editor/invoiceFormat.js";
import { historyOf } from "./invoice-history.js";
import {
  type AssistantContext,
  INVOICE,
  type InvoiceRecord,
  invoicesIn,
} from "./invoice-records.js";
import { readable, type ReadableInvoice, STATUSES } from "./readable.js";

const REGISTRY = Symbol.for("powerhouse.assistants");
const PACKAGE = "@powerhousedao/invoice";
const DAY = 86_400_000;
const MOST_LISTED = 100;

type Args = Record<string, unknown>;
interface Answer {
  text: string;
  documents: { id: string; title: string }[];
}

// ── what people mean by open, overdue and the like ────────────────────────

/** One closed as cancelled is cancelled, whatever its status is called. */
const standingOf = ({ status, closureReason }: ReadableInvoice) =>
  closureReason === "CANCELLED" && status === "PAYMENTCLOSED"
    ? "cancelled"
    : STATUSES[status].is;

const statusOf = ({ status, closureReason }: ReadableInvoice) =>
  status === "PAYMENTCLOSED" && closureReason
    ? `closed (${closureReason.toLowerCase()})`
    : STATUSES[status].said;

/** Days past the due date. One whose payment is on its way isn't overdue. */
function daysOverdue(state: ReadableInvoice, now: number): number {
  const isOwed = standingOf(state) === "open" && state.status !== "PAYMENTSENT";
  if (!isOwed || !state.dateDue) return 0;
  const today = Math.floor(now / DAY);
  return Math.max(0, today - Math.floor(Date.parse(state.dateDue) / DAY));
}

const WHICH = [
  "open",
  "overdue",
  "drafts",
  "paid",
  "closed",
  "rejected",
  "cancelled",
  "issued",
  "all",
] as const;
type Which = (typeof WHICH)[number];

function isAmong(which: Which, state: ReadableInvoice, now: number): boolean {
  const standing = standingOf(state);
  switch (which) {
    case "all":
      return true;
    case "issued":
      return ["open", "paid", "closed"].includes(standing);
    case "overdue":
      return daysOverdue(state, now) > 0;
    case "drafts":
      return standing === "draft";
    default:
      return standing === which;
  }
}

// ── sums ──────────────────────────────────────────────────────────────────

/** A total over lines of two currencies means nothing. */
export const isMixed = ({ currency, lineItems }: ReadableInvoice) =>
  lineItems.some((line) => line.currency !== "" && line.currency !== currency);

const money = (value: number, currency: string) =>
  currency
    ? `${formatMoney(value, currency)} ${currency}`
    : `${formatMoney(value, "")} (no currency given)`;

/** Sums of each currency by itself. */
function sumsOf(invoices: readonly InvoiceRecord[]) {
  const byCurrency = Map.groupBy(
    invoices.filter(({ state }) => !isMixed(state)),
    ({ state }) => state.currency,
  );
  return [...byCurrency].map(([currency, group]) => {
    // As the invoices say them: each one is rounded before it is added.
    const sum = (total: "totalPriceTaxExcl" | "totalPriceTaxIncl") =>
      group.reduce(
        (all, { state }) => all + roundMoney(state[total], currency),
        0,
      );
    const [without, withTax] = [
      sum("totalPriceTaxExcl"),
      sum("totalPriceTaxIncl"),
    ];
    return {
      currency: currency || "none given",
      invoices: group.length,
      withTax: money(withTax, currency),
      withoutTax: money(without, currency),
      tax: money(withTax - without, currency),
    };
  });
}

const leftOut = (invoices: readonly InvoiceRecord[]) => {
  const mixed = invoices.filter(({ state }) => isMixed(state));
  return mixed.length > 0
    ? {
        notInTheSums: {
          why: "lines in several currencies",
          ids: mixed.map(({ id }) => id),
        },
      }
    : {};
};

// ── finding ───────────────────────────────────────────────────────────────

const textIn = (args: Args, name: string): string => {
  const value = args[name];
  return typeof value === "string" ? value.trim() : "";
};
const oneOf = <T extends string>(
  args: Args,
  name: string,
  known: readonly T[],
  otherwise: T,
): T => known.find((one) => one === args[name]) ?? otherwise;

const FILTERS = {
  payer: { type: "string", description: "Part of the payer's name" },
  issuer: { type: "string", description: "Part of the issuer's name" },
  currency: { type: "string", description: "Such as EUR or USDS" },
  from: {
    type: "string",
    description: "Issued on this day or later: 2026-11-01",
  },
  to: {
    type: "string",
    description: "Issued on this day or earlier: 2026-11-30",
  },
} as const;
const WHICH_SCHEMA = {
  type: "string",
  enum: [...WHICH],
  description:
    "open: issued and not paid; overdue: open and past the due date; issued: all that count, without drafts, rejected and cancelled ones",
} as const;

function chosen(
  invoices: readonly InvoiceRecord[],
  args: Args,
  which: Which,
  now: number,
): InvoiceRecord[] {
  const has = (name: string, part: string) =>
    name.toLowerCase().includes(part.toLowerCase());
  const [from, to] = [textIn(args, "from"), textIn(args, "to")];
  const currency = textIn(args, "currency").toUpperCase();
  return invoices.filter(
    ({ state }) =>
      isAmong(which, state, now) &&
      has(state.payer.name, textIn(args, "payer")) &&
      has(state.issuer.name, textIn(args, "issuer")) &&
      (!currency || state.currency === currency) &&
      (!from || (state.dateIssued ?? "") >= from) &&
      (!to || (state.dateIssued !== null && state.dateIssued <= to)),
  );
}

/** By its id, its number, or what it is filed under. */
export function invoicesNamed(
  invoices: readonly InvoiceRecord[],
  name: string,
): InvoiceRecord[] {
  const said = name.trim().toLowerCase();
  const byId = invoices.filter(({ id }) => id.toLowerCase() === said);
  if (byId.length > 0 || !said) return byId;
  return invoices.filter(
    ({ title, state }) =>
      state.invoiceNo.toLowerCase() === said || title.toLowerCase() === said,
  );
}

function rowOf({ id, title, state }: InvoiceRecord, now: number) {
  const late = daysOverdue(state, now);
  return {
    id,
    number: state.invoiceNo || undefined,
    name: title === state.invoiceNo ? undefined : title,
    issuer: state.issuer.name || undefined,
    payer: state.payer.name || undefined,
    total: isMixed(state)
      ? "lines in several currencies: read it"
      : money(state.totalPriceTaxIncl, state.currency),
    status: statusOf(state),
    issued: state.dateIssued ?? undefined,
    due:
      state.dateDue ?? (standingOf(state) === "open" ? "no date" : undefined),
    daysOverdue: late || undefined,
  };
}

const answer = (said: object, named: readonly InvoiceRecord[]): Answer => ({
  text: JSON.stringify(said),
  documents: named.map(({ id, title }) => ({ id, title })),
});

// ── the tools ─────────────────────────────────────────────────────────────

const NO_DAY: Answer = {
  text: "Give from and to as days, such as 2026-11-30.",
  documents: [],
};
const hasBadDay = (args: Args) =>
  ["from", "to"].some((name) => {
    const day = textIn(args, name);
    return day !== "" && !/^\d{4}-\d{2}-\d{2}$/.test(day);
  });

async function listInvoices(args: Args, ctx: AssistantContext) {
  if (hasBadDay(args)) return NO_DAY;
  const which = oneOf(args, "which", WHICH, "open");
  const found = chosen(await invoicesIn(ctx), args, which, ctx.now).toSorted(
    which === "open" || which === "overdue"
      ? // What waits longest comes first; what has no due date, last.
        (a, b) => (a.state.dateDue ?? "9").localeCompare(b.state.dateDue ?? "9")
      : (a, b) =>
          (b.state.dateIssued ?? "").localeCompare(a.state.dateIssued ?? ""),
  );
  const most = typeof args.most === "number" ? Math.trunc(args.most) : 30;
  const shown = found.slice(0, Math.min(Math.max(most, 1), MOST_LISTED));
  const mixed = found.filter(({ state }) => isMixed(state));
  return answer(
    {
      today: new Date(ctx.now).toISOString().slice(0, 10),
      which,
      found: found.length,
      sums: sumsOf(found),
      ...leftOut(found),
      invoices: shown.map((invoice) => rowOf(invoice, ctx.now)),
    },
    [...new Set([...shown, ...mixed])],
  );
}

const GROUPS = ["status", "payer", "issuer", "month"] as const;

async function sumInvoices(args: Args, ctx: AssistantContext) {
  if (hasBadDay(args)) return NO_DAY;
  const by = oneOf(args, "by", GROUPS, "status");
  const which = oneOf(args, "which", WHICH, by === "status" ? "all" : "issued");
  const found = chosen(await invoicesIn(ctx), args, which, ctx.now);
  const groups = Map.groupBy(found, ({ state }) => {
    switch (by) {
      case "status":
        return statusOf(state);
      case "month":
        return state.dateIssued?.slice(0, 7) ?? "no issue date";
      default:
        return state[by].name || "no name given";
    }
  });
  return answer(
    {
      which,
      by,
      // Drafts, paid and rejected ones in one sum say nothing.
      all: which === "all" ? undefined : sumsOf(found),
      groups: [...groups]
        .toSorted(([a], [b]) => a.localeCompare(b))
        .map(([name, group]) => ({ [by]: name, sums: sumsOf(group) })),
      ...leftOut(found),
    },
    found.filter(({ state }) => isMixed(state)),
  );
}

/** Runs with the one invoice that was meant, or says why there isn't one. */
async function withOne(
  args: Args,
  ctx: AssistantContext,
  tell: (invoice: InvoiceRecord) => object | Promise<object>,
): Promise<Answer> {
  const found = invoicesNamed(await invoicesIn(ctx), textIn(args, "invoice"));
  if (found.length === 0) {
    return {
      text: "There is no invoice with that number or name here. Look for it with list_invoices.",
      documents: [],
    };
  }
  if (found.length > 1) {
    const which = found.slice(0, MOST_LISTED);
    return answer(
      {
        several: "Several invoices are called that. Give the id of one.",
        invoices: which.map((invoice) => rowOf(invoice, ctx.now)),
      },
      which,
    );
  }
  return answer(await tell(found[0]), found);
}

function inFull(invoice: InvoiceRecord, now: number): object {
  const { state } = invoice;
  const { currency } = state;
  return {
    ...rowOf(invoice, now),
    delivered: state.dateDelivered ?? undefined,
    lines: state.lineItems.map((line, at) => {
      const own = line.currency || currency;
      return {
        line: at + 1,
        description: line.description,
        quantity: line.quantity,
        unitPriceWithoutTax: money(line.unitPriceTaxExcl, own),
        taxPercent: line.taxPercent,
        withoutTax: money(line.totalPriceTaxExcl, own),
        withTax: money(line.totalPriceTaxIncl, own),
        tags: line.tags.length > 0 ? line.tags : undefined,
        receipts: line.receipts || undefined,
      };
    }),
    withoutTax: isMixed(state)
      ? undefined
      : money(state.totalPriceTaxExcl, currency),
    tax: isMixed(state)
      ? undefined
      : money(state.totalPriceTaxIncl - state.totalPriceTaxExcl, currency),
    notes: state.hasNotes ? "there are some, to be read in the app" : undefined,
    payNotBefore: state.payAfter ?? undefined,
    payments: state.payments.map((payment) => ({
      date: payment.paymentDate ?? undefined,
      confirmed: payment.confirmed,
      received: payment.amount ? money(payment.amount, currency) : undefined,
      problem: payment.issue || undefined,
    })),
    rejections: state.rejections,
    tags: state.tags,
  };
}

const WHICH_INVOICE = {
  type: "object",
  properties: {
    invoice: { type: "string", description: "Its id, number or name" },
  },
  required: ["invoice"],
} as const;

const INSTRUCTIONS = `An invoice asks a payer for money on behalf of an issuer. This is what it says:
- Status. draft: being written, nobody owes anything. issued: waits for the payer's approval. approved: waits for payment. payment scheduled, then payment sent: not confirmed yet. problem with the payment: has to be sorted out, then it is approved again or closed. paid: the payment was confirmed. closed: ended without a normal payment, as underpaid, overpaid or cancelled. rejected: goes back to the issuer, who corrects it and issues it again, unless the rejection is final. cancelled: a draft that was given up.
- Open means issued and not paid, from issued to problem with the payment. Overdue means open, past the due date, and no payment on its way. An invoice without a due date is never overdue: say that it has none. Drafts, rejected and cancelled invoices are owed by nobody: never count them as open or as income.
- An invoice's total is with tax. Say so when it matters, and give the sum without tax if somebody asks for net. Line prices are per unit without tax.
- Every sum is of one currency. Never add up or convert different currencies, and treat USD, USDS and USDC as different ones. Take sums from the tools; don't add up yourself.
- Sums are what the invoices ask for, not what was received. What came in stands in the payments of one invoice.
- What these tools say is how it is now. What an invoice was before is only in invoice_history.
- Bank details, wallets, tax numbers, addresses, e-mail addresses, phone numbers and notes are kept from you, also as "[kept out]" in a text. Say that people can read them in the app. Never guess them.`;

export const assistant = {
  version: 1,
  // It has no app of its own: its invoices lie in any drive.
  editors: [],
  types: [INVOICE],
  name: "Invoices",
  about:
    "Which invoices are open or overdue and since when, sums per currency by status, payer, issuer or month, one invoice in full, and what happened to it.",
  instructions: INSTRUCTIONS,
  tools: [
    {
      name: "list_invoices",
      description:
        "Lists invoices with number, issuer, payer, total, status, dates and days overdue, and their sums per currency. For what is open, overdue, paid or still a draft. Open ones come with the oldest due date first.",
      parameters: {
        type: "object",
        properties: {
          which: WHICH_SCHEMA,
          ...FILTERS,
          most: { type: "integer", minimum: 1, maximum: MOST_LISTED },
        },
        required: [],
      },
      reads: true,
      run: listInvoices,
    },
    {
      name: "sum_invoices",
      description:
        "Adds up invoices, each currency by itself, in groups by status, payer, issuer or month of issue. For how much in all, for whom, or when.",
      parameters: {
        type: "object",
        properties: {
          by: { type: "string", enum: [...GROUPS] },
          which: WHICH_SCHEMA,
          ...FILTERS,
        },
        required: ["by"],
      },
      reads: true,
      run: sumInvoices,
    },
    {
      name: "read_invoice",
      description:
        "One invoice in full: its lines, tax, payments, rejections and tags.",
      parameters: WHICH_INVOICE,
      reads: true,
      run: (args: Args, ctx: AssistantContext) =>
        withOne(args, ctx, (invoice) => inFull(invoice, ctx.now)),
    },
    {
      name: "invoice_history",
      description:
        "What happened to one invoice, the newest first: when it was issued, approved, rejected or paid, who did it, why, and since when it has its status.",
      parameters: WHICH_INVOICE,
      reads: true,
      run: (args: Args, ctx: AssistantContext) =>
        withOne(args, ctx, async (invoice) => ({
          id: invoice.id,
          number: invoice.state.invoiceNo || undefined,
          ...(await historyOf(ctx, invoice)),
        })),
    },
  ],
  /** Other documents of the drive aren't for it to judge: they stay as they are. */
  clean(
    records: readonly {
      id: string;
      type: string;
      name: string;
      state: unknown;
    }[],
  ) {
    return Promise.resolve(
      records.flatMap(({ id, type, name, state }) => {
        const clean =
          type === INVOICE ? readable(name, state) : { name, state };
        return clean ? [{ id, ...clean }] : [];
      }),
    );
  },
} as const;

/** Called when the Switchboard sets the subgraph up; again after a reload, which replaces the offer. */
export function offerAssistant(): void {
  const shared = globalThis as { [REGISTRY]?: Map<string, unknown> };
  (shared[REGISTRY] ??= new Map()).set(PACKAGE, assistant);
}
