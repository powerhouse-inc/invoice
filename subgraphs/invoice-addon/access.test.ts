import type {
  Context,
  IAuthorizationService,
  SchemaBuilder,
} from "@powerhousedao/reactor-api";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InvoiceAddonSubgraph } from "./index.js";

const ADMIN = "0x00000000000000000000000000000000000000A1";
const PAYER = "0x00000000000000000000000000000000000000B2";
const SOMEONE = "0x00000000000000000000000000000000000000C3";

type Policy = "OPEN" | "ADMIN_ONLY" | "DOCUMENT_PERMISSIONS";

/** Who may do what, as Switchboard's three policies decide it. */
function policyService(policy: Policy): IAuthorizationService {
  const isAdmin = (address?: string) =>
    policy === "OPEN" || address?.toLowerCase() === ADMIN.toLowerCase();
  return {
    config: { policy, admins: [ADMIN.toLowerCase()], defaultProtection: true },
    isSupremeAdmin: isAdmin,
    canCreate: (address?: string) =>
      isAdmin(address) || (policy === "DOCUMENT_PERMISSIONS" && !!address),
  } as unknown as IAuthorizationService;
}

type Resolve = (call: {
  args: Record<string, unknown>;
  request: Context;
  subgraph: InvoiceAddonSubgraph;
}) => unknown;

/** The mutations the subgraph really serves, by name. */
function mutations(): Map<string, Resolve> {
  const found = new Map<string, Resolve>();
  InvoiceAddonSubgraph.getSchema({
    root: () => ({}),
    mutation: (name: string, field: { resolve: Resolve }) => {
      found.set(name, field.resolve);
      return {};
    },
  } as unknown as SchemaBuilder<InvoiceAddonSubgraph>);
  return found;
}

/** Calls that pass the check, then stop before any payment or AI service. */
const HARMLESS: Record<string, Record<string, unknown>> = {
  Invoice_processGnosisPayment: {
    chainName: "Base",
    paymentDetails: {},
    invoiceNo: "NW-1",
  },
  Invoice_createRequestFinancePayment: { paymentData: {} },
  Invoice_uploadInvoicePdfChunk: {
    chunk: "",
    chunkIndex: 5,
    totalChunks: 1,
    fileName: "northwind.pdf",
    sessionId: "s",
  },
};
const PAYMENTS = [
  "Invoice_processGnosisPayment",
  "Invoice_createRequestFinancePayment",
];
const IMPORT = "Invoice_uploadInvoicePdfChunk";

async function call(name: string, policy: Policy, address?: string) {
  const subgraph = Object.assign(
    Object.create(InvoiceAddonSubgraph.prototype) as InvoiceAddonSubgraph,
    { authorizationService: policyService(policy) },
  );
  const request = { user: address && { address } } as unknown as Context;
  const resolve = mutations().get(name)!;
  try {
    await Promise.resolve().then(() =>
      resolve({ args: HARMLESS[name], request, subgraph }),
    );
    return "allowed";
  } catch (error) {
    return (error as { extensions?: { code?: string } }).extensions?.code;
  }
}

describe("who may call the invoice add-on", () => {
  const fetched = vi.fn();

  beforeEach(() => {
    vi.stubEnv("INVOICE_PAYERS", "");
    vi.stubEnv("REQUEST_FINANCE_API_KEY", "");
    vi.stubEnv("REQUEST_FINANCE_EMAIL", "");
    vi.stubGlobal("fetch", fetched);
    for (const level of ["log", "warn", "error"] as const) {
      vi.spyOn(console, level).mockImplementation(() => undefined);
    }
  });

  afterEach(() => {
    expect(fetched).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("covers every mutation the subgraph serves", () => {
    expect([...mutations().keys()].sort()).toEqual(
      Object.keys(HARMLESS).sort(),
    );
  });

  it.each(["ADMIN_ONLY", "DOCUMENT_PERMISSIONS"] as const)(
    "asks an anonymous caller to sign in for every call (%s)",
    async (policy) => {
      for (const name of Object.keys(HARMLESS)) {
        expect([name, await call(name, policy)]).toEqual([
          name,
          "UNAUTHENTICATED",
        ]);
      }
    },
  );

  it("doesn't let a signed-in stranger request a payment", async () => {
    for (const name of PAYMENTS) {
      expect(await call(name, "DOCUMENT_PERMISSIONS", SOMEONE)).toBe(
        "FORBIDDEN",
      );
    }
  });

  it("lets admins and the addresses in INVOICE_PAYERS request a payment", async () => {
    vi.stubEnv("INVOICE_PAYERS", ` ${PAYER.toLowerCase()} , , 0x1`);
    for (const name of PAYMENTS) {
      expect(await call(name, "DOCUMENT_PERMISSIONS", ADMIN)).toBe("allowed");
      expect(await call(name, "DOCUMENT_PERMISSIONS", PAYER)).toBe("allowed");
      expect(await call(name, "DOCUMENT_PERMISSIONS", SOMEONE)).toBe(
        "FORBIDDEN",
      );
    }
  });

  it("lets whoever may create documents import a PDF", async () => {
    expect(await call(IMPORT, "DOCUMENT_PERMISSIONS", SOMEONE)).toBe("allowed");
    expect(await call(IMPORT, "ADMIN_ONLY", ADMIN)).toBe("allowed");
    expect(await call(IMPORT, "ADMIN_ONLY", SOMEONE)).toBe("FORBIDDEN");
  });

  it("checks nobody on a Switchboard that runs without sign-in", async () => {
    for (const name of Object.keys(HARMLESS)) {
      expect([name, await call(name, "OPEN")]).toEqual([name, "allowed"]);
    }
  });
});
