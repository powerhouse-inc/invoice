/** What a bot may change in invoices: planned without writing, refused in plain words, done once, and read back. */
import {
  actions,
  createInvoiceDocument,
  Invoice,
} from "document-models/invoice";
import { isDerivedDocumentId } from "document-model";
import { describe, expect, it } from "vitest";
import {
  contextOver,
  invoice,
  invoices,
  line,
  party,
  PRIVATE,
  type StoredInvoice,
} from "./assistant.fixture.js";
import { type ChangeContext, changes, type Todo } from "./assistant-changes.js";

type Sent = { id: string; type: string; input: Record<string, unknown> };
type Name = (typeof changes)[number]["name"];

const DRAFT = {
  issuer: "Mira Holt",
  payer: "Quill Shop",
  currency: "eur",
  number: "MH-9",
  due: "2027-01-31",
  lines: [
    { description: "Design", quantity: 3, price: 450, taxPercent: 19 },
    { description: "Travel", quantity: 1, price: 0.1, taxPercent: 0 },
  ],
};

/** A Switchboard that runs the model; `spoil` changes what it stores. */
function switchboard(
  stored: StoredInvoice[] = invoices(),
  { status = "READ_READY", spoil = false } = {},
) {
  const sent: Sent[] = [];
  let made = 0;
  const reading = contextOver(stored);
  const ctx: ChangeContext = {
    ...reading,
    changeId: "change-1",
    ask: async (subgraph, query, variables = {}) => {
      if (query.includes("query Since")) {
        const items = sent.map(({ id }) => ({ error: null, action: { id } }));
        return { documentOperations: { items } };
      }
      if (query.includes("query Invoice(")) {
        const document = stored.find(({ id }) => id === variables.id);
        return { document: { document: structuredClone(document) } };
      }
      return reading.ask(subgraph, query, variables);
    },
    change: (_, mutation, variables = {}) => {
      if (mutation.includes("createDocument")) {
        const { header, state } = variables.document as ReturnType<
          typeof createInvoiceDocument
        >;
        made += 1;
        stored.push({
          ...invoice("new", { lineItems: [] }),
          id: header.id,
          name: header.name,
          revisionsList: [],
          state: state as unknown as StoredInvoice["state"],
        });
        return Promise.resolve({ createDocument: { id: header.id } });
      }
      const [job] = variables.jobs as {
        documentIdOrSlug: string;
        actions: Sent[];
      }[];
      const record = stored.find(({ id }) => id === job.documentIdOrSlug)!;
      if (status !== "FAILED") {
        let document = createInvoiceDocument({ global: record.state.global });
        for (const action of job.actions) {
          sent.push(action);
          document = Invoice.reducer(document, {
            ...actions.cancel({}),
            ...(action as object),
          });
        }
        const global = spoil
          ? record.state.global
          : { ...record.state.global, ...document.state.global };
        record.state = { ...record.state, global };
        record.revisionsList = [
          { scope: "global", revision: 5 + job.actions.length },
        ];
      }
      const errorName = status === "FAILED" ? "AuthorizationDeniedError" : null;
      const jobs = [{ job: { status, error: errorName, errorName } }];
      return Promise.resolve({ executeBatch: { jobs } });
    },
  };
  const change = (name: Name) => changes.find((one) => one.name === name)!;
  const plan = (name: Name, args: object) =>
    change(name).plan({ ...args }, ctx);
  return {
    sent,
    stored,
    made: () => made,
    plan,
    /** As Power Chat does it: what `run` gets has been JSON. */
    run: (name: Name, todo: Todo) =>
      change(name).run(JSON.parse(JSON.stringify(todo)), ctx),
    state: (id: string) => stored.find((one) => one.id === id)!.state.global,
  };
}

const after = (
  { lines }: { lines: { label: string; after: string }[] },
  label: string,
) => lines.find((one) => one.label === label)?.after;

/** One in a currency that is paid to a wallet, so that all that issuing needs is there. */
const ready = () =>
  invoice("b-1", {
    status: "DRAFT",
    lineItems: [line("one", "USDS", 2, 250, 0)],
  });

describe("a draft from what somebody says", () => {
  it("is shown whole before, made once, and read back", async () => {
    const board = switchboard();
    const count = board.stored.length;
    const plan = await board.plan("draft_invoice", DRAFT);
    expect(plan.touches).toEqual(["drive-1"]);
    expect(after(plan, "Line 1")).toBe(
      "Design: 3 × 450.00 EUR + 19% tax = 1,606.50 EUR",
    );
    expect(after(plan, "Total")).toBe("1,606.60 EUR");
    expect(board.stored).toHaveLength(count);

    const { documents, text } = await board.run("draft_invoice", plan.todo);
    expect(text).toContain("1,606.60 EUR");
    const { id } = documents[0];
    // A Switchboard takes no other id than the one that its header gives.
    expect(isDerivedDocumentId(id)).toBe(true);
    expect(board.state(id)).toMatchObject({
      status: "DRAFT",
      invoiceNo: "MH-9",
      currency: "EUR",
      dateDue: "2027-01-31T00:00:00.000Z",
      issuer: { name: "Mira Holt", paymentRouting: null },
      totalPriceTaxIncl: 1606.6,
    });

    expect((await board.run("draft_invoice", plan.todo)).documents).toEqual(
      documents,
    );
    expect(board.made()).toBe(1);
    expect(board.state(id).lineItems).toHaveLength(2);
  });

  it.each([
    [{ payer: "" }, "who pays"],
    [{ currency: "DOGE" }, "Say the currency"],
    [{ lines: [] }, "1 to 15 lines"],
    [{ lines: [{ description: "X", quantity: 1, price: 5 }] }, "tax rate"],
    [
      { lines: [{ description: "X", quantity: 0, price: 5, taxPercent: 0 }] },
      "quantity",
    ],
    [{ due: "2026-06-31" }, "isn't a day"],
    [{ number: "A-1" }, "already has an invoice A-1"],
  ])("is refused in plain words: %o", async (args, why) => {
    const board = switchboard();
    await expect(
      board.plan("draft_invoice", { ...DRAFT, ...args }),
    ).rejects.toThrow(why);
  });

  it.each([
    { notes: `Pay to ${PRIVATE.iban}` },
    { payer: `Quill, ${PRIVATE.email}` },
    { number: PRIVATE.wallet },
    {
      lines: [
        {
          description: `Call ${PRIVATE.tel}`,
          quantity: 1,
          price: 1,
          taxPercent: 0,
        },
      ],
    },
  ])("never gets an account or the like, in no field: %o", async (args) => {
    const board = switchboard();
    await expect(
      board.plan("draft_invoice", { ...DRAFT, ...args }),
    ).rejects.toThrow("A bot can't write those");
  });
});

describe("a correction", () => {
  it("shows before and after, and keeps private notes out of the plan", async () => {
    const board = switchboard();
    const plan = await board.plan("change_invoice", {
      invoice: "A-8",
      due: "2027-02-01",
      changeLines: [{ line: 1, quantity: 5 }],
      addLines: [
        { description: "Travel", quantity: 1, price: 2, taxPercent: 0 },
      ],
      addToNotes: "Hours of November added",
    });
    expect(plan.basis).toBe("invoice-a-8@5");
    expect(plan.lines.find(({ label }) => label === "Total")).toEqual({
      label: "Total",
      before: "35.70 EUR",
      after: "61.50 EUR",
    });
    const shown = JSON.stringify(plan);
    for (const secret of Object.values(PRIVATE)) {
      expect(shown).not.toContain(secret);
    }
    await board.run("change_invoice", plan.todo);
    const now = board.state("invoice-a-8");
    expect(now.notes).toBe(`${PRIVATE.note}\nHours of November added`);
    expect(now.lineItems.map(({ quantity }) => quantity)).toEqual([5, 1]);
    expect(now.lineItems[0].description).toContain(PRIVATE.iban);
    expect(now.issuer.paymentRouting?.bank?.accountNum).toBe(PRIVATE.iban);
  });

  it("works on an invoice of version 1, which asks for all prices", async () => {
    const old = ready();
    old.state.document.version = 1;
    const board = switchboard([old]);
    const plan = await board.plan("change_invoice", {
      invoice: "B-1",
      changeLines: [{ line: 1, price: 300, taxPercent: 10 }],
    });
    expect(plan.todo.steps[0].input).toMatchObject({
      totalPriceTaxExcl: 600,
      totalPriceTaxIncl: 660,
    });
  });

  it.each([
    [{ invoice: "A-1", due: "2027-01-01" }, "Only drafts and rejected"],
    [{ invoice: "A-8" }, "Say what should change"],
    [{ invoice: "A-8", changeLines: [{ line: 4, price: 1 }] }, "no line 4"],
    [{ invoice: "A-8", number: "a-1" }, "already has an invoice"],
    [{ invoice: "nothing" }, "no such invoice"],
  ])("is refused in plain words: %o", async (args, why) => {
    const board = switchboard();
    await expect(board.plan("change_invoice", args)).rejects.toThrow(why);
    expect(board.sent).toEqual([]);
  });
});

describe("sending an invoice on its way", () => {
  it("always waits for a person, and leaves approving and paying to the app", () => {
    const careful = changes
      .filter((one) => one.careful)
      .map(({ name }) => name);
    expect(careful).toEqual([
      "issue_invoice",
      "reject_invoice",
      "cancel_draft",
    ]);
    expect(changes.map(({ name }) => name).join()).not.toMatch(
      /approve|accept|pay|delete/,
    );
  });

  it("is told of in words that fit the settings", () => {
    for (const { label, about, name } of changes) {
      expect(name).toMatch(/^[a-z_]{1,48}$/);
      expect(label.length).toBeLessThanOrEqual(60);
      expect(about.length).toBeLessThanOrEqual(200);
    }
  });

  it("issues, rejects and issues again", async () => {
    const board = switchboard([ready()]);
    const issue = await board.plan("issue_invoice", { invoice: "B-1" });
    expect(after(issue, "Issued")).toBe("2026-12-26");
    expect(JSON.stringify(issue)).not.toContain(PRIVATE.wallet);
    await board.run("issue_invoice", issue.todo);
    expect(board.state("invoice-b-1").status).toBe("ISSUED");
    const reject = await board.plan("reject_invoice", {
      invoice: "B-1",
      reason: "Hours are missing",
    });
    await board.run("reject_invoice", reject.todo);
    expect(board.state("invoice-b-1")).toMatchObject({
      status: "REJECTED",
      rejections: [{ reason: "Hours are missing", final: false }],
    });
    await board.run(
      "issue_invoice",
      (await board.plan("issue_invoice", { invoice: "B-1" })).todo,
    );
    expect(board.state("invoice-b-1").status).toBe("ISSUED");
  });

  it("cancels a draft, and nothing else", async () => {
    const board = switchboard([ready(), ...invoices()]);
    const { todo } = await board.plan("cancel_draft", { invoice: "B-1" });
    await board.run("cancel_draft", todo);
    expect(board.state("invoice-b-1").status).toBe("CANCELLED");
    await expect(
      board.plan("cancel_draft", { invoice: "A-1" }),
    ).rejects.toThrow("Only a draft");
    await expect(
      board.plan("reject_invoice", { invoice: "A-2", reason: "No" }),
    ).rejects.toThrow("Only an issued one");
  });

  it("refuses what the editor or the model would refuse", async () => {
    const noWallet = invoice("b-2", {
      issuer: { ...party("Mira Holt"), paymentRouting: null },
      lineItems: [line("one", "USDS", 1, 1)],
    });
    const final = invoice("b-3", {
      status: "REJECTED",
      rejections: [{ id: "r", reason: "No", final: true }],
      lineItems: [line("one", "USDS", 1, 1)],
    });
    const board = switchboard([noWallet, final, ...invoices()]);
    const plan = (name: string) =>
      board.plan("issue_invoice", { invoice: name });
    await expect(plan("B-2")).rejects.toThrow(
      "It can't be issued yet. People have to add this in the app: Wallet",
    );
    await expect(plan("B-3")).rejects.toThrow("rejected for good");
    await expect(plan("A-1")).rejects.toThrow("can't be issued");
  });
});

describe("running", () => {
  const planned = async (board: ReturnType<typeof switchboard>) =>
    (await board.plan("cancel_draft", { invoice: "B-1" })).todo;

  it("does nothing when the invoice was changed in the meantime", async () => {
    const board = switchboard([ready()]);
    const todo = await planned(board);
    board.stored[0].revisionsList = [{ scope: "global", revision: 6 }];
    await expect(board.run("cancel_draft", todo)).rejects.toThrow("meantime");
    expect(board.sent).toEqual([]);
  });

  it("asks the model once more, right before", async () => {
    const board = switchboard([ready()]);
    const todo = await planned(board);
    board.state("invoice-b-1").status = "ISSUED";
    await expect(board.run("cancel_draft", todo)).rejects.toThrow(
      "The invoice can't take that: Invalid transition",
    );
    expect(board.sent).toEqual([]);
  });

  it("knows a change that it made before", async () => {
    const board = switchboard([ready()]);
    const todo = await planned(board);
    await board.run("cancel_draft", todo);
    expect((await board.run("cancel_draft", todo)).text).toContain("cancelled");
    expect(board.sent).toHaveLength(1);
  });

  it("never says that it is done when it isn't", async () => {
    const spoilt = switchboard([ready()], { spoil: true });
    await expect(
      spoilt.run("cancel_draft", await planned(spoilt)),
    ).rejects.toThrow("doesn't say what it should");
    const denied = switchboard([ready()], { status: "FAILED" });
    await expect(
      denied.run("cancel_draft", await planned(denied)),
    ).rejects.toThrow("may not change");
  });
});
