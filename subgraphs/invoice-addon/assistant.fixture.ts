/** Made-up invoices, with something private in every place there is, and a Switchboard that holds them. */
import { actions, createInvoiceDocument } from "document-models/invoice";
import type { AssistantContext } from "./invoice-records.js";

export const NOW = Date.parse("2026-12-26T10:00:00.000Z");
export const MIRA = "0x1111111111111111111111111111111111111111";
export const STRANGER = "0x2222222222222222222222222222222222222222";
export const PRIVATE = {
  iban: "DE89 3704 0044 0532 0130 00",
  bic: "COBADEFFXXX",
  bank: "Kiesel Bank",
  wallet: "0x3333333333333333333333333333333333333333",
  tax: "HRB-77-K",
  email: "mira@example.com",
  tel: "+49 171 2345678",
  street: "Birkenweg 12",
  txn: "txn-marigold",
  note: "Please pay by hand",
  later: "a field of tomorrow",
};

type State = Parameters<typeof createInvoiceDocument>[0] extends
  | { global?: infer Global }
  | undefined
  ? NonNullable<Global>
  : never;

const address = {
  streetAddress: PRIVATE.street,
  extendedAddress: null,
  city: "Berlin",
  postalCode: "10999",
  country: "DE",
  stateProvince: null,
};
export const party = (name: string) => ({
  id: { taxId: PRIVATE.tax, corpRegId: null },
  name,
  address,
  contactInfo: { tel: PRIVATE.tel, email: PRIVATE.email },
  country: "DE",
  paymentRouting: {
    bank: {
      name: PRIVATE.bank,
      address,
      ABA: "021000021",
      BIC: PRIVATE.bic,
      SWIFT: null,
      accountNum: PRIVATE.iban,
      accountType: null,
      beneficiary: name,
      intermediaryBank: null,
      memo: null,
    },
    wallet: {
      rpc: null,
      chainName: "Base",
      chainId: "8453",
      address: PRIVATE.wallet,
    },
  },
});
export const line = (
  id: string,
  currency: string,
  quantity: number,
  unit: number,
  taxPercent = 19,
) => ({
  id,
  description: `Work ${id}`,
  quantity,
  taxPercent,
  currency,
  unitPriceTaxExcl: unit,
  unitPriceTaxIncl: unit * (1 + taxPercent / 100),
  totalPriceTaxExcl: quantity * unit,
  totalPriceTaxIncl: quantity * unit * (1 + taxPercent / 100),
  lineItemTag: [],
  receipts: [],
});
type Line = ReturnType<typeof line>;

export function invoice(id: string, given: State & { lineItems: Line[] }) {
  const sum = (field: "totalPriceTaxExcl" | "totalPriceTaxIncl") =>
    given.lineItems.reduce((all, one) => all + one[field], 0);
  const { state } = createInvoiceDocument({
    global: {
      invoiceNo: id.toUpperCase(),
      currency: given.lineItems.at(0)?.currency ?? "",
      issuer: party("Mira Holt"),
      payer: party("Larkbook GmbH"),
      totalPriceTaxExcl: sum("totalPriceTaxExcl"),
      totalPriceTaxIncl: sum("totalPriceTaxIncl"),
      notes: PRIVATE.note,
      ...given,
    },
  });
  return {
    id: `invoice-${id}`,
    name: `Invoice ${id}`,
    documentType: "powerhouse/invoice",
    revisionsList: [{ scope: "global", revision: 5 }],
    lastModifiedAtUtcIso: "2026-12-20T08:00:00.000Z",
    state: {
      ...state,
      global: { ...state.global, secretOfTomorrow: PRIVATE.later },
    },
  };
}

const at = (day: string) => `${day}T00:00:00.000Z`;
export const invoices = () => [
  invoice("a-1", {
    status: "ISSUED",
    dateIssued: at("2026-11-20"),
    dateDue: at("2026-12-20"),
    lineItems: [line("one", "EUR", 10, 100)],
  }),
  invoice("a-2", {
    status: "ACCEPTED",
    dateIssued: at("2026-12-01"),
    dateDue: at("2026-12-31"),
    payer: party("Quill Shop"),
    lineItems: [line("one", "EUR", 1, 0.1, 0), line("two", "EUR", 1, 0.2, 0)],
  }),
  invoice("a-3", {
    status: "PAYMENTSENT",
    dateIssued: at("2026-11-02"),
    dateDue: at("2026-12-02"),
    lineItems: [line("one", "USDS", 2, 250, 0)],
    payments: [
      {
        id: "p",
        processorRef: PRIVATE.txn,
        paymentDate: at("2026-12-24"),
        txnRef: PRIVATE.txn,
        confirmed: false,
        issue: `see ${PRIVATE.txn}`,
        amount: 0,
      },
    ],
  }),
  invoice("a-4", {
    status: "DRAFT",
    dateDue: at("2026-12-01"),
    lineItems: [line("one", "EUR", 1, 999)],
  }),
  invoice("a-5", {
    status: "PAYMENTRECEIVED",
    dateIssued: at("2026-10-05"),
    dateDue: at("2026-11-05"),
    lineItems: [line("one", "USDS", 1, 40, 0)],
  }),
  invoice("a-6", {
    status: "ISSUED",
    dateIssued: at("2026-12-03"),
    lineItems: [line("one", "EUR", 1, 7), line("two", "USDS", 1, 7)],
  }),
  invoice("a-7", {
    status: "PAYMENTCLOSED",
    closureReason: "CANCELLED",
    dateIssued: at("2026-12-04"),
    lineItems: [line("one", "EUR", 1, 5000)],
  }),
  invoice("a-8", {
    status: "REJECTED",
    dateIssued: at("2026-12-05"),
    dateDue: at("2026-12-06"),
    rejections: [
      {
        id: "r",
        reason: `Hours of November are missing, ask ${PRIVATE.email} or ${PRIVATE.tel}`,
        final: false,
      },
    ],
    lineItems: [
      {
        ...line("one", "EUR", 3, 10),
        description: `Design on 2026-11-03, to ${PRIVATE.iban}, ${PRIVATE.street}, ${PRIVATE.tax}, at ${PRIVATE.bank}`,
      },
    ],
  }),
];
export type StoredInvoice = ReturnType<typeof invoice>;

const operation = (
  index: number,
  action: { type: string; input: unknown },
  address: string | null = MIRA,
  more: object = {},
) => ({
  index,
  skip: 0,
  timestampUtcMs: `2026-12-${10 + index}T08:00:00.000Z`,
  action: {
    ...action,
    id: `action-${index}`,
    context: address && { signer: { user: { address } } },
  },
  ...more,
});
export const operations = [
  operation(-1, actions.editPayer({ name: "Came too late" })),
  operation(0, actions.editIssuerBank({ accountNum: PRIVATE.iban }), MIRA, {
    skip: 1,
  }),
  operation(1, actions.issue({ invoiceNo: "A-8", dateIssued: "2026-12-05" })),
  operation(2, actions.cancel({}), MIRA, { error: "Invalid transition" }),
  operation(3, actions.editStatus({ status: "DRAFT" })),
  operation(4, { type: "RETRACT", input: { target: "action-3" } }),
  operation(
    5,
    actions.reject({
      id: "r",
      reason: `Pay to ${PRIVATE.iban}`,
      final: false,
    }),
    STRANGER,
  ),
];

/** A Switchboard with these invoices; `gone` lies in it, but no longer in the drive. */
export function contextOver(
  stored: StoredInvoice[],
  gone = "",
): AssistantContext {
  return {
    driveId: "drive-1",
    types: null,
    now: NOW,
    names: () => Promise.resolve(new Map([[MIRA, "Mira"]])),
    ask: (_, query, variables = {}) => {
      if (query.includes("query Invoices")) {
        const from = Number(variables.cursor ?? 0);
        // Two pages, so that the second one is asked for.
        const size = Math.ceil(stored.length / 2);
        const items = structuredClone(stored.slice(from, from + size));
        const hasNextPage = from + size < stored.length;
        return Promise.resolve({
          findDocuments: { items, hasNextPage, cursor: String(from + size) },
        });
      }
      if (query.includes("query Drive")) {
        const nodes = stored
          .filter(({ id }) => id !== gone)
          .map(({ id, documentType }) => ({ id, documentType }));
        return Promise.resolve({
          document: { document: { state: { global: { nodes } } } },
        });
      }
      const { state } = stored.find(({ id }) => id === variables.id)!;
      return Promise.resolve({
        document: { document: { state, operations: { items: operations } } },
      });
    },
  };
}
