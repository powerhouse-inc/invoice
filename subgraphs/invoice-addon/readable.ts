/**
 * What of an invoice an AI may read. An invoice holds bank details, wallets,
 * tax numbers and private addresses, so this is a list of what goes out:
 * a field that the model gets later stays in until somebody adds it here.
 */
import type { Status } from "document-models/invoice";

/** The statuses in people's words, and what an invoice in one of them is. */
export const STATUSES = {
  DRAFT: { said: "draft", is: "draft" },
  ISSUED: { said: "issued, waits for approval", is: "open" },
  ACCEPTED: { said: "approved, waits for payment", is: "open" },
  PAYMENTSCHEDULED: { said: "payment scheduled", is: "open" },
  PAYMENTSENT: { said: "payment sent, not confirmed yet", is: "open" },
  PAYMENTISSUE: { said: "problem with the payment", is: "open" },
  PAYMENTRECEIVED: { said: "paid", is: "paid" },
  PAYMENTCLOSED: { said: "closed", is: "closed" },
  REJECTED: { said: "rejected", is: "rejected" },
  CANCELLED: { said: "cancelled", is: "cancelled" },
} as const satisfies Record<Status, { said: string; is: string }>;

const KEPT_OUT = "[kept out]";
/** Longer texts are cut. */
const MOST_LETTERS = 4_000;

/** Dates, years and amounts, which look like numbers of accounts and phones. */
const HARMLESS =
  /(\b\d{4}-\d{2}-\d{2}(?:T[\d:.]+Z?)?|\b\d{1,2}[./]\d{1,2}[./](?:\d{4}|\d{2})\b|\b20\d\d ?[-–/] ?20\d\d\b|\b[1-9]\d{0,2}(?:\.\d{3})+,\d{2}\b)/;
const PATTERNS = [
  // E-mail addresses, wallets and their names.
  /[^\s@<>()]+@[^\s@<>()]+\.[^\s@<>()]+/g,
  /\b0x[0-9a-f]{6,}/gi,
  /\b[\w-]+\.eth\b/gi,
  /\b(?=[a-z]*\d)(?=\d*[a-z])[a-z\d]{20,}\b/gi,
  // IBANs, in groups or in one piece.
  /\b[A-Z]{2}\d{2}(?:[ -]?[A-Z\d]{4}){2,7}(?:[ -]?[A-Z\d]{1,3})?\b/g,
  /\b[a-z]{2}\d{2}[a-z\d]{11,30}\b/gi,
  // Whatever is called an account, a tax number and the like.
  /\b(?:BIC|SWIFT)\b[\s:.#=-]*(?:code\b[\s:.]*)?[a-z\d]{8,11}\b/gi,
  /\b(?:IBAN|ABA|EIN|TIN|SSN|acc(?:oun)?t|konto(?:nummer)?|sort code|routing|phone|tel(?:ephone|efon)?|mobile)\b[\s.:#=-]*(?:(?:no|nr|number|code|is)\b[\s.:#=-]*)*[^\s\d]*\d\S*/gi,
  /\b(?:VAT|tax|USt|registration)\b[\s.-]*(?:id|idnr|no|nr|number)\b[\s.:#=-]*[^\s\d]*\d\S*/gi,
];
/** Seven digits or more: numbers of phones, accounts, taxes and companies. */
const LONG_NUMBER = /\+?\d(?:[\s()./–-]{0,3}\d){6,}/g;

/** Texts that people wrote, without what looks private. */
export function safeText(
  text: string,
  known: readonly string[] = [],
  keepNumbers = false,
): string {
  let safe = text.slice(0, MOST_LETTERS);
  for (const value of known) {
    const loose = Array.from(value.replace(/\s/g, ""))
      .map((letter) => RegExp.escape(letter))
      .join(String.raw`[\s.-]*`);
    safe = safe.replace(new RegExp(loose, "gi"), KEPT_OUT);
  }
  for (const pattern of PATTERNS) safe = safe.replace(pattern, KEPT_OUT);
  if (keepNumbers) return safe;
  return safe
    .split(HARMLESS)
    .map((part, at) =>
      at % 2 === 1 ? part : part.replace(LONG_NUMBER, KEPT_OUT),
    )
    .join("");
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const words = (value: unknown) => (typeof value === "string" ? value : "");
const amount = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : 0;
const day = (value: unknown) =>
  /^\d{4}-\d{2}-\d{2}/.exec(words(value))?.[0] ?? null;
const list = (value: unknown) =>
  Array.isArray(value) ? value.filter(isObject) : [];

/** Too common to be looked for in a text. */
const COMMON = new Set([
  "country",
  "city",
  "stateProvince",
  "accountType",
  "chainName",
  "chainId",
]);

function leavesOf(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(leavesOf);
  if (!isObject(value)) return [];
  return Object.entries(value).flatMap(([field, inner]) =>
    COMMON.has(field) ? [] : leavesOf(inner),
  );
}

/** What the invoice itself says is private: found again in its other texts. */
function privateValues(state: Record<string, unknown>): string[] {
  const shown = [state.issuer, state.payer]
    .map((party) => words(isObject(party) ? party.name : ""))
    .concat(words(state.invoiceNo))
    .join("\n")
    .toLowerCase();
  const parties = [state.issuer, state.payer].map((party) =>
    isObject(party) ? { ...party, name: null } : null,
  );
  const payments = list(state.payments).map(({ processorRef, txnRef }) => [
    processorRef,
    txnRef,
  ]);
  return leavesOf([parties, payments])
    .map((value) => value.trim())
    .filter(
      (value) =>
        value.replace(/\s/g, "").length >= 5 &&
        value.length <= 200 &&
        !shown.includes(value.toLowerCase()),
    );
}

export type ReadableLine = ReturnType<typeof readableState>["lineItems"][0];
export type ReadableInvoice = ReturnType<typeof readableState>;

/** A text out of this invoice, such as a reason in its history. */
export const textsOf = (state: unknown) => {
  const known = isObject(state) ? privateValues(state) : [];
  return (value: unknown) => safeText(words(value), known);
};

function readableState(state: Record<string, unknown>, status: Status) {
  const text = textsOf(state);
  const nameOf = (party: unknown) => ({
    name: safeText(words(isObject(party) ? party.name : "")).trim(),
  });
  const currencyOf = (value: unknown) =>
    /^[a-z\d$]{1,10}$/i.exec(words(value).trim())?.[0].toUpperCase() ?? "";
  const tagsOf = (tags: unknown) =>
    list(tags).map(({ dimension, value, label }) => ({
      dimension: text(dimension),
      label: text(label) || text(value),
    }));
  const reason = words(state.closureReason);
  const lineItems = list(state.lineItems).map((line) => ({
    description: text(line.description),
    quantity: amount(line.quantity),
    taxPercent: amount(line.taxPercent),
    currency: currencyOf(line.currency),
    unitPriceTaxExcl: amount(line.unitPriceTaxExcl),
    totalPriceTaxExcl: amount(line.totalPriceTaxExcl),
    totalPriceTaxIncl: amount(line.totalPriceTaxIncl),
    tags: tagsOf(line.lineItemTag),
    receipts: Array.isArray(line.receipts) ? line.receipts.length : 0,
  }));
  // Its lines can have a currency before it has one itself.
  const ofLines = [
    ...new Set(lineItems.map((line) => line.currency).filter(Boolean)),
  ];
  return {
    status,
    invoiceNo: safeText(words(state.invoiceNo), [], true).trim(),
    dateIssued: day(state.dateIssued),
    dateDue: day(state.dateDue),
    dateDelivered: day(state.dateDelivered),
    issuer: nameOf(state.issuer),
    payer: nameOf(state.payer),
    currency:
      currencyOf(state.currency) || (ofLines.length === 1 ? ofLines[0] : ""),
    lineItems,
    totalPriceTaxExcl: amount(state.totalPriceTaxExcl),
    totalPriceTaxIncl: amount(state.totalPriceTaxIncl),
    // Where people write how to pay them: too often an account.
    hasNotes: words(state.notes).trim() !== "",
    rejections: list(state.rejections).map(({ reason, final }) => ({
      reason: text(reason),
      final: final === true,
    })),
    payments: list(state.payments).map((payment) => ({
      paymentDate: day(payment.paymentDate),
      confirmed: payment.confirmed === true,
      amount: amount(payment.amount),
      issue: text(payment.issue),
    })),
    payAfter: day(state.payAfter),
    tags: tagsOf(state.invoiceTags),
    closureReason: /^(?:UNDERPAID|OVERPAID|CANCELLED)$/.exec(reason)?.[0],
  };
}

/** An invoice for an AI; null for one that can't be understood. */
export function readable(
  name: string,
  state: unknown,
): { name: string; state: ReadableInvoice } | null {
  if (!isObject(state)) return null;
  const status = words(state.status);
  if (!Object.hasOwn(STATUSES, status)) return null;
  const clean = readableState(state, status as Status);
  const { invoiceNo } = clean;
  const text = textsOf(state);
  // The invoice's own number may be a long one.
  const title =
    invoiceNo.length > 2
      ? name.split(invoiceNo).map(text).join(invoiceNo)
      : text(name);
  return {
    name: title.trim() || `Invoice ${invoiceNo}`.trim(),
    state: clean,
  };
}
