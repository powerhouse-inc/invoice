/** The invoices of a drive, read for a bot through the asking app's `ask`. */
import { readable, type ReadableInvoice } from "./readable.js";

export interface AssistantContext {
  driveId: string;
  /** The types of documents the bot was let into; null for all. */
  types: readonly string[] | null;
  now: number;
  /** A query to a subgraph by name, or to the Switchboard's own documents (null). Rejects on any error. */
  ask(
    subgraph: string | null,
    query: string,
    variables?: Record<string, unknown>,
  ): Promise<Record<string, unknown>>;
  /** What the asking app calls these people, by lowercase address. */
  names(addresses: readonly string[]): Promise<ReadonlyMap<string, string>>;
}

export const INVOICE = "powerhouse/invoice";

/** An invoice as an AI may read it. */
export interface InvoiceRecord {
  id: string;
  title: string;
  revision: number;
  state: ReadableInvoice;
}

interface Item {
  id: string;
  name: string | null;
  revisionsList: { scope: string; revision: number }[];
  state: { global?: unknown };
}

const INVOICES = `query Invoices($driveId: String!, $type: String!, $cursor: String) {
  findDocuments(search: { parentId: $driveId, type: $type }, paging: { limit: 200, cursor: $cursor }) {
    items { id name revisionsList { scope revision } state }
    hasNextPage
    cursor
  }
}`;

/** The invoices the drive still holds; the Switchboard also finds ones that were removed from it. */
async function idsIn(ctx: AssistantContext): Promise<Set<string>> {
  const { document } = await ctx.ask(
    null,
    `query Drive($id: String!) { document(idOrSlug: $id) { document { state } } }`,
    { id: ctx.driveId },
  );
  type Node = { id: string; documentType?: string };
  const { state } = (
    document as { document: { state: { global: { nodes: Node[] } } } }
  ).document;
  return new Set(
    state.global.nodes.flatMap(({ id, documentType }) =>
      documentType === INVOICE ? [id] : [],
    ),
  );
}

export async function invoicesIn(
  ctx: AssistantContext,
): Promise<InvoiceRecord[]> {
  if (ctx.types && !ctx.types.includes(INVOICE)) return [];
  const there = await idsIn(ctx);
  const items: Item[] = [];
  let cursor: string | null = null;
  do {
    const { findDocuments } = await ctx.ask(null, INVOICES, {
      driveId: ctx.driveId,
      type: INVOICE,
      cursor,
    });
    const page = findDocuments as {
      items: Item[];
      hasNextPage: boolean;
      cursor: string | null;
    };
    items.push(...page.items);
    cursor = page.hasNextPage ? page.cursor : null;
  } while (cursor);
  return items.flatMap(({ id, name, revisionsList, state }) => {
    const clean = there.has(id) ? readable(name ?? "", state.global) : null;
    const { revision = 0 } =
      revisionsList.find(({ scope }) => scope === "global") ?? {};
    return clean
      ? [{ id, title: clean.name || "Invoice", revision, state: clean.state }]
      : [];
  });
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
