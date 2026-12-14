import { type InvoiceAction, actions } from "document-models/invoice";
import { deriveLinePrices } from "./invoiceFormat.js";
import { generateId } from "document-model";

/** Called with the errors of an action the document rejected. */
type OnDispatchErrors = (errors: Error[]) => void;

/**
 * Applies one action. The editor's `dispatch` also takes an `onErrors`
 * callback; a plain `(action) => void` works too.
 */
type UBLDispatch = (action: InvoiceAction, onErrors?: OnDispatchErrors) => void;

interface LoadUBLFileProps {
  file: File;
  dispatch: UBLDispatch;
  /**
   * Optional: passed to `dispatch` with every action, so the caller hears of
   * each action the document rejects (in Connect, an `OperationRejectedError`).
   */
  onErrors?: OnDispatchErrors;
}

interface UBLConverterConfig {
  dispatch: UBLDispatch;
  /** Optional: passed to `dispatch` with every action (see `loadUBLFile`). */
  onErrors?: OnDispatchErrors;
}

const XML_MIME_TYPES = /^(text|application)\/([\w.+-]+\+)?xml$/i;

/**
 * Whether `file` is XML: by its MIME type, or by its `.xml` name when the
 * browser reports no specific type (some systems give `.xml` files none).
 */
export function isXmlFile(file: File): boolean {
  if (XML_MIME_TYPES.test(file.type)) return true;
  const untyped = file.type === "" || file.type === "application/octet-stream";
  return untyped && /\.xml$/i.test(file.name);
}

export class UBLConverter {
  private dispatch: UBLDispatch;
  private onErrors?: OnDispatchErrors;
  /** The actions of the file being converted; dispatched once all are read. */
  private pending: InvoiceAction[] = [];

  constructor(config: UBLConverterConfig) {
    this.dispatch = config.dispatch;
    this.onErrors = config.onErrors;
  }

  /**
   * Reads the whole UBL invoice first and dispatches its actions only when it
   * has been read without error, so a malformed file changes nothing.
   */
  convertUBLToInvoice(ublXml: string) {
    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(ublXml, "text/xml");

    // Handle parsing errors
    const parserError = xmlDoc.querySelector("parsererror");
    if (parserError) {
      throw new Error(`Invalid XML: ${parserError.textContent}`);
    }

    // Find Invoice element (handling potential namespace)
    const invoice = xmlDoc.querySelector("Invoice, ubl\\:Invoice");
    if (!invoice) {
      throw new Error("Invalid UBL document: No Invoice element found");
    }

    this.pending = [];
    this.processGeneralData(invoice);
    this.processParties(invoice);
    this.processLineItems(invoice);

    const ready = this.pending;
    this.pending = [];
    for (const action of ready) {
      if (this.onErrors) this.dispatch(action, this.onErrors);
      else this.dispatch(action);
    }
  }

  /** Queues `action`; `convertUBLToInvoice` dispatches the queue at the end. */
  private queue(action: InvoiceAction) {
    this.pending.push(action);
  }

  getElementText(
    node: Element,
    selector: string,
    schemeID?: string,
  ): string | null {
    const elements = node.querySelectorAll(selector);
    for (const el of elements) {
      if (!schemeID || el.getAttribute("schemeID") === schemeID) {
        return el.textContent.trim();
      }
    }
    return null;
  }

  private processGeneralData(invoice: Element) {
    // Process basic invoice data
    this.queue(
      actions.editInvoice({
        invoiceNo: this.getElementText(invoice, "ID, cbc\\:ID"),
        dateIssued: this.getElementText(invoice, "IssueDate, cbc\\:IssueDate"),
        // PaymentMeans/PaymentDueDate, else the invoice's own DueDate (an
        // export without bank details has only the latter).
        dateDue:
          this.getElementText(
            invoice,
            "PaymentDueDate, cbc\\:PaymentDueDate",
          ) ?? this.getElementText(invoice, "DueDate, cbc\\:DueDate"),
        currency:
          this.getElementText(invoice, "CurrencyCode, cbc\\:CurrencyCode") ||
          this.getElementText(
            invoice,
            "DocumentCurrencyCode, cbc\\:DocumentCurrencyCode",
          ),
      }),
    );
  }

  private processParties(invoice: Element) {
    // Process issuer (AccountingSupplierParty)
    const supplier = invoice.querySelector(
      "AccountingSupplierParty Party, cac\\:AccountingSupplierParty cac\\:Party",
    );
    if (supplier) {
      this.queue(
        actions.editIssuer({
          id:
            this.getElementText(
              supplier,
              "PartyIdentification ID, cac\\:PartyIdentification cbc\\:ID",
            ) ||
            this.getElementText(
              supplier,
              "CompanyID, cac\\:CompanyID cbc\\:ID",
            ),
          name: this.getElementText(
            supplier,
            "PartyName Name, cac\\:PartyName cbc\\:Name",
          ),
          streetAddress: this.getElementText(
            supplier,
            "PostalAddress StreetName, cac\\:PostalAddress cbc\\:StreetName",
          ),
          city: this.getElementText(
            supplier,
            "PostalAddress CityName, cac\\:PostalAddress cbc\\:CityName",
          ),
          postalCode: this.getElementText(
            supplier,
            "PostalAddress PostalZone, cac\\:PostalAddress cbc\\:PostalZone",
          ),
          country: this.getElementText(
            supplier,
            "PostalAddress Country IdentificationCode, cac\\:PostalAddress cac\\:Country cbc\\:IdentificationCode",
          ),
          stateProvince: this.getElementText(
            supplier,
            "PostalAddress CountrySubentity, cac\\:PostalAddress cbc\\:CountrySubentity",
          ),
          tel: this.getElementText(
            supplier,
            "Contact Telephone, cac\\:Contact cbc\\:Telephone",
          ),
          email: this.getElementText(
            supplier,
            "Contact ElectronicMail, cac\\:Contact cbc\\:ElectronicMail",
          ),
        }),
      );

      const paymentMeans = invoice.querySelector(
        "PaymentMeans, cac\\:PaymentMeans",
      );

      if (paymentMeans) {
        const financialAccount = paymentMeans.querySelector(
          "PayeeFinancialAccount, cac\\:PayeeFinancialAccount",
        );

        if (financialAccount) {
          const walletAddress = this.getElementText(
            financialAccount,
            "cbc\\:ID, ID",
            "walletAddress",
          );
          if (walletAddress) {
            this.queue(
              actions.editIssuerWallet({
                address: walletAddress,
                chainName: this.getElementText(
                  financialAccount,
                  "cbc\\:ID, ID",
                  "chainName",
                ),
                chainId: this.getElementText(
                  financialAccount,
                  "cbc\\:ID, ID",
                  "chainId",
                ),
              }),
            );
          } else {
            this.queue(
              actions.editIssuerBank({
                accountNum:
                  this.getElementText(
                    financialAccount,
                    "cbc\\:ID, ID",
                    "IBAN",
                  ) ?? this.getElementText(financialAccount, "cbc\\:ID, ID"),
                BIC: this.getElementText(
                  financialAccount,
                  "cbc\\:ID, ID",
                  "BIC",
                ),
                SWIFT: this.getElementText(
                  financialAccount,
                  "cbc\\:ID, ID",
                  "SWIFT",
                ),
                ABA: this.getElementText(
                  financialAccount,
                  "cbc\\:ID, ID",
                  "ABA",
                ),
                name: this.getElementText(
                  financialAccount,
                  "FinancialInstitutionBranch FinancialInstitution Name, " +
                    "cac\\:FinancialInstitutionBranch cac\\:FinancialInstitution cbc\\:Name",
                ),
                streetAddress: this.getElementText(
                  financialAccount,
                  "cbc\\:StreetName, StreetName",
                  "streetAddress",
                ),
                extendedAddress: this.getElementText(
                  financialAccount,
                  "cbc\\:AdditionalStreetName, AdditionalStreetName",
                  "extendedAddress",
                ),
                city: this.getElementText(
                  financialAccount,
                  "cbc\\:CityName, CityName",
                  "city",
                ),
                stateProvince: this.getElementText(
                  financialAccount,
                  "cbc\\:CountrySubentity, CountrySubentity",
                  "stateProvince",
                ),
                postalCode: this.getElementText(
                  financialAccount,
                  "cbc\\:PostalZone, PostalZone",
                  "postalCode",
                ),
                country: this.getElementText(
                  financialAccount,
                  "cbc\\:IdentificationCode, IdentificationCode",
                  "country",
                ),
              }),
            );
          }
        }
      }
    }

    // Process payer (AccountingCustomerParty)
    const customer = invoice.querySelector(
      "AccountingCustomerParty Party, cac\\:AccountingCustomerParty cac\\:Party",
    );
    if (customer) {
      this.queue(
        actions.editPayer({
          id:
            this.getElementText(
              customer,
              "PartyIdentification ID, cac\\:PartyIdentification cbc\\:ID",
            ) ||
            this.getElementText(
              customer,
              "CompanyID, cac\\:CompanyID cbc\\:ID",
            ),
          name: this.getElementText(
            customer,
            "PartyName Name, cac\\:PartyName cbc\\:Name",
          ),
          streetAddress: this.getElementText(
            customer,
            "PostalAddress StreetName, cac\\:PostalAddress cbc\\:StreetName",
          ),
          city: this.getElementText(
            customer,
            "PostalAddress CityName, cac\\:PostalAddress cbc\\:CityName",
          ),
          postalCode: this.getElementText(
            customer,
            "PostalAddress PostalZone, cac\\:PostalAddress cbc\\:PostalZone",
          ),
          country: this.getElementText(
            customer,
            "PostalAddress Country IdentificationCode, cac\\:PostalAddress cac\\:Country cbc\\:IdentificationCode",
          ),
          stateProvince: this.getElementText(
            customer,
            "PostalAddress CountrySubentity, cac\\:PostalAddress cbc\\:CountrySubentity",
          ),
          tel: this.getElementText(
            customer,
            "Contact Telephone, cac\\:Contact cbc\\:Telephone",
          ),
          email: this.getElementText(
            customer,
            "Contact ElectronicMail, cac\\:Contact cbc\\:ElectronicMail",
          ),
        }),
      );

      // Process payer bank details
      const financialAccount = customer.querySelector(
        "FinancialAccount, cac\\:FinancialAccount",
      );
      if (financialAccount) {
        this.queue(
          actions.editPayerBank({
            name: this.getElementText(
              financialAccount,
              "FinancialInstitutionBranch FinancialInstitution Name, cac\\:FinancialInstitutionBranch cac\\:FinancialInstitution cbc\\:Name",
            ),
            accountNum: this.getElementText(financialAccount, "ID, cbc\\:ID"),
            SWIFT: this.getElementText(
              financialAccount,
              "FinancialInstitutionBranch FinancialInstitution ID, cac\\:FinancialInstitutionBranch cac\\:FinancialInstitution cbc\\:ID",
            ),
          }),
        );
      }
    }
  }

  private processLineItems(invoice: Element) {
    const invoiceLines = invoice.querySelectorAll(
      "InvoiceLine, cac\\:InvoiceLine",
    );

    invoiceLines.forEach((line) => {
      const taxPercent =
        parseFloat(
          this.getElementText(line, "cbc\\:Percent, Percent") ?? "0",
        ) || 0;

      const quantity =
        parseFloat(
          this.getElementText(
            line,
            "cbc\\:InvoicedQuantity, InvoicedQuantity",
          ) ?? "0",
        ) || 0;

      const unitPriceExcl =
        parseFloat(
          this.getElementText(line, "cbc\\:PriceAmount, PriceAmount") ?? "0",
        ) || 0;

      const prices = deriveLinePrices(quantity, unitPriceExcl, taxPercent);

      this.queue(
        actions.addLineItem({
          // A fresh id: the UBL line ids repeat when the same file (or two
          // exports of one invoice) is imported again.
          id: generateId(),

          description:
            this.getElementText(line, "cbc\\:Description, Description") ||
            this.getElementText(line, "cbc\\:Name, Name") ||
            "No description",

          taxPercent,
          quantity,

          currency:
            line
              .querySelector("cbc\\:PriceAmount, PriceAmount")
              ?.getAttribute("currencyID") ||
            line
              .querySelector("cbc\\:LineExtensionAmount, LineExtensionAmount")
              ?.getAttribute("currencyID") ||
            this.getElementText(invoice, "CurrencyCode, cbc\\:CurrencyCode") ||
            this.getElementText(
              invoice,
              "DocumentCurrencyCode, cbc\\:DocumentCurrencyCode",
            ) ||
            "USD",

          // All four: a version 1 invoice checks them, version 2 derives them.
          unitPriceTaxExcl: unitPriceExcl,
          ...prices,
        }),
      );
    });
  }
}

export async function loadUBLFile({
  file,
  dispatch,
  onErrors,
}: LoadUBLFileProps): Promise<void> {
  try {
    if (!isXmlFile(file)) {
      throw new Error("Please select a valid XML file");
    }

    const fileContent = await file.text();

    const converter = new UBLConverter({
      dispatch,
      onErrors,
    });

    return converter.convertUBLToInvoice(fileContent);
  } catch (error) {
    console.error("Error loading UBL file:", error);
    throw error;
  }
}
