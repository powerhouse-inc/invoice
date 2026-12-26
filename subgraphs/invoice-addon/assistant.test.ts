/** What Invoice offers an AI of another app: what is open, sums, one invoice, its history, and what it keeps back. */
import { describe, expect, it } from "vitest";
import {
  contextOver,
  invoice,
  invoices,
  line,
  PRIVATE,
  STRANGER,
} from "./assistant.fixture.js";
import { assistant, offerAssistant } from "./assistant.js";
import type { AssistantContext } from "./invoice-records.js";
import { safeText } from "./readable.js";

type Said = {
  found: number;
  sums: { currency: string; invoices: number; withTax: string }[];
  invoices: { number: string; daysOverdue?: number; status: string }[];
  groups: Record<string, unknown>[];
  notInTheSums?: { ids: string[] };
  [field: string]: unknown;
};

async function run(
  name: string,
  args: Record<string, unknown> = {},
  ctx: AssistantContext = contextOver(invoices()),
) {
  const tool = assistant.tools.find((one) => one.name === name);
  if (!tool) throw new Error(`no tool ${name}`);
  const { text, documents } = await tool.run(args, ctx);
  return { text, documents, said: () => JSON.parse(text) as Said };
}
const numbers = (said: Said) => said.invoices.map(({ number }) => number);

describe("what Invoice offers", () => {
  it("is left in the shared registry, once", () => {
    const key = Symbol.for("powerhouse.assistants");
    const shared = globalThis as Record<symbol, unknown>;
    offerAssistant();
    offerAssistant();
    const offers = shared[key] as Map<string, unknown>;
    expect([...offers.keys()]).toEqual(["@powerhousedao/invoice"]);
    shared[key] = undefined;
  });
});

describe("what is open", () => {
  it("lists what waits, the longest first, and says since when", async () => {
    const { said, documents } = await run("list_invoices");
    expect(numbers(said())).toEqual(["A-3", "A-1", "A-2", "A-6"]);
    expect(said().invoices.map((one) => one.daysOverdue)).toEqual([
      undefined, // its payment is on the way
      6,
      undefined,
      undefined,
    ]);
    expect(documents.map(({ id }) => id)).toContain("invoice-a-1");
  });

  it("takes only what is past its date and still to be paid as overdue", async () => {
    const { said } = await run("list_invoices", { which: "overdue" });
    expect(numbers(said())).toEqual(["A-1"]);
  });

  it("finds by payer, currency and day", async () => {
    const all = { which: "all" };
    const by = async (args: object) =>
      numbers((await run("list_invoices", { ...all, ...args })).said());
    expect(await by({ payer: "quill" })).toEqual(["A-2"]);
    expect(await by({ currency: "usds" })).toEqual(["A-3", "A-5"]);
    expect(await by({ from: "2026-12-04", to: "2026-12-04" })).toEqual(["A-7"]);
    const { text } = await run("list_invoices", { from: "November" });
    expect(text).toContain("as days");
  });

  it("knows nothing where invoices aren't open, or were taken out of the drive", async () => {
    const ctx = contextOver(invoices(), "invoice-a-1");
    expect((await run("list_invoices", {}, ctx)).text).not.toContain("A-1");
    const closed = { ...ctx, types: ["other/thing"] };
    expect((await run("list_invoices", {}, closed)).said().found).toBe(0);
  });
});

describe("sums", () => {
  it("never adds two currencies, not even those of one invoice", async () => {
    const { said, documents } = await run("sum_invoices", { by: "month" });
    // 1,190 and 0.30 in euros; 500 and 40 in USDS; the mixed one nowhere.
    expect(said().all).toEqual([
      expect.objectContaining({ currency: "EUR", withTax: "1,190.30 EUR" }),
      expect.objectContaining({ currency: "USDS", withTax: "540.00 USDS" }),
    ]);
    expect(said().notInTheSums?.ids).toEqual(["invoice-a-6"]);
    expect(documents).toEqual([{ id: "invoice-a-6", title: "Invoice a-6" }]);
    expect(said().groups.map(({ month }) => month)).toEqual([
      "2026-10",
      "2026-11",
      "2026-12",
    ]);
  });

  it("says tax by itself, and keeps drafts, rejected and cancelled ones apart", async () => {
    const { said } = await run("sum_invoices", { by: "status" });
    expect(said().all).toBeUndefined();
    const of = (status: string) =>
      said().groups.find((group) => group.status === status)?.sums;
    expect(of("issued, waits for approval")).toEqual([
      {
        currency: "EUR",
        invoices: 1,
        withTax: "1,190.00 EUR",
        withoutTax: "1,000.00 EUR",
        tax: "190.00 EUR",
      },
    ]);
    expect(of("closed (cancelled)")).toBeDefined();
    const payers = await run("sum_invoices", { by: "payer" });
    expect(payers.text).not.toMatch(/5,950|1,188.81|35.70/);
  });
});

describe("one invoice", () => {
  it("is found by number, name or id, and told in full", async () => {
    for (const name of ["a-1", "Invoice a-1", "invoice-a-1"]) {
      const { said } = await run("read_invoice", { invoice: name });
      expect(said()).toMatchObject({
        total: "1,190.00 EUR",
        due: "2026-12-20",
        lines: [{ line: 1, quantity: 10, unitPriceWithoutTax: "100.00 EUR" }],
      });
    }
    const { text } = await run("read_invoice", { invoice: "z-9" });
    expect(text).toContain("There is no invoice");
  });

  it("is asked for when two have the same number", async () => {
    const twice = [
      invoice("one", { invoiceNo: "7", lineItems: [] }),
      invoice("two", { invoiceNo: "7", lineItems: [] }),
    ];
    const read = await run(
      "read_invoice",
      { invoice: "7" },
      contextOver(twice),
    );
    expect(read.said().several).toBeDefined();
    expect(read.documents).toHaveLength(2);
  });

  it("tells what happened, who did it, and since when it is so", async () => {
    const { text, said } = await run("invoice_history", { invoice: "A-8" });
    expect(said()).toMatchObject({
      status: "rejected",
      inThisStatusSince: "2026-12-15T08:00:00.000Z",
      changes: [
        {
          status: "rejected",
          why: "Pay to [kept out]",
          by: "somebody not in this chat",
        },
        { what: "a change taken back" },
        { status: "issued, waits for approval", by: "Mira" },
        { what: "issuer's bank details changed" },
      ],
    });
    expect(said().changes).toHaveLength(4);
    expect(text).not.toContain(STRANGER);
  });
});

describe("what stays out of every AI", () => {
  const secrets = [
    ...Object.values(PRIVATE),
    "021000021",
    "10999",
    "Berlin",
    "0532",
    "2345678",
  ];

  it("is in no answer of any tool", async () => {
    const texts = [
      await run("list_invoices", { which: "all" }),
      await run("sum_invoices", { by: "issuer", which: "all" }),
    ];
    for (const { id } of invoices()) {
      texts.push(await run("read_invoice", { invoice: id }));
      texts.push(await run("invoice_history", { invoice: id }));
    }
    const all = JSON.stringify(texts);
    expect(all).toContain("Hours of November are missing");
    expect(all).toContain("Design on 2026-11-03");
    for (const secret of secrets) expect(all).not.toContain(secret);
  });

  it("is in no record that Power Chat reads by itself", async () => {
    const records = invoices().map(({ id, name, documentType, state }) => ({
      id,
      type: documentType,
      name: `${name} for ${PRIVATE.email}`,
      state: state.global,
    }));
    const other = { id: "x", type: "other/thing", name: "X", state: { a: 1 } };
    const cleaned = await assistant.clean([
      ...records,
      { ...records[0], id: "odd", state: { status: "NEW_ONE" } },
      other,
    ]);
    expect(cleaned).toHaveLength(records.length + 1);
    expect(cleaned.at(-1)).toEqual({ id: "x", name: "X", state: { a: 1 } });
    const all = JSON.stringify(cleaned);
    for (const secret of secrets) expect(all).not.toContain(secret);
    expect(all).toContain("Larkbook GmbH");
  });

  it.each([
    "IBAN GB29NWBK60161331926819",
    "to gb29nwbk60161331926819",
    "GB29 NWBK 6016 1331 9268 19",
    "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq",
    "send to larkbook.eth",
    "acct. no: 443-21",
    "sort code 12-34-56",
    "VAT no. ATU1234",
    "BIC: COBADEFF",
    "(030) 123 45 67",
    "0171/2345678",
    "HRB 1234567",
  ])("finds what looks private in a text: %s", (text) => {
    expect(safeText(text)).toContain("[kept out]");
  });

  it.each([
    "Design, 3 days at 450.50",
    "Work from 2026-11-01 to 2026-11-30",
    "Work from 1.11.2026 - 30.11.2026",
    "Budget 2026/2027, 1.234.567,00 EUR, VAT 19%",
    "3001 - Meals, account settings, phone calls for 3 hours",
  ])("leaves other texts as they are: %s", (text) => {
    expect(safeText(text)).toBe(text);
  });

  it("keeps a long invoice number, and one that an invoice's bank repeats", async () => {
    const long = invoice("20261226001", {
      lineItems: [line("x", "EUR", 1, 1)],
    });
    const read = await run(
      "read_invoice",
      { invoice: "20261226001" },
      contextOver([long]),
    );
    expect(read.documents[0].title).toBe("Invoice 20261226001");
    expect(read.said().number).toBe("20261226001");
  });
});
