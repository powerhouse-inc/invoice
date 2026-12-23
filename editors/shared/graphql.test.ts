import { afterEach, describe, expect, it, vi } from "vitest";
import { uploadPdfChunked } from "../invoice-editor/uploadPdfChunked.js";
import {
  findSubgraphUrl,
  getSwitchboardOrigin,
  subgraphHeaders,
  toSwitchboardHostname,
} from "./graphql.js";

type Entry = { name: string; base: string };

function pageAt(
  address: string,
  reached?: Entry[],
  holder?: Entry,
  defaultDrivesUrl?: string,
) {
  vi.stubGlobal("window", {
    document: { baseURI: address },
    ph: reached && {
      defaultDrivesUrl,
      switchboards: {
        list: () => reached,
        locate: () => Promise.resolve(holder),
      },
    },
  });
}

const main = { name: "main", base: "https://api.northwind.example" };
const other = { name: "other", base: "https://other.northwind.example/sb" };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("toSwitchboardHostname", () => {
  it.each([
    ["my-app-connect.vetra.io", "my-app-switchboard.vetra.io"],
    ["connect.my-app.vetra.io", "switchboard.my-app.vetra.io"],
    ["connect-staging.example.com", "switchboard-staging.example.com"],
    ["workos.vetra.io", "switchboard.workos.vetra.io"],
    ["my-app-switchboard.vetra.io", "my-app-switchboard.vetra.io"],
    ["switchboard.my-app.vetra.io", "switchboard.my-app.vetra.io"],
    ["office.northwind.example", "office.northwind.example"],
  ])("pairs %s with %s", (connect, switchboard) => {
    expect(toSwitchboardHostname(connect)).toBe(switchboard);
  });
});

describe("the Switchboard's address", () => {
  it("is the one Connect reaches, whatever the page's address", async () => {
    pageAt("https://office.northwind.example/d/billing", [main]);
    expect(getSwitchboardOrigin()).toBe(main.base);
    expect(await findSubgraphUrl("invoice-addon")).toBe(
      "https://api.northwind.example/graphql/invoice-addon",
    );
  });

  it("is the one that holds the document when Connect reaches several", async () => {
    pageAt("https://workos.vetra.io/", [main, other], other);
    expect(await findSubgraphUrl("invoice-addon", "invoice-1")).toBe(
      "https://other.northwind.example/sb/graphql/invoice-addon",
    );
  });

  it("is the default drive's when Connect has synced nothing yet", async () => {
    const drive = "https://api.northwind.example/sb/d/billing";
    pageAt("https://office.northwind.example/", [], undefined, drive);
    expect(getSwitchboardOrigin()).toBe("https://api.northwind.example/sb");
    expect(await findSubgraphUrl("invoice-addon")).toBe(
      "https://api.northwind.example/sb/graphql/invoice-addon",
    );
  });

  it("comes from the page's address when Connect can't say", async () => {
    pageAt("https://workos.vetra.io/d/billing");
    expect(await findSubgraphUrl("invoice-addon")).toBe(
      "https://switchboard.workos.vetra.io/graphql/invoice-addon",
    );
    pageAt("https://workos.vetra.io/d/billing", [main, other]);
    expect(await findSubgraphUrl("invoice-addon", "only-here")).toBe(
      "https://switchboard.workos.vetra.io/graphql/invoice-addon",
    );
  });

  it("is this computer's in local development", async () => {
    pageAt("http://localhost:3000/", []);
    expect(await findSubgraphUrl("invoice-addon")).toBe(
      "http://localhost:4001/graphql/invoice-addon",
    );
  });
});

describe("the user's sign-in", () => {
  const signIn = (renown: unknown) =>
    vi.stubGlobal("window", { ph: { renown } });
  const user = { address: "0x00000000000000000000000000000000000000A1" };

  it("goes with a call when there is one", async () => {
    signIn({ user, getBearerToken: () => Promise.resolve("signed-in") });
    expect(await subgraphHeaders()).toEqual({
      "Content-Type": "application/json",
      Authorization: "Bearer signed-in",
    });
  });

  it("is left out when nobody is signed in, or it can't be made", async () => {
    const plain = { "Content-Type": "application/json" };
    signIn(undefined);
    expect(await subgraphHeaders()).toEqual(plain);
    signIn({ user, getBearerToken: () => Promise.reject(new Error("no key")) });
    expect(await subgraphHeaders()).toEqual(plain);
  });

  it("goes with every part of a PDF, and a refusal reaches the user", async () => {
    signIn({ user, getBearerToken: () => Promise.resolve("signed-in") });
    const sent: unknown[] = [];
    const refusal = "Forbidden: insufficient permissions to import a PDF";
    vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
      sent.push((init.headers as Record<string, string>).Authorization);
      return Promise.resolve(
        Response.json(
          sent.length < 3
            ? { data: { Invoice_uploadInvoicePdfChunk: { success: true } } }
            : { data: null, errors: [{ message: refusal }] },
        ),
      );
    });
    expect(
      await uploadPdfChunked("abcdef", "https://api.northwind.example", 2),
    ).toEqual({ success: false, error: refusal });
    expect(sent).toEqual(Array(3).fill("Bearer signed-in"));
  });
});
