import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import type {
  InvoiceState,
  InvoiceLineItem as InvoiceLineItemType,
  LegalEntity,
  Maybe,
  PaymentRouting,
} from "document-models/invoice";
import {
  currencyDecimals,
  formatDecimal,
  formatInvoiceDate,
  formatMoney,
  roundTo,
} from "./invoiceFormat.js";

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

/** The English name of an ISO 3166 country code ("PL" → "Poland"), else the value. */
function getCountryName(countryCode: Maybe<string> | undefined): string {
  const code = countryCode?.trim();
  if (!code) return "";
  if (!/^[A-Za-z]{2}$/.test(code)) return code;
  try {
    return regionNames.of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

/** The non-empty parts, comma separated ("Łódź, Poland", never ", , Poland"). */
function joinParts(parts: Array<Maybe<string> | undefined>): string {
  return parts
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(", ");
}

/** Keeps names and ids whole instead of hyphenating them across lines. */
const noHyphenation = (word: string) => [word];

const PAGE_PADDING_X = 30;

const styles = StyleSheet.create({
  page: {
    fontFamily: "Helvetica",
    fontSize: 10,
    color: "#111827",
    backgroundColor: "#FFFFFF",
    paddingTop: 40,
    paddingBottom: 56,
    paddingHorizontal: PAGE_PADDING_X,
  },
  runningHeader: {
    position: "absolute",
    top: 16,
    left: PAGE_PADDING_X,
    right: PAGE_PADDING_X,
    fontSize: 8,
    color: "#9ea0a2",
    textAlign: "right",
  },
  footer: {
    position: "absolute",
    bottom: 22,
    left: PAGE_PADDING_X,
    right: PAGE_PADDING_X,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderTopWidth: 0.5,
    borderTopColor: "#E5E7EB",
    paddingTop: 6,
  },
  footerText: {
    fontSize: 9,
    color: "#374151",
  },
  pageNumber: {
    fontSize: 9,
    color: "#6B7280",
    textAlign: "right",
  },
  issuerName: {
    fontSize: 18,
    fontWeight: "bold",
    marginBottom: 20,
    paddingRight: 100,
  },
  metaRow: {
    flexDirection: "row",
    gap: 10,
    alignItems: "flex-start",
  },
  metaLabel: {
    fontSize: 11,
    marginBottom: 4,
    color: "#9ea0a2",
  },
  metaValue: {
    fontSize: 11,
  },
  parties: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 20,
  },
  partyColumn: {
    width: "48%",
    minWidth: 0,
    flexDirection: "column",
  },
  sectionTitle: {
    marginBottom: 5,
    fontSize: 12,
    color: "#9ea0a2",
  },
  row: {
    flexDirection: "row",
  },
  infoLabel: {
    color: "#9ea0a2",
    fontSize: 9,
    marginRight: 5,
    width: 62,
  },
  infoValue: {
    fontSize: 9,
    color: "#4B5563",
    marginBottom: 4,
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 0,
  },
  paymentSection: {
    marginTop: 16,
  },
  paymentColumns: {
    flexDirection: "row",
    gap: 12,
  },
  paymentColumn: {
    flex: 1,
  },
  table: {
    marginTop: 20,
  },
  tableHeader: {
    flexDirection: "row",
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
    fontSize: 9,
    textTransform: "uppercase",
    color: "#9ea0a2",
    letterSpacing: 1,
  },
  tableRow: {
    flexDirection: "row",
    paddingVertical: 6,
    borderBottomWidth: 0.5,
    borderBottomColor: "#F3F4F6",
    alignItems: "flex-start",
  },
  itemDescription: {
    fontWeight: "bold",
    color: "#374151",
  },
  colDescription: {
    width: "36%",
    paddingRight: 8,
  },
  colQuantity: {
    width: "10%",
    textAlign: "right",
  },
  colUnitPrice: {
    width: "18%",
    textAlign: "right",
  },
  colTax: {
    width: "12%",
    textAlign: "right",
  },
  colTotal: {
    width: "24%",
    textAlign: "right",
  },
  summary: {
    flexDirection: "row",
    gap: 20,
    marginTop: 20,
  },
  notes: {
    flex: 1,
  },
  notesText: {
    fontSize: 9,
    color: "#4B5563",
  },
  totals: {
    flex: 1,
    alignItems: "flex-end",
  },
  totalRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginBottom: 8,
    width: "100%",
  },
  totalLabel: {
    marginRight: 8,
    color: "#6B7280",
    width: 120,
    textAlign: "right",
  },
  totalValue: {
    width: 160,
    textAlign: "right",
    color: "#374151",
  },
  totalRowBold: {
    flexDirection: "row",
    justifyContent: "flex-end",
    borderTopWidth: 1,
    borderTopColor: "#E5E7EB",
    paddingTop: 8,
    width: "100%",
  },
  totalLabelBold: {
    marginRight: 8,
    fontWeight: "bold",
    width: 120,
    textAlign: "right",
  },
  totalValueBold: {
    width: 160,
    textAlign: "right",
    fontWeight: "bold",
  },
});

/** `amount` in the invoice currency, with a non-breaking space before the code. */
function formatCurrency(amount: number, currency: string): string {
  return `${formatMoney(amount, currency)} ${currency}`;
}

/**
 * A unit price: rounded like money, but keeping up to four decimals when the
 * price has them (an hourly rate of 39.6627 stays 39.6627, never "39.66270").
 */
function formatUnitPrice(amount: number, currency: string): string {
  const decimals = Math.max(currencyDecimals(currency), 4);
  const value = roundTo(amount, decimals).toLocaleString("en-US", {
    minimumFractionDigits: Math.min(2, currencyDecimals(currency)),
    maximumFractionDigits: decimals,
  });
  return `${value} ${currency}`;
}

function formatQuantity(quantity: number): string {
  return roundTo(quantity, 4).toLocaleString("en-US", {
    maximumFractionDigits: 4,
  });
}

/**
 * The invoice totals, rounded to the currency's precision. The total is the
 * stored line total (what the payment flows charge); the tax is the
 * difference, so subtotal + tax = total always holds on the page.
 */
function invoiceTotals(invoice: InvoiceState) {
  const decimals = currencyDecimals(invoice.currency);
  const subtotal = roundTo(
    invoice.lineItems.reduce(
      (sum, item) => sum + item.quantity * item.unitPriceTaxExcl,
      0,
    ),
    decimals,
  );
  const total = roundTo(
    invoice.lineItems.reduce(
      (sum, item) => sum + item.quantity * item.unitPriceTaxIncl,
      0,
    ),
    decimals,
  );
  return { subtotal, tax: roundTo(total - subtotal, decimals), total };
}

interface InvoicePDFProps {
  invoice: InvoiceState;
  fiatMode: boolean;
}

export const InvoicePDF: React.FC<InvoicePDFProps> = ({
  invoice,
  fiatMode,
}) => {
  const totals = invoiceTotals(invoice);
  const dueDate = formatInvoiceDate(invoice.dateDue);
  const deliveryDate = formatInvoiceDate(invoice.dateDelivered);
  const runningTitle = joinParts([
    invoice.issuer.name,
    invoice.invoiceNo ? `Invoice ${invoice.invoiceNo}` : null,
  ]);

  return (
    <Document>
      <Page size="A4" style={styles.page} wrap>
        {/* Running header on the pages after the first */}
        <Text
          fixed
          style={styles.runningHeader}
          render={({ pageNumber }) => (pageNumber > 1 ? runningTitle : "")}
        />

        {/* Header */}
        <View wrap={false}>
          <Text style={styles.issuerName} hyphenationCallback={noHyphenation}>
            {invoice.issuer.name}
          </Text>
          <View style={styles.metaRow}>
            <View style={{ flexGrow: 1.6, flexBasis: 0 }}>
              <Text style={styles.metaLabel}>Invoice number</Text>
              <Text style={styles.metaValue}>{invoice.invoiceNo}</Text>
            </View>
            <View style={{ flexGrow: 1, flexBasis: 0 }}>
              <Text style={styles.metaLabel}>Invoice date</Text>
              <Text style={styles.metaValue}>
                {formatInvoiceDate(invoice.dateIssued)}
              </Text>
            </View>
            {deliveryDate ? (
              <View style={{ flexGrow: 1, flexBasis: 0 }}>
                <Text style={styles.metaLabel}>Delivery date</Text>
                <Text style={styles.metaValue}>{deliveryDate}</Text>
              </View>
            ) : null}
            {dueDate ? (
              <View style={{ flexGrow: 1, flexBasis: 0 }}>
                <Text style={styles.metaLabel}>Due date</Text>
                <Text style={styles.metaValue}>{dueDate}</Text>
              </View>
            ) : null}
            <View style={{ flexGrow: 1.2, flexBasis: 0 }}>
              <Text style={styles.metaLabel}>
                Invoice of {invoice.currency}
              </Text>
              <Text style={[styles.metaValue, { fontWeight: "bold" }]}>
                {formatMoney(totals.total, invoice.currency)}
              </Text>
            </View>
          </View>
        </View>

        {/* Issuer and payer */}
        <View style={styles.parties} wrap={false}>
          <PartySection title="Issuer" party={invoice.issuer} />
          <PartySection title="Payer" party={invoice.payer} />
        </View>

        {/* Payment information */}
        <View style={styles.paymentSection} wrap={false}>
          <Text style={styles.sectionTitle}>Payment Information</Text>
          {fiatMode ? (
            <PaymentSectionFiat
              paymentRouting={invoice.issuer.paymentRouting}
            />
          ) : (
            <PaymentSectionCrypto
              paymentRouting={invoice.issuer.paymentRouting}
            />
          )}
        </View>

        {/* Line items; the header row repeats on every page the table spans */}
        <View style={styles.table}>
          <View style={styles.tableHeader} fixed>
            <Text style={styles.colDescription}>Description</Text>
            <Text style={styles.colQuantity}>Qty</Text>
            <Text style={styles.colUnitPrice}>Unit price</Text>
            <Text style={styles.colTax}>Tax %</Text>
            <Text style={styles.colTotal}>Total</Text>
          </View>
          {invoice.lineItems.map((item) => (
            <InvoiceLineItem
              key={item.id}
              item={item}
              currency={invoice.currency}
            />
          ))}
        </View>

        {/* Notes and totals */}
        <View style={styles.summary} wrap={false}>
          <View style={styles.notes}>
            {invoice.notes ? (
              <>
                <Text style={[styles.sectionTitle, { marginBottom: 10 }]}>
                  Notes
                </Text>
                <Text style={styles.notesText}>{invoice.notes}</Text>
              </>
            ) : null}
          </View>
          <View style={styles.totals}>
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Subtotal</Text>
              <Text style={styles.totalValue}>
                {formatCurrency(totals.subtotal, invoice.currency)}
              </Text>
            </View>
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Tax</Text>
              <Text style={styles.totalValue}>
                {formatCurrency(totals.tax, invoice.currency)}
              </Text>
            </View>
            <View style={styles.totalRowBold}>
              <Text style={styles.totalLabelBold}>Total</Text>
              <Text style={styles.totalValueBold}>
                {formatCurrency(totals.total, invoice.currency)}
              </Text>
            </View>
          </View>
        </View>

        {/* Footer: payment terms and page numbers on every page */}
        <View style={styles.footer} fixed>
          <Text style={styles.footerText}>
            {dueDate ? `Please pay by ${dueDate}.` : ""}
          </Text>
          <Text
            style={styles.pageNumber}
            render={({ pageNumber, totalPages }) =>
              `${pageNumber}/${totalPages}`
            }
          />
        </View>
      </Page>
    </Document>
  );
};

/** A label and its value; nothing when the value is empty. */
const InfoRow: React.FC<{
  label: string;
  value: Maybe<string> | undefined;
}> = ({ label, value }) => {
  if (!value) return null;
  return (
    <View style={styles.row}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue} hyphenationCallback={noHyphenation}>
        {value}
      </Text>
    </View>
  );
};

/** Address lines under one "Address:" label. */
const AddressRows: React.FC<{ lines: string[] }> = ({ lines }) => (
  <>
    {lines.map((line, index) => (
      <InfoRow
        key={`${index}-${line}`}
        label={index === 0 ? "Address:" : ""}
        value={line}
      />
    ))}
  </>
);

const PartySection: React.FC<{ title: string; party: LegalEntity }> = ({
  title,
  party,
}) => {
  const address = party.address;
  const addressLines = [
    address?.streetAddress?.trim() ?? "",
    address?.extendedAddress?.trim() ?? "",
    joinParts([
      address?.city,
      address?.stateProvince,
      getCountryName(address?.country || party.country),
    ]),
  ].filter(Boolean);
  return (
    <View style={styles.partyColumn}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <InfoRow label="Name:" value={party.name} />
      <InfoRow
        label="Tax/Corp ID:"
        value={party.id?.taxId || party.id?.corpRegId}
      />
      <AddressRows lines={addressLines} />
      <InfoRow label="Postcode:" value={address?.postalCode} />
      <InfoRow label="Email:" value={party.contactInfo?.email} />
    </View>
  );
};

const PaymentSectionFiat: React.FC<{
  paymentRouting: Maybe<PaymentRouting>;
}> = ({ paymentRouting }) => {
  const bank = paymentRouting?.bank;
  if (!bank) return null;
  const intermediary = bank.intermediaryBank;
  const addressLines = [
    bank.address.streetAddress?.trim() ?? "",
    bank.address.extendedAddress?.trim() ?? "",
    joinParts([
      bank.address.city,
      bank.address.stateProvince,
      getCountryName(bank.address.country),
    ]),
  ].filter(Boolean);
  return (
    <View style={styles.paymentColumns}>
      <View style={styles.paymentColumn}>
        <InfoRow label="Bank Name:" value={bank.name} />
        <AddressRows lines={addressLines} />
        <InfoRow label="Postcode:" value={bank.address.postalCode} />
      </View>
      <View style={styles.paymentColumn}>
        <InfoRow label="Beneficiary:" value={bank.beneficiary} />
        <InfoRow label="Acct No:" value={bank.accountNum} />
        <InfoRow label="ABA/ACH:" value={bank.ABA} />
        <InfoRow label="BIC/SWIFT:" value={bank.BIC || bank.SWIFT} />
        <InfoRow label="Acct Type:" value={bank.accountType} />
        <InfoRow label="Memo:" value={bank.memo} />
        {intermediary?.accountNum ? (
          <>
            <InfoRow label="Intermediary Bank:" value={intermediary.name} />
            <InfoRow
              label="Intermediary Acct:"
              value={intermediary.accountNum}
            />
            <InfoRow
              label="Intermediary Type:"
              value={intermediary.accountType}
            />
            <InfoRow
              label="Intermediary Beneficiary:"
              value={intermediary.beneficiary}
            />
            <InfoRow label="Intermediary ABA:" value={intermediary.ABA} />
            <InfoRow
              label="Intermediary BIC/SWIFT:"
              value={intermediary.BIC || intermediary.SWIFT}
            />
            <InfoRow
              label="Intermediary Address:"
              value={joinParts([
                intermediary.address.streetAddress,
                intermediary.address.extendedAddress,
              ])}
            />
            <InfoRow
              label="Intermediary Location:"
              value={joinParts([
                intermediary.address.city,
                intermediary.address.stateProvince,
                intermediary.address.postalCode,
              ])}
            />
            <InfoRow
              label="Intermediary Country:"
              value={getCountryName(intermediary.address.country)}
            />
            <InfoRow label="Intermediary Memo:" value={intermediary.memo} />
          </>
        ) : null}
      </View>
    </View>
  );
};

const PaymentSectionCrypto: React.FC<{
  paymentRouting: Maybe<PaymentRouting>;
}> = ({ paymentRouting }) => {
  const wallet = paymentRouting?.wallet;
  if (!wallet) return null;
  return (
    <View>
      <InfoRow label="Chain:" value={wallet.chainName} />
      <InfoRow label="Address:" value={wallet.address} />
    </View>
  );
};

/** One table row; never split across pages. */
const InvoiceLineItem: React.FC<{
  item: InvoiceLineItemType;
  currency: string;
}> = ({ item, currency }) => (
  <View style={styles.tableRow} wrap={false}>
    <View style={styles.colDescription}>
      <Text style={styles.itemDescription} hyphenationCallback={noHyphenation}>
        {item.description}
      </Text>
    </View>
    <Text style={styles.colQuantity}>{formatQuantity(item.quantity)}</Text>
    <Text style={styles.colUnitPrice}>
      {formatUnitPrice(item.unitPriceTaxExcl, currency)}
    </Text>
    <Text style={styles.colTax}>{`${formatDecimal(item.taxPercent, 2)}%`}</Text>
    <Text style={styles.colTotal}>
      {formatCurrency(item.quantity * item.unitPriceTaxIncl, currency)}
    </Text>
  </View>
);
