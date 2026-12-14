import type {
  InvoiceLineItem,
  InvoiceState,
  LegalEntity,
} from "document-models/invoice";
import {
  calendarDate,
  currencyDecimals,
  formatDecimal,
  roundTo,
} from "./invoiceFormat.js";
import { isFiatCurrency } from "./utils/utils.js";

interface ExportUBLOptions {
  invoice: InvoiceState;
  filename?: string;
  pdfBlob?: Blob;
}

/** UNCL5305 VAT category: standard rated, or zero rated for a 0% line. */
type VatCategory = "S" | "Z";

interface VatBreakdown {
  category: VatCategory;
  percent: number;
  taxableAmount: number;
  taxAmount: number;
}

function vatCategory(taxPercent: number): VatCategory {
  return taxPercent > 0 ? "S" : "Z";
}

function nonEmpty(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/** A Dutch Chamber of Commerce (KvK) number, the only id scheme 0106 names. */
function isDutchKvK(id: string, country: string): boolean {
  return country === "NL" && /^\d{8}$/.test(id);
}

/**
 * The ISO 11649 structured creditor reference ("RF" + check digits +
 * reference) for an invoice number, or `null` when the number has no
 * letters or digits or more than the 21 the standard allows.
 */
export function creditorReference(invoiceNo: string): string | null {
  const reference = invoiceNo.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  if (!reference || reference.length > 21) return null;
  const digits = `${reference}RF00`
    .split("")
    .map((char) => (/\d/.test(char) ? char : String(char.charCodeAt(0) - 55)))
    .join("");
  let remainder = 0;
  for (const digit of digits) {
    remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return `RF${String(98 - remainder).padStart(2, "0")}${reference}`;
}

export class UBLExporter {
  private invoice: InvoiceState;
  private pdfBlob?: Blob;

  constructor(invoice: InvoiceState, pdfBlob?: Blob) {
    this.invoice = invoice;
    this.pdfBlob = pdfBlob;
  }

  /**
   * Convert the invoice state to UBL XML format
   * @returns UBL XML string
   */
  async convertInvoiceToUBL(): Promise<string> {
    const issueDate = calendarDate(this.invoice.dateIssued) ?? "";
    const dueDate = calendarDate(this.invoice.dateDue);

    // Generate PDF attachment section first
    const pdfAttachmentSection = await this.generatePDFAttachment();

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2"
         xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
         xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
         xsi:schemaLocation="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2 UBL-Invoice-2.1.xsd"
         xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2">
  <cbc:UBLVersionID>2.1</cbc:UBLVersionID>
  <cbc:ID>${this.escapeXml(this.invoice.invoiceNo || "")}</cbc:ID>
  <cbc:IssueDate>${issueDate}</cbc:IssueDate>
  ${dueDate ? `<cbc:DueDate>${dueDate}</cbc:DueDate>` : ""}
  <cbc:InvoiceTypeCode listID="UNCL1001" listAgencyID="6">380</cbc:InvoiceTypeCode>
  <cbc:DocumentCurrencyCode listID="ISO4217" listAgencyID="6">${this.escapeXml(this.invoice.currency || "")}</cbc:DocumentCurrencyCode>
  ${this.invoice.payer.name ? `<cbc:BuyerReference>${this.escapeXml(this.invoice.payer.name)}</cbc:BuyerReference>` : ""}
  ${pdfAttachmentSection}
  ${this.generateParty("AccountingSupplierParty", this.invoice.issuer)}
  ${this.generateParty("AccountingCustomerParty", this.invoice.payer)}
  ${this.generatePaymentMeans()}
  ${this.generatePaymentTerms()}
  ${this.generateTaxSummary()}
  ${this.generateLegalMonetaryTotal()}
  ${this.generateInvoiceLines()}
</Invoice>`;

    return xml;
  }

  /**
   * Export the invoice to a UBL file
   * @param options Export options
   * @returns Promise resolving to the generated file
   */
  async exportToFile({
    filename = "invoice.xml",
  }: { filename?: string } = {}): Promise<File> {
    const ublXml = await this.convertInvoiceToUBL();
    const blob = new Blob([ublXml], { type: "application/xml" });
    return new File([blob], filename, { type: "application/xml" });
  }

  /**
   * Trigger download of the UBL file in the browser
   */
  async downloadUBL(filename = "invoice.xml"): Promise<void> {
    const ublXml = await this.convertInvoiceToUBL();
    const blob = new Blob([ublXml], { type: "application/xml" });

    // Create download link and trigger click
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }

  /**
   * Escape special XML characters
   */
  private escapeXml(str: string): string {
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }

  private get currency(): string {
    return this.invoice.currency || "";
  }

  /** `currencyID="…"`, escaped. */
  private currencyAttr(): string {
    return `currencyID="${this.escapeXml(this.currency)}"`;
  }

  /** Decimals of a UBL amount: the currency's, at most 2 (EN 16931 BR-DEC). */
  private get amountDecimals(): number {
    return Math.min(2, currencyDecimals(this.currency));
  }

  private amount(value: number): string {
    return formatDecimal(value, this.amountDecimals, this.amountDecimals);
  }

  /** The line net amount (BT-131), rounded; document totals add these up. */
  private lineNetAmount(item: InvoiceLineItem): number {
    return roundTo(item.quantity * item.unitPriceTaxExcl, this.amountDecimals);
  }

  /** The VAT breakdown per category and rate (BG-23), from rounded line amounts. */
  private vatBreakdown(): VatBreakdown[] {
    const groups = new Map<string, VatBreakdown>();
    for (const item of this.invoice.lineItems) {
      const percent = item.taxPercent || 0;
      const category = vatCategory(percent);
      const key = `${category}:${percent}`;
      const group = groups.get(key) ?? {
        category,
        percent,
        taxableAmount: 0,
        taxAmount: 0,
      };
      group.taxableAmount = roundTo(
        group.taxableAmount + this.lineNetAmount(item),
        this.amountDecimals,
      );
      groups.set(key, group);
    }
    for (const group of groups.values()) {
      group.taxAmount =
        group.category === "Z"
          ? 0
          : roundTo(
              (group.taxableAmount * group.percent) / 100,
              this.amountDecimals,
            );
    }
    return [...groups.values()];
  }

  /**
   * The document totals (BG-22) per EN 16931: the sums of the rounded line
   * and VAT amounts. The payable amount is the invoice total the editor and
   * the payment flows use; a cent of difference goes in the rounding amount.
   */
  private monetaryTotals() {
    const decimals = this.amountDecimals;
    const lineExtension = roundTo(
      this.invoice.lineItems.reduce(
        (sum, item) => sum + this.lineNetAmount(item),
        0,
      ),
      decimals,
    );
    const taxTotal = roundTo(
      this.vatBreakdown().reduce((sum, group) => sum + group.taxAmount, 0),
      decimals,
    );
    const taxInclusive = roundTo(lineExtension + taxTotal, decimals);
    const payable = roundTo(
      this.invoice.lineItems.reduce(
        (sum, item) => sum + item.quantity * item.unitPriceTaxIncl,
        0,
      ),
      decimals,
    );
    const rounding = roundTo(payable - taxInclusive, decimals);
    return { lineExtension, taxTotal, taxInclusive, rounding, payable };
  }

  /**
   * The ids of a party: its VAT identifier (`taxId`, else the id the editor
   * stores as `corpRegId`), its registration id, and whether that is a KvK
   * number (the only id labelled with scheme 0106).
   */
  private partyIds(party: LegalEntity) {
    const country = (
      party.address?.country ||
      party.country ||
      ""
    ).toUpperCase();
    const taxId = nonEmpty(party.id?.taxId);
    const corpRegId = nonEmpty(party.id?.corpRegId);
    const kvk =
      [corpRegId, taxId].find((id) => id && isDutchKvK(id, country)) ?? null;
    const vatId = [taxId, corpRegId].find((id) => id && id !== kvk) ?? null;
    return { country, vatId, registrationId: corpRegId ?? kvk, kvk };
  }

  /**
   * Generate the AccountingSupplierParty / AccountingCustomerParty section
   */
  private generateParty(
    element: "AccountingSupplierParty" | "AccountingCustomerParty",
    party: LegalEntity | null,
  ): string {
    if (!party) return "";
    const { country, vatId, registrationId, kvk } = this.partyIds(party);
    const email = nonEmpty(party.contactInfo?.email);
    const tel = nonEmpty(party.contactInfo?.tel);
    const address = party.address;

    const endpoint = kvk
      ? `<cbc:EndpointID schemeID="0106">${this.escapeXml(kvk)}</cbc:EndpointID>`
      : email
        ? `<cbc:EndpointID schemeID="EM">${this.escapeXml(email)}</cbc:EndpointID>`
        : "";
    const registration = registrationId
      ? `<cbc:CompanyID${registrationId === kvk ? ' schemeID="0106"' : ""}>${this.escapeXml(registrationId)}</cbc:CompanyID>`
      : "";
    const optional = (tag: string, value: string | null | undefined) => {
      const text = nonEmpty(value);
      return text ? `<cbc:${tag}>${this.escapeXml(text)}</cbc:${tag}>` : "";
    };

    return `<cac:${element}>
  <cac:Party>
    ${endpoint}
    ${
      party.name
        ? `<cac:PartyName>
      <cbc:Name>${this.escapeXml(party.name)}</cbc:Name>
    </cac:PartyName>`
        : ""
    }
    <cac:PostalAddress>
      ${optional("StreetName", address?.streetAddress)}
      ${optional("AdditionalStreetName", address?.extendedAddress)}
      ${optional("CityName", address?.city)}
      ${optional("PostalZone", address?.postalCode)}
      ${optional("CountrySubentity", address?.stateProvince)}
      ${
        country
          ? `<cac:Country>
        <cbc:IdentificationCode listID="ISO3166-1:Alpha2" listAgencyID="6">${this.escapeXml(country)}</cbc:IdentificationCode>
      </cac:Country>`
          : ""
      }
    </cac:PostalAddress>
    ${
      vatId
        ? `<cac:PartyTaxScheme>
      <cbc:CompanyID>${this.escapeXml(vatId)}</cbc:CompanyID>
      <cac:TaxScheme>
        <cbc:ID schemeID="UN/ECE 5153">VAT</cbc:ID>
      </cac:TaxScheme>
    </cac:PartyTaxScheme>`
        : ""
    }
    <cac:PartyLegalEntity>
      <cbc:RegistrationName>${this.escapeXml(party.name || "")}</cbc:RegistrationName>
      ${registration}
    </cac:PartyLegalEntity>
    ${
      email || tel
        ? `<cac:Contact>
      ${optional("Telephone", tel)}
      ${optional("ElectronicMail", email)}
    </cac:Contact>`
        : ""
    }
  </cac:Party>
</cac:${element}>`;
  }

  /** Whether the invoice is paid by bank transfer (fiat) rather than on chain. */
  private get isFiat(): boolean {
    return isFiatCurrency(this.currency);
  }

  /**
   * Generate payment terms section
   */
  private generatePaymentTerms(): string {
    const dueDate = calendarDate(this.invoice.dateDue);
    const currency = this.currency;
    if (!dueDate || !currency) return "";

    const { payable } = this.monetaryTotals();
    const bank = this.invoice.issuer.paymentRouting?.bank;
    const wallet = this.invoice.issuer.paymentRouting?.wallet;
    const paymentRef = creditorReference(this.invoice.invoiceNo || "");

    let destination = "";
    if (this.isFiat && bank?.accountNum) {
      destination = paymentRef
        ? ` to our bank account with the payment reference ${paymentRef}`
        : " to our bank account";
    } else if (!this.isFiat && wallet?.address) {
      destination = ` to our wallet ${wallet.address}${wallet.chainName ? ` on ${wallet.chainName}` : ""}`;
    }
    const contact = this.invoice.issuer.contactInfo?.email
      ? " For questions you can contact us by email."
      : "";
    const note = `We kindly request you to pay the above amount of ${this.amount(payable)} ${currency} before ${dueDate}${destination}.${contact}`;

    return `<cac:PaymentTerms>
      <cbc:Note>${this.escapeXml(note)}</cbc:Note>
    </cac:PaymentTerms>`;
  }

  /**
   * Generate the PaymentMeans section with bank details
   */
  private generatePaymentMeans(): string {
    // Bank details only for a fiat invoice: a crypto invoice is paid to the
    // wallet (see the payment terms), whatever bank details are stored.
    const bank = this.invoice.issuer.paymentRouting?.bank;
    if (!this.isFiat || !bank?.accountNum) return "";

    const dueDate = calendarDate(this.invoice.dateDue);
    // ISO 11649 creditor reference built from the invoice number
    const paymentRef = creditorReference(this.invoice.invoiceNo || "");
    const account = bank.accountNum.replace(/\s+/g, "");
    const isIban = /^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/i.test(account);

    return `<cac:PaymentMeans>
      <cbc:PaymentMeansCode listID="UNCL4461" listAgencyID="6">30</cbc:PaymentMeansCode>
      ${dueDate ? `<cbc:PaymentDueDate>${dueDate}</cbc:PaymentDueDate>` : ""}
      ${paymentRef ? `<cbc:PaymentID>${this.escapeXml(paymentRef)}</cbc:PaymentID>` : ""}
      <cac:PayeeFinancialAccount>
        <cbc:ID${isIban ? ' schemeID="IBAN"' : ""}>${this.escapeXml(isIban ? account : bank.accountNum)}</cbc:ID>
        ${
          bank.BIC || bank.SWIFT
            ? `<cac:FinancialInstitutionBranch>
          <cac:FinancialInstitution>
            <cbc:ID schemeID="BIC">${this.escapeXml(bank.BIC || bank.SWIFT || "")}</cbc:ID>
          </cac:FinancialInstitution>
        </cac:FinancialInstitutionBranch>`
            : ""
        }
      </cac:PayeeFinancialAccount>
    </cac:PaymentMeans>`;
  }

  /**
   * Generate tax summary section
   */
  private generateTaxSummary(): string {
    if (!this.currency) return "";
    const breakdown = this.vatBreakdown();
    if (breakdown.length === 0) return "";
    const { taxTotal } = this.monetaryTotals();

    const subtotals = breakdown
      .map(
        ({ category, percent, taxableAmount, taxAmount }) => `
<cac:TaxSubtotal>
<cbc:TaxableAmount ${this.currencyAttr()}>${this.amount(taxableAmount)}</cbc:TaxableAmount>
<cbc:TaxAmount ${this.currencyAttr()}>${this.amount(taxAmount)}</cbc:TaxAmount>
<cac:TaxCategory>
<cbc:ID schemeID="UNCL5305">${category}</cbc:ID>
<cbc:Percent>${formatDecimal(percent, 4)}</cbc:Percent>
<cac:TaxScheme>
<cbc:ID schemeID="UN/ECE 5153">VAT</cbc:ID>
</cac:TaxScheme>
</cac:TaxCategory>
</cac:TaxSubtotal>`,
      )
      .join("");

    return `<cac:TaxTotal>
<cbc:TaxAmount ${this.currencyAttr()}>${this.amount(taxTotal)}</cbc:TaxAmount>${subtotals}
</cac:TaxTotal>`;
  }

  /**
   * Generate the LegalMonetaryTotal section
   */
  private generateLegalMonetaryTotal(): string {
    if (!this.currency) return "";
    const { lineExtension, taxInclusive, rounding, payable } =
      this.monetaryTotals();
    const currencyAttr = this.currencyAttr();

    return `<cac:LegalMonetaryTotal>
  <cbc:LineExtensionAmount ${currencyAttr}>${this.amount(lineExtension)}</cbc:LineExtensionAmount>
  <cbc:TaxExclusiveAmount ${currencyAttr}>${this.amount(lineExtension)}</cbc:TaxExclusiveAmount>
  <cbc:TaxInclusiveAmount ${currencyAttr}>${this.amount(taxInclusive)}</cbc:TaxInclusiveAmount>
  <cbc:AllowanceTotalAmount ${currencyAttr}>${this.amount(0)}</cbc:AllowanceTotalAmount>
  ${rounding !== 0 ? `<cbc:PayableRoundingAmount ${currencyAttr}>${this.amount(rounding)}</cbc:PayableRoundingAmount>` : ""}
  <cbc:PayableAmount ${currencyAttr}>${this.amount(payable)}</cbc:PayableAmount>
</cac:LegalMonetaryTotal>`;
  }

  /**
   * Generate InvoiceLine sections for each line item
   */
  private generateInvoiceLines(): string {
    if (!this.invoice.lineItems.length || !this.currency) return "";
    const currencyAttr = this.currencyAttr();

    return this.invoice.lineItems
      .map((item, index) => {
        const lineId = item.id || (index + 1).toString();
        const percent = item.taxPercent || 0;

        return `<cac:InvoiceLine>
  <cbc:ID>${this.escapeXml(lineId)}</cbc:ID>
  <cbc:InvoicedQuantity unitCode="ZZ" unitCodeListID="UNECERec20">${formatDecimal(item.quantity, 6)}</cbc:InvoicedQuantity>
  <cbc:LineExtensionAmount ${currencyAttr}>${this.amount(this.lineNetAmount(item))}</cbc:LineExtensionAmount>
  <cac:Item>
    <cbc:Description>${this.escapeXml(item.description || "")}</cbc:Description>
    <cbc:Name>${this.escapeXml(item.description || "")}</cbc:Name>
    <cac:ClassifiedTaxCategory>
      <cbc:ID schemeID="UNCL5305">${vatCategory(percent)}</cbc:ID>
      <cbc:Percent>${formatDecimal(percent, 4)}</cbc:Percent>
      <cac:TaxScheme>
        <cbc:ID schemeID="UN/ECE 5153">VAT</cbc:ID>
      </cac:TaxScheme>
    </cac:ClassifiedTaxCategory>
  </cac:Item>
  <cac:Price>
    <cbc:PriceAmount ${currencyAttr}>${formatDecimal(item.unitPriceTaxExcl, 6, 2)}</cbc:PriceAmount>
  </cac:Price>
</cac:InvoiceLine>`;
      })
      .join("\n");
  }

  /**
   * Generate PDF attachment section if a PDF blob is available
   */
  private async generatePDFAttachment(): Promise<string> {
    if (!this.pdfBlob) return "";

    try {
      // Convert PDF blob to base64
      const base64Data = await this.blobToBase64(this.pdfBlob);
      const filename = this.escapeXml(
        `${this.invoice.invoiceNo || "invoice"}.pdf`,
      );

      return `<cac:AdditionalDocumentReference>
  <cbc:ID>${filename}</cbc:ID>
  <cbc:DocumentType>PrimaryImage</cbc:DocumentType>
  <cac:Attachment>
    <cbc:EmbeddedDocumentBinaryObject mimeCode="application/pdf" filename="${filename}">
      ${base64Data}
    </cbc:EmbeddedDocumentBinaryObject>
  </cac:Attachment>
</cac:AdditionalDocumentReference>`;
    } catch (error) {
      console.error("Error embedding PDF in UBL:", error);
      return "";
    }
  }

  /**
   * Convert a Blob to base64 string
   */
  private blobToBase64(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64data =
          typeof reader.result === "string" ? reader.result : "";
        // Remove data URL prefix if present
        const base64Content = base64data.split(",")[1] || base64data;
        resolve(base64Content);
      };
      reader.onerror = () =>
        reject(reader.error ?? new Error("Failed to read the PDF"));
      reader.readAsDataURL(blob);
    });
  }
}

/**
 * Export an invoice to UBL format
 * @param options Export options
 * @returns Promise resolving to the generated file
 */
export async function exportToUBL({
  invoice,
  filename = "invoice.xml",
  pdfBlob,
}: ExportUBLOptions): Promise<File> {
  const exporter = new UBLExporter(invoice, pdfBlob);
  return exporter.exportToFile({ filename });
}

/**
 * Export and download an invoice as UBL
 * @param options Export options
 */
export async function downloadUBL({
  invoice,
  filename = "invoice.xml",
  pdfBlob,
}: ExportUBLOptions): Promise<void> {
  const exporter = new UBLExporter(invoice, pdfBlob);
  return exporter.downloadUBL(filename);
}
