import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Invoice_createRequestFinancePayment } from "../../../subgraphs/invoice-addon/customResolvers.js";

const paymentData = {
  invoiceNumber: "123",
  buyerInfo: { email: "original@example.com", businessName: "Buyer" },
};

describe("Invoice_createRequestFinancePayment", () => {
  const request = vi.fn<typeof fetch>();

  beforeEach(() => {
    request.mockReset();
    vi.stubGlobal("fetch", request);
    vi.stubEnv("REQUEST_FINANCE_API_KEY", "test-token");
    vi.stubEnv("REQUEST_FINANCE_EMAIL", "configured@example.com");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each(["REQUEST_FINANCE_EMAIL", "REQUEST_FINANCE_API_KEY"])(
    "fails before fetching without %s",
    async (key) => {
      vi.stubEnv(key, undefined);
      await expect(
        Invoice_createRequestFinancePayment(undefined, { paymentData }),
      ).resolves.toEqual({
        success: false,
        data: null,
        error: "Payment service is not configured",
      });
      expect(request).not.toHaveBeenCalled();
    },
  );

  it.each([
    { buyerInfo: { email: 123 } },
    { buyerInfo: {}, invoiceNumber: 123 },
    {},
  ])("rejects malformed paymentData %# before fetching", async (data) => {
    const result = await Invoice_createRequestFinancePayment(undefined, {
      paymentData: data,
    });
    expect(result).toMatchObject({ success: false, data: null });
    expect(result.error).toContain("Invalid paymentData");
    expect(request).not.toHaveBeenCalled();
  });

  it("fails on a non-2xx creation even when the response has an ID", async () => {
    request.mockResolvedValueOnce(
      Response.json({ id: "ignored" }, { status: 422 }),
    );
    await expect(
      Invoice_createRequestFinancePayment(undefined, { paymentData }),
    ).resolves.toEqual({
      success: false,
      data: null,
      error: "Could not create Request Finance invoice",
    });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("returns the created ID on a non-2xx conversion", async () => {
    request
      .mockResolvedValueOnce(Response.json({ id: "created-invoice" }))
      .mockResolvedValueOnce(
        Response.json({ status: "unavailable" }, { status: 503 }),
      );
    await expect(
      Invoice_createRequestFinancePayment(undefined, { paymentData }),
    ).resolves.toEqual({
      success: false,
      data: { invoiceId: "created-invoice" },
      error: "Invoice was created but could not be made on-chain",
    });
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("preserves the successful response and leaves the input unchanged", async () => {
    const response = { invoiceLinks: { pay: "https://pay.example.com" } };
    request
      .mockResolvedValueOnce(Response.json({ id: "created-invoice" }))
      .mockResolvedValueOnce(Response.json(response));
    await expect(
      Invoice_createRequestFinancePayment(undefined, { paymentData }),
    ).resolves.toEqual({
      success: true,
      data: {
        message: "Direct payment request received successfully",
        response,
      },
      error: null,
    });
    const [url, options] = request.mock.calls[0];
    expect(url).toBe("https://api.request.finance/invoices");
    expect(options).toMatchObject({
      method: "POST",
      headers: {
        Authorization: "test-token",
        "Content-Type": "application/json",
        "X-Network": "mainnet",
      },
    });
    const body = options?.body;
    if (typeof body !== "string") throw new Error("Missing JSON request body");
    expect(JSON.parse(body)).toEqual({
      ...paymentData,
      buyerInfo: { ...paymentData.buyerInfo, email: "configured@example.com" },
    });
    expect(paymentData.buyerInfo.email).toBe("original@example.com");
  });
});
