/**
 * What a bot may change in invoices. It writes drafts, and lets a person send
 * one on its way with a click. `plan` only reads and refuses in a plain
 * sentence what the model would refuse; `run` does what the plan says and
 * reads it back, since a rejected action doesn't fail its job.
 *
 * Not offered, on purpose:
 * - Approving. It lets money go, and whoever approves has to check whom it goes
 *   to. A bot can't see bank details, so its card couldn't show them.
 * - Scheduling, noting, confirming and closing payments. A bot can't know
 *   whether money moved, and paying asks for more than the right to write to
 *   an invoice (`INVOICE_PAYERS`), which a click on a card doesn't check.
 * - Rejecting for good, and deleting: neither can be taken back.
 * - `editStatus`, which jumps over the order of the statuses.
 */
import { createHash } from "node:crypto";
import { deriveDocumentId, hasDerivedDocumentId } from "document-model";
import {
  actions,
  Invoice,
  type InvoiceState,
  InvoiceV1,
  resolveLineItemPrices,
} from "document-models/invoice";
import {
  currencyList,
  isFiatCurrency,
} from "../../editors/invoice-editor/utils/utils.js";
import { validateInvoiceForStatus } from "../../editors/invoice-editor/validation/validationHandler.js";
import {
  type AssistantContext,
  INVOICE,
  type InvoiceRecord,
  invoicesIn,
  invoicesNamed,
} from "./invoice-records.js";
import { isMixed, money } from "./invoice-words.js";
import { readable, safeText, STATUSES } from "./readable.js";

export interface ChangeContext extends AssistantContext {
  /** A mutation on this Switchboard in the owner's name, in process. */
  change(
    subgraph: string | null,
    mutation: string,
    variables?: Record<string, unknown>,
  ): Promise<Record<string, unknown>>;
  changeId: string;
}

type Args = Record<string, unknown>;
export type Step = { type: string; input: Record<string, unknown> };
/** All of a change. Nothing private is in it: the asking app keeps it. */
export interface Todo {
  /** Null for a new invoice. */
  invoiceId: string | null;
  /** How often it was changed before; nothing happens if that isn't so any more. */
  revision: number;
  name: string;
  steps: Step[];
  /** When it was planned: a new invoice's id is made from it as well. */
  at: string;
  /** Goes under the notes that are there, which are only read when it runs. */
  addToNotes: string;
  done: string;
}
export interface Plan {
  title: string;
  lines: { label: string; before?: string; after: string }[];
  touches: string[];
  basis: string;
  todo: Todo;
}

interface Stored {
  id: string;
  name: string;
  version: number;
  revision: number;
  changedAt: number;
  state: InvoiceState;
}

// ── what was said ─────────────────────────────────────────────────────────

const refuse = (sentence: string): never => {
  throw new Error(sentence);
};

/** What people call an argument, where that isn't its name. */
const CALLED: Record<string, string> = {
  addToNotes: "notes",
  issued: "day of issue",
  due: "due date",
  delivered: "day of delivery",
};

/** A text that people see on the invoice. */
function textIn(args: Args, name: string, most: number, isNumber = false) {
  const value = args[name];
  const what = Object.hasOwn(CALLED, name) ? CALLED[name] : name;
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") return refuse(`The ${what} must be a text.`);
  const text = value.trim();
  if (text.length > most) {
    return refuse(`The ${what} can have ${most} letters at most.`);
  }
  // Bank details can't be written by a bot, in no field: money goes where they say, and an account out of a chat could be anybody's.
  if (safeText(text, [], isNumber) !== text) {
    return refuse(
      `In the ${what} there is something like an account, a wallet, a tax number, an e-mail address or a phone number. A bot can't write those: people do that in the app.`,
    );
  }
  return text;
}

function dayIn(args: Args, name: string): string {
  const day = textIn(args, name, 10);
  const at = Date.parse(`${day}T00:00:00Z`);
  // The 31st of June would be read as the 1st of July.
  const isDay =
    /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    !Number.isNaN(at) &&
    new Date(at).toISOString().startsWith(day);
  return !day || isDay
    ? day
    : refuse(`${day} isn't a day. Give it as 2026-11-30.`);
}

function numberIn(args: Args, name: string, least: number, most: number) {
  const value = args[name];
  if (value === undefined || value === null) return undefined;
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < least ||
    value > most
  ) {
    return refuse(`The ${name} must be a number from ${least} to ${most}.`);
  }
  return value;
}

const objectsIn = (args: Args, name: string): Args[] => {
  const value = args[name];
  if (value === undefined || value === null) return [];
  return Array.isArray(value) &&
    value.every((one) => one !== null && typeof one === "object")
    ? (value as Args[])
    : refuse(`The ${name} must be a list.`);
};

const MOST_LINES = 15;
const MOST_MONEY = 1_000_000_000;

/** What a line costs, by the model's own sums; with all four prices, since version 1 asks for them. */
function pricesOf(
  stored: InvoiceState["lineItems"][0] | null,
  given: Args,
): Record<string, number> {
  const pricing = resolveLineItemPrices(stored, {
    quantity: numberIn(given, "quantity", 0.000001, MOST_MONEY),
    taxPercent: numberIn(given, "taxPercent", 0, 100),
    unitPriceTaxExcl: numberIn(given, "price", -MOST_MONEY, MOST_MONEY),
  });
  if (!pricing.ok) return refuse("Each line needs a quantity and a price.");
  return { ...pricing.prices };
}

function newLine(given: Args, currency: string): Step {
  const description = textIn(given, "description", 500);
  if (!description) refuse("Each line needs a description.");
  if (given.taxPercent === undefined || given.taxPercent === null) {
    refuse(`What is the tax rate of “${description}”? Give 0 for none.`);
  }
  return {
    type: "ADD_LINE_ITEM",
    input: { description, currency, ...pricesOf(null, given) },
  };
}

const lineSaid = (line: {
  description?: unknown;
  quantity?: unknown;
  taxPercent?: unknown;
  unitPriceTaxExcl?: unknown;
  totalPriceTaxIncl?: unknown;
  currency?: unknown;
}) =>
  `${String(line.description)}: ${String(line.quantity)} × ${money(Number(line.unitPriceTaxExcl), String(line.currency))} + ${String(line.taxPercent)}% tax = ${money(Number(line.totalPriceTaxIncl), String(line.currency))}`;

// ── the invoice itself ────────────────────────────────────────────────────

/** An invoice as it is stored, with what no AI may read: only for the model and the checks here. */
async function storedInvoice(
  ctx: AssistantContext,
  id: string,
): Promise<Stored> {
  const { document } = await ctx.ask(
    null,
    `query Invoice($id: String!) {
      document(idOrSlug: $id) {
        document { id name documentType state lastModifiedAtUtcIso revisionsList { scope revision } }
      }
    }`,
    { id },
  );
  const found = (
    document as {
      document: {
        id: string;
        name: string | null;
        documentType: string;
        lastModifiedAtUtcIso: string;
        revisionsList: { scope: string; revision: number }[];
        state: { global: InvoiceState; document?: { version?: number } };
      };
    }
  ).document;
  if (found.documentType !== INVOICE) return refuse("That isn't an invoice.");
  return {
    id: found.id,
    name: found.name ?? "",
    version: found.state.document?.version ?? 1,
    revision:
      found.revisionsList.find(({ scope }) => scope === "global")?.revision ??
      0,
    changedAt: Date.parse(found.lastModifiedAtUtcIso),
    state: found.state.global,
  };
}

/** The one that was meant, only out of the invoices that the bot may read here. */
async function oneMeant(args: Args, ctx: AssistantContext) {
  const all = await invoicesIn(ctx);
  const name = typeof args.invoice === "string" ? args.invoice : "";
  const found = invoicesNamed(all, name);
  if (found.length === 0) refuse("There is no such invoice here.");
  if (found.length > 1) {
    refuse("Several invoices are called that. Say which one by its id.");
  }
  const [record] = found;
  return { all, record, stored: await storedInvoice(ctx, record.id) };
}

/** What the invoice says after these steps; throws what the model refuses. */
function after(stored: Pick<Stored, "state" | "version">, steps: Step[]) {
  const model = stored.version === 1 ? InvoiceV1 : Invoice;
  let document = Invoice.utils.createDocument(
    Invoice.utils.createState({ global: structuredClone(stored.state) }),
  );
  for (const step of steps) {
    const before = document.operations.global.length;
    document = model.reducer(document, {
      ...actions.cancel({}),
      ...step,
    });
    const error = document.operations.global.slice(before).at(-1)?.error;
    if (error) refuse(`The invoice can't take that: ${error}`);
  }
  return document.state.global;
}

/** The same, however it was sent: an empty field may be there or not. */
const asWritten = (value: unknown): string =>
  JSON.stringify(value, (_, inner: unknown) =>
    inner !== null && typeof inner === "object" && !Array.isArray(inner)
      ? Object.fromEntries(
          Object.entries(inner)
            .filter(([, one]) => one !== null && one !== undefined)
            .toSorted(([a], [b]) => (a < b ? -1 : 1)),
        )
      : inner,
  );

/** Ids that come out the same if it runs again. */
function idFrom(...parts: (string | number)[]): string {
  const hash = createHash("sha256").update(parts.join("/")).digest("hex");
  return hash.replace(
    /^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*$/,
    "$1-$2-4$3-8$4-$5",
  );
}

/** The steps as the invoice gets them, with ids and with the notes that it has. */
function stepsOf(todo: Todo, state: InvoiceState, changeId: string): Step[] {
  const steps = todo.steps.map(({ type, input }, at) => ({
    type,
    input:
      type === "ADD_LINE_ITEM" || type === "REJECT"
        ? { ...input, id: idFrom(changeId, "part", at) }
        : input,
  }));
  if (!todo.addToNotes) return steps;
  const notes = [state.notes?.trim(), todo.addToNotes].filter(Boolean);
  return [
    ...steps,
    { type: "EDIT_INVOICE", input: { notes: notes.join("\n") } },
  ];
}

// ── planning ──────────────────────────────────────────────────────────────

const called = ({ title, state }: InvoiceRecord) => state.invoiceNo || title;

function noOtherWith(
  number: string,
  issuer: string,
  all: readonly InvoiceRecord[],
  but?: string,
) {
  const other = all.find(
    ({ id, state }) =>
      id !== but &&
      state.invoiceNo.toLowerCase() === number.toLowerCase() &&
      state.issuer.name.toLowerCase() === issuer.toLowerCase(),
  );
  if (number && other) {
    refuse(`${issuer || "The issuer"} already has an invoice ${number}.`);
  }
}

function planOf(
  title: string,
  lines: Plan["lines"],
  stored: Stored | null,
  { driveId, now }: AssistantContext,
  todo: Pick<Todo, "steps" | "done"> & Partial<Todo>,
): Plan {
  const whole = {
    invoiceId: stored?.id ?? null,
    revision: stored?.revision ?? 0,
    name: "",
    at: new Date(now).toISOString(),
    addToNotes: "",
    ...todo,
  };
  // Refused now rather than after somebody let it happen.
  const state = stored?.state ?? Invoice.utils.createState().global;
  after(
    { state, version: stored?.version ?? 2 },
    stepsOf(whole, state, "plan"),
  );
  return {
    title: title.slice(0, 120),
    lines: lines.filter(({ after }) => after !== ""),
    touches: [stored?.id ?? driveId],
    basis: stored ? `${stored.id}@${stored.revision}` : "new",
    todo: whole,
  };
}

const totalsSaid = (state: InvoiceState): Plan["lines"] => [
  {
    label: "Without tax",
    after: money(state.totalPriceTaxExcl, state.currency),
  },
  {
    label: "Tax",
    after: money(
      state.totalPriceTaxIncl - state.totalPriceTaxExcl,
      state.currency,
    ),
  },
  { label: "Total", after: money(state.totalPriceTaxIncl, state.currency) },
];

async function planDraft(args: Args, ctx: AssistantContext): Promise<Plan> {
  if (ctx.types && !ctx.types.includes(INVOICE)) {
    refuse("Invoices aren't open to this bot here.");
  }
  const issuer = textIn(args, "issuer", 200);
  const payer = textIn(args, "payer", 200);
  if (!issuer || !payer) refuse("Say who issues the invoice and who pays it.");
  const currency = textIn(args, "currency", 10).toUpperCase();
  const known = currencyList.map(({ ticker }) => ticker);
  if (!known.includes(currency)) {
    refuse(`Say the currency: one of ${known.join(", ")}.`);
  }
  const given = objectsIn(args, "lines");
  if (given.length === 0 || given.length > MOST_LINES) {
    refuse(`An invoice made by a bot has 1 to ${MOST_LINES} lines.`);
  }
  const number = textIn(args, "number", 60, true);
  noOtherWith(number, issuer, await invoicesIn(ctx));
  const [due, delivered] = [dayIn(args, "due"), dayIn(args, "delivered")];
  const notes = textIn(args, "notes", 1_000);
  const lines = given.map((line) => newLine(line, currency));
  const steps: Step[] = [
    {
      type: "EDIT_INVOICE",
      input: {
        currency,
        ...(number ? { invoiceNo: number } : {}),
        ...(due ? { dateDue: due } : {}),
        ...(delivered ? { dateDelivered: delivered } : {}),
      },
    },
    { type: "EDIT_ISSUER", input: { name: issuer } },
    { type: "EDIT_PAYER", input: { name: payer } },
    ...lines,
  ];
  const plain = Invoice.utils.createState().global;
  const total = after(
    { state: plain, version: 2 },
    steps.map((step, at) => ({
      ...step,
      input:
        step.type === "ADD_LINE_ITEM"
          ? { ...step.input, id: String(at) }
          : step.input,
    })),
  );
  const name = number ? `Invoice ${number}` : `Invoice for ${payer}`;
  return planOf(
    `Prepare a draft invoice for ${payer}`,
    [
      { label: "Issuer", after: issuer },
      { label: "Payer", after: payer },
      { label: "Number", after: number || "none yet" },
      { label: "Delivered", after: delivered },
      { label: "Due", after: due || "no date" },
      ...lines.map(({ input }, at) => ({
        label: `Line ${at + 1}`,
        after: lineSaid(input),
      })),
      ...totalsSaid(total),
      { label: "Notes", after: notes },
      {
        label: "Still missing",
        after: "Addresses and bank details: people add them in the app.",
      },
    ],
    null,
    ctx,
    {
      name,
      steps,
      addToNotes: notes,
      done: `The draft “${name}” is there: ${money(total.totalPriceTaxIncl, currency)} with tax. Addresses and bank details are still missing.`,
    },
  );
}

async function planCorrection(
  args: Args,
  ctx: AssistantContext,
): Promise<Plan> {
  const { all, record, stored } = await oneMeant(args, ctx);
  const { state } = stored;
  const name = called(record);
  if (state.status !== "DRAFT" && state.status !== "REJECTED") {
    refuse(
      `${name} has the status “${STATUSES[state.status].said}”. Only drafts and rejected invoices can be changed.`,
    );
  }
  const number = textIn(args, "number", 60, true);
  noOtherWith(number, record.state.issuer.name, all, record.id);
  const [due, delivered] = [dayIn(args, "due"), dayIn(args, "delivered")];
  const notes = textIn(args, "addToNotes", 1_000);
  const changed = objectsIn(args, "changeLines");
  const added = objectsIn(args, "addLines");
  if (changed.length + added.length > MOST_LINES) {
    refuse(`A bot changes ${MOST_LINES} lines at once at most.`);
  }
  const rows: Plan["lines"] = [
    { label: "Number", before: record.state.invoiceNo, after: number },
    {
      label: "Delivered",
      before: record.state.dateDelivered ?? "no date",
      after: delivered,
    },
    { label: "Due", before: record.state.dateDue ?? "no date", after: due },
  ];
  const steps: Step[] = [];
  if (number || due || delivered) {
    steps.push({
      type: "EDIT_INVOICE",
      input: {
        ...(number ? { invoiceNo: number } : {}),
        ...(due ? { dateDue: due } : {}),
        ...(delivered ? { dateDelivered: delivered } : {}),
      },
    });
  }
  const seen = new Set<number>();
  for (const given of changed) {
    const at = Number(given.line) - 1;
    const line = state.lineItems.at(at);
    if (!Number.isInteger(at) || at < 0 || !line) {
      return refuse(`${name} has no line ${String(given.line)}.`);
    }
    if (seen.has(at)) refuse(`Line ${at + 1} is there twice.`);
    seen.add(at);
    const description = textIn(given, "description", 500);
    const isPriced = ["quantity", "price", "taxPercent"].some(
      (field) => given[field] !== undefined && given[field] !== null,
    );
    if (!description && !isPriced)
      refuse(`Say what changes in line ${at + 1}.`);
    const input = {
      id: line.id,
      ...(description ? { description } : {}),
      ...(isPriced ? pricesOf(line, given) : {}),
    };
    steps.push({ type: "EDIT_LINE_ITEM", input });
    // The readable one, so that nothing private gets onto the card.
    const before = record.state.lineItems[at];
    rows.push({
      label: `Line ${at + 1}`,
      before: lineSaid(before),
      after: lineSaid({ ...before, ...input }),
    });
  }
  for (const given of added) {
    const step = newLine(given, state.currency);
    steps.push(step);
    rows.push({ label: "New line", after: lineSaid(step.input) });
  }
  if (steps.length === 0 && !notes) refuse("Say what should change.");
  const result = after(
    stored,
    stepsOf({ steps, addToNotes: notes } as Todo, state, "plan"),
  );
  if (result.totalPriceTaxIncl !== state.totalPriceTaxIncl) {
    rows.push({
      label: "Total",
      before: money(state.totalPriceTaxIncl, state.currency),
      after: money(result.totalPriceTaxIncl, state.currency),
    });
  }
  rows.push({ label: "Added to the notes", after: notes });
  return planOf(`Change the invoice ${name}`, rows, stored, ctx, {
    steps,
    addToNotes: notes,
    done: `${name} was changed. Its total is ${money(result.totalPriceTaxIncl, state.currency)} with tax.`,
  });
}

/** What somebody has to see before they send an invoice on its way. */
const whatItIs = ({ title, state }: InvoiceRecord): Plan["lines"] => [
  { label: "Invoice", after: title },
  { label: "Issuer", after: state.issuer.name || "no name" },
  { label: "Payer", after: state.payer.name || "no name" },
  {
    label: "Total",
    after: isMixed(state)
      ? "lines in several currencies"
      : `${money(state.totalPriceTaxIncl, state.currency)} with tax, ${state.lineItems.length} ${state.lineItems.length === 1 ? "line" : "lines"}`,
  },
];

async function planIssue(args: Args, ctx: AssistantContext): Promise<Plan> {
  const { all, record, stored } = await oneMeant(args, ctx);
  const { state } = stored;
  if (state.status !== "DRAFT" && state.status !== "REJECTED") {
    refuse(
      `${called(record)} has the status “${STATUSES[state.status].said}”, so it can't be issued.`,
    );
  }
  // The model would let this through; the editor doesn't, and neither does this.
  if (state.rejections.some(({ final }) => final)) {
    refuse(`${called(record)} was rejected for good.`);
  }
  if (isMixed(record.state)) {
    refuse(`The lines of ${called(record)} are in several currencies.`);
  }
  const number = textIn(args, "number", 60, true) || state.invoiceNo.trim();
  if (!number) refuse("It needs a number first. Say which.");
  noOtherWith(number, record.state.issuer.name, all, record.id);
  const issued =
    dayIn(args, "issued") ||
    record.state.dateIssued ||
    new Date(ctx.now).toISOString().slice(0, 10);
  const { failures } = validateInvoiceForStatus(
    "ISSUED",
    { ...state, invoiceNo: number },
    isFiatCurrency,
  );
  if (failures.length > 0) {
    const what = [...new Set(failures.map(({ message }) => message))];
    refuse(
      `It can't be issued yet. People have to add this in the app: ${what.join("; ")}.`,
    );
  }
  return planOf(
    `Issue the invoice ${readable("", { ...state, invoiceNo: number })?.state.invoiceNo ?? ""}`,
    [
      ...whatItIs(record),
      { label: "Number", after: number },
      { label: "Issued", after: issued },
      { label: "Due", after: record.state.dateDue ?? "no date" },
      {
        label: "Paid to",
        after:
          "What the invoice says. A bot can't see it: check it in the app first.",
      },
      {
        label: "Then",
        after:
          "It waits for approval, and can't be changed any more unless it is rejected.",
      },
    ],
    stored,
    ctx,
    {
      steps: [
        { type: "ISSUE", input: { invoiceNo: number, dateIssued: issued } },
      ],
      done: `${number} is issued and waits for approval.`,
    },
  );
}

async function planRejection(args: Args, ctx: AssistantContext): Promise<Plan> {
  const { record, stored } = await oneMeant(args, ctx);
  const name = called(record);
  if (stored.state.status !== "ISSUED") {
    refuse(
      `${name} has the status “${STATUSES[stored.state.status].said}”. Only an issued one that waits for approval can be rejected.`,
    );
  }
  const reason = textIn(args, "reason", 1_000);
  if (!reason) refuse("Say why it is rejected.");
  return planOf(
    `Reject the invoice ${name}`,
    [
      ...whatItIs(record),
      { label: "Why", after: reason },
      {
        label: "Then",
        after: "The issuer can correct it and issue it again.",
      },
    ],
    stored,
    ctx,
    {
      steps: [{ type: "REJECT", input: { reason, final: false } }],
      done: `${name} is rejected. It can be corrected and issued again.`,
    },
  );
}

async function planCancel(args: Args, ctx: AssistantContext): Promise<Plan> {
  const { record, stored } = await oneMeant(args, ctx);
  const name = called(record);
  if (stored.state.status !== "DRAFT") {
    refuse(
      `${name} has the status “${STATUSES[stored.state.status].said}”. Only a draft can be cancelled.`,
    );
  }
  return planOf(
    `Cancel the draft ${name}`,
    [
      ...whatItIs(record),
      { label: "Then", after: "It can be made a draft again in the app." },
    ],
    stored,
    ctx,
    {
      steps: [{ type: "CANCEL", input: {} }],
      done: `The draft ${name} is cancelled.`,
    },
  );
}

// ── running ───────────────────────────────────────────────────────────────

/**
 * An empty invoice with the id that it had the first time, if this is the
 * second. The reactor takes an id only if it follows from the rest of the
 * header, so that has to be the same as well.
 */
function emptyInvoice({ name, at }: Todo, changeId: string) {
  const document = Invoice.utils.createDocument();
  const { header } = document;
  const nonce = idFrom(changeId, "invoice");
  const isDerived = hasDerivedDocumentId(header);
  Object.assign(header, {
    id: nonce,
    name,
    createdAtUtcIso: at,
    lastModifiedAtUtcIso: at,
    sig: { ...header.sig, nonce },
  });
  if (isDerived) {
    const { documentType, protocolVersions = {} } = header;
    header.id = deriveDocumentId({
      documentType,
      createdAtUtcIso: at,
      nonce,
      protocolVersions,
    });
  }
  return document;
}

/** The new invoice, empty; the one of the first time, if this is the second. */
async function madeInvoice(todo: Todo, ctx: ChangeContext): Promise<Stored> {
  const document = emptyInvoice(todo, ctx.changeId);
  const { id } = document.header;
  if ((await invoicesIn(ctx)).some((one) => one.id === id)) {
    return storedInvoice(ctx, id);
  }
  await ctx.change(
    null,
    `mutation Make($document: JSONObject!, $drive: String) {
      createDocument(document: $document, parentIdOrSlug: $drive) { id }
    }`,
    { document, drive: ctx.driveId },
  );
  return storedInvoice(ctx, id);
}

/** Whether this very change is already in it. */
async function wasDone(ctx: ChangeContext, id: string, since: number) {
  const { documentOperations } = await ctx.ask(
    null,
    `query Since($id: String!, $since: Int) {
      documentOperations(filter: { documentIdOrSlug: $id, scopes: ["global"], sinceRevision: $since }, paging: { limit: 100 }) {
        items { error action { id } }
      }
    }`,
    { id, since },
  );
  const first = idFrom(ctx.changeId, "action", 0);
  return (
    documentOperations as {
      items: { error?: string | null; action: { id: string } }[];
    }
  ).items.some(({ error, action }) => !error && action.id === first);
}

async function run(given: unknown, ctx: ChangeContext) {
  const todo = given as Todo;
  const stored = todo.invoiceId
    ? await storedInvoice(ctx, todo.invoiceId)
    : await madeInvoice(todo, ctx);
  const { id, revision } = stored;
  const done = {
    text: todo.done,
    documents: [
      { id, title: readable(stored.name, stored.state)?.name ?? "Invoice" },
    ],
  };
  if (revision !== todo.revision) {
    if (await wasDone(ctx, id, todo.revision)) return done;
    refuse("The invoice was changed in the meantime, so nothing was done.");
  }
  const steps = stepsOf(todo, stored.state, ctx.changeId);
  const wanted = after(stored, steps);
  // They run in the order of their times, so each is later than the last.
  const from = Math.max(ctx.now, stored.changedAt + 1);
  const { executeBatch } = await ctx.change(
    null,
    `mutation Change($jobs: [ExecutionJobInput!]!) {
      executeBatch(jobs: $jobs) { jobs { job { status error errorName } } }
    }`,
    {
      jobs: [
        {
          key: "change",
          documentIdOrSlug: id,
          scope: "global",
          branch: "main",
          dependsOn: [],
          actions: steps.map((step, at) => ({
            ...step,
            id: idFrom(ctx.changeId, "action", at),
            scope: "global",
            timestampUtcMs: new Date(from + at).toISOString(),
          })),
        },
      ],
    },
  );
  const [{ job }] = (
    executeBatch as {
      jobs: { job: { status: string; errorName: string | null } }[];
    }
  ).jobs;
  if (job.status === "FAILED") {
    refuse(
      job.errorName === "AuthorizationDeniedError"
        ? "The bot's owner may not change this invoice."
        : "The Switchboard didn't take the change.",
    );
  }
  const now = await storedInvoice(ctx, id);
  if (asWritten(now.state) !== asWritten(wanted)) {
    refuse(
      "The change was sent, but the invoice doesn't say what it should now. Look at it in the app.",
    );
  }
  return done;
}

// ── the offer ─────────────────────────────────────────────────────────────

const text = (description: string) => ({ type: "string", description });
const LINE = {
  description: text("What was done or delivered"),
  quantity: { type: "number" },
  price: {
    type: "number",
    description: "Per unit, without tax. Work it out if they gave it with tax",
  },
  taxPercent: {
    type: "number",
    description: "Such as 19, and 0 for none. Ask if nobody said it",
  },
};
const INVOICE_NAMED = text("Its id, number or name");
const NEW_LINES = {
  type: "array",
  items: {
    type: "object",
    properties: LINE,
    required: ["description", "quantity", "price", "taxPercent"],
  },
};

export const changes = [
  {
    name: "draft_invoice",
    label: "Prepare draft invoices",
    about:
      "Writes a new draft from what somebody says. Nobody owes anything until a person issues it.",
    description:
      "Prepares a new draft invoice from what somebody wrote. Never guess a name, a price, a tax rate or a currency: ask. It can't hold bank details, addresses, e-mail addresses or phone numbers: people add them in the app.",
    parameters: {
      type: "object",
      properties: {
        issuer: text("Who asks for the money"),
        payer: text("Who pays"),
        currency: text("Such as EUR or USDS"),
        lines: NEW_LINES,
        number: text("The invoice's number, if somebody gave one"),
        due: text("The day it is due: 2026-11-30"),
        delivered: text("The day of delivery: 2026-11-30"),
        notes: text("Printed on the invoice"),
      },
      required: ["issuer", "payer", "currency", "lines"],
    },
    careful: false,
    plan: planDraft,
    run,
  },
  {
    name: "change_invoice",
    label: "Correct drafts and rejected invoices",
    about:
      "Changes number, days and lines, or adds to the notes. Issued invoices stay as they are.",
    description:
      "Changes a draft or a rejected invoice: its number, days and lines, or adds to its notes. Read the invoice first: lines go by their number there. It can't take a line out or change who issues or pays: that is for people in the app.",
    parameters: {
      type: "object",
      properties: {
        invoice: INVOICE_NAMED,
        number: text("A new number"),
        due: text("The day it is due: 2026-11-30"),
        delivered: text("The day of delivery: 2026-11-30"),
        changeLines: {
          type: "array",
          items: {
            type: "object",
            properties: { line: { type: "integer", minimum: 1 }, ...LINE },
            required: ["line"],
          },
        },
        addLines: NEW_LINES,
        addToNotes: text("Printed on the invoice, under what is there"),
      },
      required: ["invoice"],
    },
    careful: false,
    plan: planCorrection,
    run,
  },
  {
    name: "issue_invoice",
    label: "Issue invoices",
    about: "Asks the payer for the money. A person always has to say yes.",
    description:
      "Issues a draft, or a rejected invoice that was corrected, so that it waits for the payer's approval. Only when somebody asks for it.",
    parameters: {
      type: "object",
      properties: {
        invoice: INVOICE_NAMED,
        number: text("Its number, if it has none yet"),
        issued: text("The day of issue, if not today: 2026-11-30"),
      },
      required: ["invoice"],
    },
    careful: true,
    plan: planIssue,
    run,
  },
  {
    name: "reject_invoice",
    label: "Reject invoices",
    about:
      "Sends an issued invoice back with a reason. It can be corrected and issued again.",
    description:
      "Rejects an issued invoice that waits for approval, with the reason that somebody gave. Only when somebody asks for it.",
    parameters: {
      type: "object",
      properties: {
        invoice: INVOICE_NAMED,
        reason: text("Why, for the issuer to read"),
      },
      required: ["invoice", "reason"],
    },
    careful: true,
    plan: planRejection,
    run,
  },
  {
    name: "cancel_draft",
    label: "Cancel drafts",
    about: "Gives up a draft. It can be made a draft again in the app.",
    description:
      "Cancels a draft invoice that nobody needs. Only when somebody asks for it.",
    parameters: {
      type: "object",
      properties: { invoice: INVOICE_NAMED },
      required: ["invoice"],
    },
    careful: true,
    plan: planCancel,
    run,
  },
] as const;
