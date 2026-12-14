import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Invoice_processGnosisPayment } from "../../../subgraphs/invoice-addon/customResolvers.js";

const sdk = vi.hoisted(() => ({
  getNextNonce: vi.fn<() => Promise<string>>(),
  proposeTransaction: vi.fn<() => Promise<void>>(),
  init: vi.fn<() => Promise<object>>(),
  getTransactionHash: vi.fn<() => Promise<string>>(),
}));

vi.mock("@safe-global/api-kit", () => ({
  default: class {
    getNextNonce = sdk.getNextNonce;
    proposeTransaction = sdk.proposeTransaction;
  },
}));

vi.mock("@safe-global/protocol-kit", () => ({
  default: class {
    static init = sdk.init;
  },
}));

const payment = {
  chainName: "Base",
  invoiceNo: "123",
  paymentDetails: {
    payeeWallet: { address: "0x0000000000000000000000000000000000000001" },
    token: {
      evmAddress: "0x0000000000000000000000000000000000000002",
      symbol: "TOKEN",
      decimals: 6,
    },
    amount: "1",
  },
};

describe("Invoice_processGnosisPayment", () => {
  beforeEach(() => {
    vi.stubEnv(
      "DEV_STAGING_SAFE_ADDRESS",
      "0x0000000000000000000000000000000000000003",
    );
    vi.stubEnv("SIGNER_PRIVATE_KEY", `0x${"1".repeat(64)}`);
    vi.stubEnv("SAFE_API_KEY", "mock-safe-key");
    vi.stubEnv("ALCHEMY_API_KEY", "mock-alchemy-key");
    sdk.getNextNonce
      .mockReset()
      .mockResolvedValueOnce("1")
      .mockResolvedValueOnce("2");
    sdk.proposeTransaction.mockReset().mockResolvedValue(undefined);
    sdk.getTransactionHash
      .mockReset()
      .mockResolvedValueOnce("first-hash")
      .mockResolvedValueOnce("second-hash");
    sdk.init.mockReset().mockResolvedValue({
      createTransaction: () => Promise.resolve({ data: {} }),
      getTransactionHash: sdk.getTransactionHash,
      signHash: () => Promise.resolve({ data: "mock-signature" }),
    });
    vi.spyOn(console, "log").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("shares identical in-flight results and serializes distinct payments with the same invoice number", async () => {
    const started = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    sdk.proposeTransaction.mockImplementationOnce(() => {
      started.resolve();
      return release.promise;
    });

    const first = Invoice_processGnosisPayment(undefined, payment);
    await started.promise;
    const duplicate = Invoice_processGnosisPayment(undefined, payment);
    const second = Invoice_processGnosisPayment(undefined, {
      ...payment,
      paymentDetails: { ...payment.paymentDetails, amount: "2" },
    });

    try {
      await vi.waitFor(() => expect(sdk.init).toHaveBeenCalledTimes(2));
      expect(sdk.getNextNonce).toHaveBeenCalledTimes(1);
    } finally {
      release.resolve();
    }

    const [firstResult, duplicateResult, secondResult] = await Promise.all([
      first,
      duplicate,
      second,
    ]);
    expect(duplicateResult).toEqual(firstResult);
    expect(firstResult).toMatchObject({
      success: true,
      data: { txHash: "first-hash" },
    });
    expect(secondResult).toMatchObject({
      success: true,
      data: { txHash: "second-hash" },
    });
    expect(sdk.proposeTransaction).toHaveBeenCalledTimes(2);
  });

  it("releases the queue after failure, redacts the RPC URL, and uses no debug POST", async () => {
    const request = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", request);
    const errorLog = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    sdk.proposeTransaction.mockRejectedValueOnce(
      new Error("failure at https://rpc.example/v2/mock-alchemy-key"),
    );

    await expect(
      Invoice_processGnosisPayment(undefined, payment),
    ).resolves.toEqual({
      success: false,
      data: null,
      error: "Could not propose Gnosis payment",
    });
    expect(errorLog).toHaveBeenCalledWith(
      "Error processing Gnosis payment:",
      "failure at [redacted URL]",
    );
    expect(log).toHaveBeenCalledWith("Trying RPC: base-mainnet.g.alchemy.com");
    expect(log).toHaveBeenCalledWith(
      "Connected via RPC: base-mainnet.g.alchemy.com",
    );
    expect(request).not.toHaveBeenCalled();
    await expect(
      Invoice_processGnosisPayment(undefined, payment),
    ).resolves.toMatchObject({
      success: true,
      data: { txHash: "second-hash" },
    });
  });
});
