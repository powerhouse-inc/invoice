import { z } from "zod";

const API_URL = "https://api.request.finance/invoices";

const PaymentDataSchema = z.looseObject({
  buyerInfo: z.looseObject({ email: z.string().optional() }),
  invoiceNumber: z.string().optional(),
});

type InvoicePaymentData = z.infer<typeof PaymentDataSchema>;

const ResponseSchema = z.looseObject({
  errors: z.array(z.string()).optional(),
  invoiceLinks: z.looseObject({ pay: z.string() }).optional(),
  id: z.string().min(1).optional(),
});

export type RequestFinanceResponse = z.infer<typeof ResponseSchema>;

async function readResponse(
  response: Response,
): Promise<RequestFinanceResponse> {
  if (!response.ok) {
    throw new Error(`Request Finance returned HTTP ${response.status}`);
  }
  const body: unknown = await response.json();
  const parsed = ResponseSchema.parse(body);
  if (parsed.errors?.length) {
    throw new Error("Request Finance reported errors", {
      cause: parsed.errors,
    });
  }
  return parsed;
}

export const requestDirectPayment = async (
  invoiceData: InvoicePaymentData | Record<string, unknown>,
): Promise<RequestFinanceResponse> => {
  const apiKey = process.env.REQUEST_FINANCE_API_KEY;
  const email = process.env.REQUEST_FINANCE_EMAIL;
  if (!apiKey?.trim() || !email?.trim()) {
    console.error(
      "Request Finance requires REQUEST_FINANCE_API_KEY and REQUEST_FINANCE_EMAIL",
    );
    return { errors: ["Payment service is not configured"] };
  }

  const parsed = PaymentDataSchema.safeParse(invoiceData);
  if (!parsed.success) {
    console.warn(
      "Invalid Request Finance payment data:",
      z.prettifyError(parsed.error),
    );
    return {
      errors: [
        "Invalid paymentData: expected buyerInfo and optional string invoiceNumber and buyerInfo.email",
      ],
    };
  }

  const data = {
    ...parsed.data,
    buyerInfo: { ...parsed.data.buyerInfo, email },
  };
  const headers = {
    Authorization: apiKey,
    "Content-Type": "application/json",
    "X-Network": "mainnet",
  };

  let invoiceId: string | undefined;
  try {
    console.log("Getting a request to create an invoice", data.invoiceNumber);
    const created = await readResponse(
      await fetch(API_URL, {
        method: "POST",
        headers,
        body: JSON.stringify(data),
      }),
    );
    if (!created.id) {
      throw new Error(
        "Request Finance response omitted the created invoice ID",
      );
    }
    invoiceId = created.id;
    console.log("Server: Invoice created successfully:", invoiceId);

    return await readResponse(
      await fetch(`${API_URL}/${encodeURIComponent(invoiceId)}`, {
        method: "POST",
        headers,
        body: JSON.stringify({}),
      }),
    );
  } catch (error) {
    if (invoiceId) {
      console.error(
        "Error making Request Finance invoice on-chain:",
        invoiceId,
        error,
      );
      return {
        id: invoiceId,
        errors: ["Invoice was created but could not be made on-chain"],
      };
    }
    console.error("Error creating Request Finance invoice:", error);
    return { errors: ["Could not create Request Finance invoice"] };
  }
};
