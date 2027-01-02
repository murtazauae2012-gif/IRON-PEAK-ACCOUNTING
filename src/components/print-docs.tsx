import { isValidElement, useEffect, useRef, useState, type ReactNode } from "react";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Printer, X } from "lucide-react";
import { DocumentItemsTable } from "@/components/document-items-table";
import { SaveToDriveButton } from "@/components/save-to-drive-button";
import { DRIVE_FOLDERS, type DocType } from "@/lib/drive-upload";
import {
  useStore, money, invoiceTotal,
  quoteSubtotal, quoteTotal,
  type Invoice, type Quotation, type Payment, type Client, type DeliveryNote, type PurchaseOrder,
} from "@/lib/store";
import { buildClientStatement, formatInvoiceBankDetails, resolveInvoicePrintSummary } from "@/lib/lpo-workflow";

/* ---------- shared sheet chrome ---------- */

function Sheet({ children, landscape = false, typography = false }: { children: ReactNode; landscape?: boolean; typography?: boolean }) {
  const { settings } = useStore();
  const rowPadding = settings.documentLayout.rowDensity === "compact" ? 3 : settings.documentLayout.rowDensity === "relaxed" ? 10 : 6;
  return (
    <div
      className={`print-sheet relative isolate bg-white text-black mx-auto${landscape ? " print-sheet-landscape" : ""}${typography ? " typography-document" : ""}`}
      style={{
        width: landscape ? "297mm" : "210mm",
        maxWidth: "100%",
        minHeight: landscape ? "210mm" : "297mm",
        boxSizing: "border-box",
        padding: "14mm calc(var(--page-right, 12mm) + 2mm) 14mm calc(var(--page-left, 12mm) + 2mm)",
        fontFamily: "'Helvetica Neue', Arial, sans-serif",
        fontSize: typography ? `${settings.documentLayout.fontSize}px` : undefined,
        ["--document-font-size" as string]: `${settings.documentLayout.fontSize}px`,
        ["--document-row-y" as string]: `${rowPadding}px`,
      }}
    >
      {settings.letterhead && (
        // Only shown when the preview dialog is in letterhead mode (see styles.css)
        <img src={settings.letterhead} alt="" aria-hidden className="letterhead-bg" />
      )}
      {children}
    </div>
  );
}

function CompanyHeader({ subtitle }: { subtitle: string }) {
  const { settings } = useStore();
  return (
    <div className="digital-header text-center border-b-2 pb-3 mb-4" style={{ borderColor: "#0f766e" }}>
      {settings.logo && (
        <img src={settings.logo} alt={`${settings.companyName} logo`} className="mx-auto mb-2 h-16 w-auto object-contain" />
      )}
      <div className="text-2xl font-bold tracking-wide uppercase" style={{ color: "#0f766e" }}>
        {settings.companyName}
      </div>
      <div className="text-xs italic mt-0.5">{settings.companyTagline}</div>
      <div className="text-xs mt-1">{settings.companyAddress}</div>
      <div className="text-xs">Phone: {settings.companyPhone} &nbsp;|&nbsp; Email: {settings.companyEmail}</div>
      <div className="mt-3 py-1.5 text-white font-bold tracking-[0.25em] text-sm" style={{ background: "#0f172a" }}>
        {subtitle}
      </div>
    </div>
  );
}

/**
 * Centered document-type heading shown between the letterhead banner and the
 * Client & Project Details section. Visibility is controlled from styles.css so
 * the existing digital-header layout stays untouched.
 */
function DocumentTitle({ title }: { title: string }) {
  return (
    <div
      className="document-title text-center font-bold uppercase"
      style={{ color: "#0f766e", fontSize: "18px", letterSpacing: "0.18em", marginBottom: "10px" }}
    >
      {title}
    </div>
  );
}

const rowLabel = "text-xs font-semibold uppercase tracking-wide";
const cellHead = "px-2 py-2 text-xs font-bold uppercase tracking-wide text-white";
const cellBody = "px-2 py-1.5 text-[13px] border";
const headBg = { background: "#0f766e" };
const totalBg = { background: "#e6f4f2" };

const numberOnly = (value: number) => {
  const num = Number(value) || 0;
  const rounded = Math.round(num * 100) / 100;
  const decimals = rounded % 1 === 0 ? 0 : 2;
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(rounded);
};

/** Line-item amounts are printed as plain numbers (no "AED" prefix). */
const aed = numberOnly;

const SMALL_NUMBERS = [
  "Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
  "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function wholeNumberToWords(value: number): string {
  if (value < 20) return SMALL_NUMBERS[value];
  if (value < 100) return `${TENS[Math.floor(value / 10)]}${value % 10 ? ` ${SMALL_NUMBERS[value % 10]}` : ""}`;
  if (value < 1_000) return `${SMALL_NUMBERS[Math.floor(value / 100)]} Hundred${value % 100 ? ` ${wholeNumberToWords(value % 100)}` : ""}`;
  if (value < 1_000_000) return `${wholeNumberToWords(Math.floor(value / 1_000))} Thousand${value % 1_000 ? ` ${wholeNumberToWords(value % 1_000)}` : ""}`;
  if (value < 1_000_000_000) return `${wholeNumberToWords(Math.floor(value / 1_000_000))} Million${value % 1_000_000 ? ` ${wholeNumberToWords(value % 1_000_000)}` : ""}`;
  return `${wholeNumberToWords(Math.floor(value / 1_000_000_000))} Billion${value % 1_000_000_000 ? ` ${wholeNumberToWords(value % 1_000_000_000)}` : ""}`;
}

function dirhamsInWords(value: number): string {
  const rounded = Math.round((value || 0) * 100);
  const dirhams = Math.floor(rounded / 100);
  const fils = rounded % 100;
  return `${wholeNumberToWords(dirhams)} Dirhams${fils ? ` And ${wholeNumberToWords(fils)} Fils` : ""} Only`;
}

function SignatureBlock({ left, right }: { left: string; right: string }) {
  return (
    <div className="grid grid-cols-2 gap-8 mt-10 text-xs avoid-break">
      {[left, right].map((label) => (
        <div key={label} className="text-center">
          <div className="border-t border-black pt-1 mx-4">{label}</div>
        </div>
      ))}
    </div>
  );
}

/* ---------- DELIVERY NOTE ---------- */

export function PrintDeliveryNote({ note }: { note: DeliveryNote }) {
  const { clients, invoices } = useStore();
  const client = clients.find((c) => c.id === note.clientId);
  const invoice = invoices.find((i) => i.id === note.invoiceId);
  return (
    <Sheet typography>
      <CompanyHeader subtitle="DELIVERY NOTE" />
      <DocumentTitle title="DELIVERY NOTE" />

      <div className="mb-2 text-xs font-bold uppercase" style={{ color: "#0f766e" }}>Client &amp; Project Details</div>
      <table className="w-full text-[13px] mb-4">
        <tbody>
          <tr>
            <td className={rowLabel} style={{ width: "22%" }}>Client Name:</td>
            <td style={{ width: "36%" }}>{client?.name}</td>
            <td className={rowLabel} style={{ width: "18%" }}>D/N No:</td>
            <td style={{ width: "24%" }} className="font-mono">{note.no}</td>
          </tr>
          <tr>
            <td className={rowLabel}>Contact Person:</td><td>{note.contactPerson ?? client?.contact}</td>
            <td className={rowLabel}>D/N Date:</td><td>{note.date}</td>
          </tr>
          <tr>
            <td className={rowLabel}>TRN No:</td><td className="font-mono">{note.trnNo || client?.trnNo || "-"}</td>
            <td className={rowLabel}>PO / LPO No:</td><td className="font-mono">{note.poNo || "-"}</td>
          </tr>
          <tr>
            <td className={rowLabel}>Project Name:</td><td>{note.projectName}</td>
            <td className={rowLabel}>PO Date:</td><td>{note.poDate || "-"}</td>
          </tr>
          <tr>
            <td className={rowLabel}>Project Location:</td><td>{note.projectLocation || "-"}</td>
            <td className={rowLabel}>{invoice ? "Invoice No:" : ""}</td>
            <td className={invoice ? "font-mono" : "tabular-nums"}>{invoice ? invoice.no : ""}</td>
          </tr>
        </tbody>
      </table>

      <DocumentItemsTable items={note.items} kind="deliveryNote" taxRate={0} />

      {note.notes && (
        <div className="mt-4 avoid-break">
          <div className="text-xs font-bold uppercase mb-1" style={{ color: "#0f766e" }}>Notes / Remarks</div>
          <div className="text-[12px] leading-relaxed border p-2 whitespace-pre-wrap" style={{ borderColor: "#0f766e" }}>{note.notes}</div>
        </div>
      )}

      <div className="mt-8 avoid-break">
        <div className="text-xs font-bold uppercase mb-1" style={{ color: "#0f766e" }}>Received By / Client Acknowledgment</div>
        <div className="border p-3 text-[12px]" style={{ borderColor: "#0f766e" }}>
          <div className="mb-3 italic">We confirm receipt of the above goods in good order and condition.</div>
          <div className="grid grid-cols-2 gap-x-8 gap-y-6">
            {["Name", "Designation", "Date", "Mobile No"].map((label) => (
              <div key={label} className="flex items-end gap-2"><span className="font-semibold whitespace-nowrap">{label}:</span><span className="flex-1 border-b border-black" /></div>
            ))}
          </div>
          <div className="mt-6 grid grid-cols-2 gap-8">
            <div className="text-center"><div className="h-16" /><div className="border-t border-black pt-1 mx-4">Client Signature</div></div>
            <div className="text-center"><div className="h-16 border border-dashed border-gray-400 mx-4" /><div className="pt-1">Company Stamp</div></div>
          </div>
        </div>
      </div>

      <SignatureBlock left="Delivered By (Name & Signature)" right="Authorized Signature & Stamp" />
    </Sheet>
  );
}

/* ---------- INVOICE ---------- */

export function PrintPurchaseOrder({ order }: { order: PurchaseOrder }) {
  const { clients, settings } = useStore();
  const client = clients.find((item) => item.id === order.clientId);
  return (
    <Sheet typography>
      <CompanyHeader subtitle="PURCHASE ORDER / LPO" />
      <DocumentTitle title="PURCHASE ORDER / LPO" />
      <div className="mb-2 text-xs font-bold uppercase" style={{ color: "#0f766e" }}>Client &amp; Project Details</div>
      <table className="w-full text-[13px] mb-4"><tbody>
        <tr><td className={rowLabel}>Client Name:</td><td>{client?.name}</td><td className={rowLabel}>PO / LPO No:</td><td>{order.poNo}</td></tr>
        <tr><td className={rowLabel}>Contact Person:</td><td>{client?.contact}</td><td className={rowLabel}>PO Date:</td><td>{order.date}</td></tr>
        <tr><td className={rowLabel}>Project Name:</td><td>{order.projectName}</td><td className={rowLabel}>PO Value:</td><td>{money(order.value, settings.currency)}</td></tr>
        <tr><td className={rowLabel}>Project Location:</td><td>{order.projectLocation || "-"}</td><td className={rowLabel}>TRN No:</td><td>{client?.trnNo || "-"}</td></tr>
      </tbody></table>
      <DocumentItemsTable items={order.items} kind="purchaseOrder" taxRate={0} />
      {order.notes && <div className="mt-4 whitespace-pre-wrap">{order.notes}</div>}
      <SignatureBlock left="Prepared By (Signature & Stamp)" right="Client Authorized Signature" />
    </Sheet>
  );
}

export function PrintInvoice({ invoice }: { invoice: Invoice }) {
  const { clients, purchaseOrders, quotations, invoices, settings } = useStore();
  const client = clients.find((c) => c.id === invoice.clientId);
  const summary = resolveInvoicePrintSummary(invoice, purchaseOrders, quotations, invoices);
  const cur = settings.currency;
  const bankText = formatInvoiceBankDetails(settings.bankDetails);
  const lpoBalanceValue =
    summary.lpoRemainingAfterThis !== null
      ? money(summary.lpoRemainingAfterThis, cur)
      : summary.hasParentLpo
        ? money(0, cur)
        : "-";
  return (
    <Sheet typography>
      <CompanyHeader subtitle="TAX INVOICE" />
      <DocumentTitle title="TAX INVOICE" />

      <div className="mb-2 text-xs font-bold uppercase" style={{ color: "#0f766e" }}>Client &amp; Project Details</div>
      <table className="w-full text-[13px] mb-4">
        <tbody>
          <tr>
            <td className={rowLabel} style={{ width: "22%" }}>Client Name:</td>
            <td style={{ width: "36%" }}>{client?.name}</td>
            <td className={rowLabel} style={{ width: "18%" }}>Invoice No:</td>
            <td style={{ width: "24%" }} className="font-mono">{invoice.no}</td>
          </tr>
          <tr>
            <td className={rowLabel}>Contact Person:</td><td>{invoice.contactPerson ?? client?.contact}</td>
            <td className={rowLabel}>Invoice Date:</td><td>{invoice.date}</td>
          </tr>
          <tr>
            <td className={rowLabel}>TRN No:</td>
            <td className="font-mono">{invoice.trnNo ?? client?.trnNo ?? "-"}</td>
            <td className={rowLabel}>LPO Number:</td><td className="font-mono">{invoice.lpoNo || "-"}</td>
          </tr>
          <tr>
            <td className={rowLabel}>Project Name:</td><td>{invoice.projectName}</td>
            <td className={rowLabel}>LPO Value:</td>
            <td className="tabular-nums">{summary.lpoValue !== null ? money(summary.lpoValue, cur) : "-"}</td>
          </tr>
          {invoice.dueDate?.trim() && (
            <tr>
              <td className={rowLabel}></td><td></td>
              <td className={rowLabel}>Due Date:</td><td>{invoice.dueDate}</td>
            </tr>
          )}
        </tbody>
      </table>

      <DocumentItemsTable
        items={summary.displayItems}
        kind="invoice"
        taxRate={invoice.taxRate}
        installmentRow={summary.installmentRow}
        hideItemPrices={summary.usingOriginalItems}
        totals={{
          subtotal: summary.installmentSubtotal,
          vat: summary.installmentVat,
          total: summary.installmentAmount,
          totalInWords: dirhamsInWords(summary.installmentAmount),
          subtotalLabel: summary.subtotalLabel,
        }}
      />

      <div
        className="mt-3 px-3 py-1.5 border text-[12px] flex flex-wrap items-center justify-between gap-2 avoid-break"
        style={{ borderColor: "#0f766e", background: "#f0f9f8" }}
      >
        <div className="font-bold" style={{ color: "#0f766e" }}>
          LPO Balance Remaining: <span className="tabular-nums text-black">{lpoBalanceValue}</span>
        </div>
        {summary.usingOriginalItems && summary.sourceRef !== "-" && summary.sourceRef !== "—" && (
          <div className="text-[11px] italic" style={{ color: "#475569" }}>
            Original items per {summary.sourceRef}
          </div>
        )}
      </div>

      {invoice.notes && (
        <div className="mt-3 avoid-break">
          <div className="text-xs font-bold uppercase mb-1" style={{ color: "#0f766e" }}>Notes / Remarks</div>
          <div className="text-[12px] leading-relaxed border p-2 whitespace-pre-wrap" style={{ borderColor: "#0f766e" }}>{invoice.notes}</div>
        </div>
      )}

      <div className="mt-3 avoid-break">
        <div className="text-xs font-bold uppercase mb-1" style={{ color: "#0f766e" }}>Bank Payment Details</div>
        <div className="text-[12px] leading-relaxed border p-2 whitespace-pre-line" style={{ borderColor: "#0f766e" }}>
          {bankText}
          <div className="mt-1 italic">Terms: Payment is due within 14 days of invoice date unless specified otherwise by contract.</div>
        </div>
      </div>

      <SignatureBlock left="Prepared By (Signature & Stamp)" right="Received By (Name & Signature)" />
    </Sheet>
  );
}

/* ---------- QUOTATION ---------- */

export function PrintQuotation({ quotation }: { quotation: Quotation }) {
  const { clients, settings } = useStore();
  const client = clients.find((c) => c.id === quotation.clientId);
  return (
    <Sheet typography>
      <CompanyHeader subtitle="QUOTATION" />
      <DocumentTitle title="QUOTATION" />

      <div className="mb-2 text-xs font-bold uppercase" style={{ color: "#0f766e" }}>Client &amp; Project Details</div>
      <table className="w-full text-[13px] mb-4">
        <tbody>
          <tr>
            <td className={rowLabel} style={{ width: "22%" }}>Client Name:</td>
            <td style={{ width: "36%" }}>{client?.name}</td>
            <td className={rowLabel} style={{ width: "18%" }}>Quotation No:</td>
            <td style={{ width: "24%" }} className="font-mono">{quotation.no}</td>
          </tr>
          <tr>
            <td className={rowLabel}>Contact Person:</td><td>{quotation.contactPerson ?? client?.contact}</td>
            <td className={rowLabel}>Date:</td><td>{quotation.date}</td>
          </tr>
          <tr>
            <td className={rowLabel}>TRN No:</td>
            <td className="font-mono">{quotation.trnNo ?? client?.trnNo ?? "-"}</td>
            <td className={rowLabel}>Valid Until:</td><td>{quotation.validUntil}</td>
          </tr>
          <tr>
            <td className={rowLabel}>Project Name:</td><td>{quotation.projectName}</td>
            <td className={rowLabel}></td><td></td>
          </tr>
        </tbody>
      </table>

      <DocumentItemsTable
        items={quotation.items}
        kind="quotation"
        taxRate={quotation.taxRate}
        totals={{ subtotal: quoteSubtotal(quotation), vat: quoteSubtotal(quotation) * quotation.taxRate / 100, total: quoteTotal(quotation), totalInWords: dirhamsInWords(quoteTotal(quotation)) }}
      />

      {quotation.notes && (
        <div className="mt-4 avoid-break">
          <div className="text-xs font-bold uppercase mb-1" style={{ color: "#0f766e" }}>Notes / Remarks</div>
          <div className="text-[12px] leading-relaxed border p-2 whitespace-pre-wrap" style={{ borderColor: "#0f766e" }}>{quotation.notes}</div>
        </div>
      )}

      <div className="mt-6">
        <div className="text-xs font-bold uppercase mb-1" style={{ color: "#0f766e" }}>Terms &amp; Conditions</div>
        <ol className="text-[12px] leading-relaxed list-decimal pl-5 space-y-1">
          <li>Payment Terms: 50% Advance Payment upon signing | 40% upon material delivery to site | 10% upon final hand-over.</li>
          <li>Scope Validity: This quotation covers only the items explicitly listed above. Any site variations will be charged separately.</li>
          <li>Work Site: Prices assume clear and unconditional access to the installation area. Civil work delays will extend the timeline.</li>
          <li>Validity Period: This quotation is valid until {quotation.validUntil}.</li>
        </ol>
      </div>

      <SignatureBlock left="Authorized Signature & Stamp" right="Client Acceptance Signature" />
    </Sheet>
  );
}

/* ---------- PAYMENT RECEIPT VOUCHER ---------- */

const numToWords = (n: number, cur: string): string => {
  const a = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  const b = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const g = ["", "Thousand", "Million", "Billion"];
  const num = Math.floor(n);
  if (num === 0) return `Zero ${cur} Only`;
  const chunk = (x: number): string => {
    if (x === 0) return "";
    if (x < 20) return a[x];
    if (x < 100) return b[Math.floor(x / 10)] + (x % 10 ? " " + a[x % 10] : "");
    return a[Math.floor(x / 100)] + " Hundred" + (x % 100 ? " " + chunk(x % 100) : "");
  };
  let out = "", i = 0, x = num;
  while (x > 0) {
    const c = x % 1000;
    if (c) out = chunk(c) + (g[i] ? " " + g[i] : "") + (out ? " " + out : "");
    x = Math.floor(x / 1000); i++;
  }
  const dec = Math.round((n - num) * 100);
  return `${out} ${cur}${dec ? ` and ${dec}/100` : ""} Only`;
};

export function PrintVoucher({ invoice, payment }: { invoice: Invoice; payment: Payment }) {
  const { clients, settings } = useStore();
  const client = clients.find((c) => c.id === invoice.clientId);
  return (
    <Sheet>
      <CompanyHeader subtitle="PAYMENT RECEIPT VOUCHER" />

      <table className="w-full text-[13px] mb-4">
        <tbody>
          <tr>
            <td colSpan={2}></td>
            <td className={rowLabel} style={{ width: "18%" }}>Voucher No:</td>
            <td style={{ width: "22%" }} className="font-mono">{payment.voucherNo}</td>
          </tr>
          <tr>
            <td colSpan={2}></td>
            <td className={rowLabel}>Date:</td><td>{payment.date}</td>
          </tr>
        </tbody>
      </table>

      <table className="w-full text-[13px] mb-4">
        <tbody>
          <tr>
            <td className={rowLabel} style={{ width: "18%" }}>Received From:</td>
            <td style={{ width: "32%" }}>{client?.name}</td>
            <td className={rowLabel} style={{ width: "18%" }}>Project Name:</td>
            <td style={{ width: "32%" }}>{invoice.projectName}</td>
          </tr>
          <tr>
            <td className={rowLabel}>The Sum Of:</td>
            <td className="italic">{numToWords(payment.amount, settings.currency)}</td>
            <td className={rowLabel}>LPO / PO Ref:</td>
            <td className="font-mono">{invoice.lpoNo || "-"}</td>
          </tr>
          <tr>
            <td className={rowLabel}>Invoice Ref:</td>
            <td className="font-mono">{invoice.no}</td>
            <td className={rowLabel}>Invoice Total:</td>
            <td className="tabular-nums">{money(invoiceTotal(invoice), settings.currency)}</td>
          </tr>
        </tbody>
      </table>

      <div className="mb-2 text-xs font-bold uppercase" style={{ color: "#0f766e" }}>Payment Method</div>
      <table className="w-full border-collapse mb-4">
        <thead>
          <tr style={headBg}>
            <th className={cellHead + " text-left"}>Payment Mode</th>
            <th className={cellHead + " text-left"}>Cheque / Ref No.</th>
            <th className={cellHead + " text-left"}>Bank Name</th>
            <th className={cellHead + " text-left"}>Date</th>
            <th className={cellHead + " text-right"}>Amount Received</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className={cellBody}>{payment.mode}</td>
            <td className={cellBody + " font-mono"}>{payment.voucherNo}</td>
            <td className={cellBody}>{payment.bank}</td>
            <td className={cellBody}>{payment.date}</td>
            <td className={cellBody + " text-right tabular-nums"}>{money(payment.amount, settings.currency)}</td>
          </tr>
          <tr style={totalBg}>
            <td colSpan={4} className={cellBody + " text-right font-bold uppercase"}>Total Received:</td>
            <td className={cellBody + " text-right tabular-nums font-bold"}>{money(payment.amount, settings.currency)}</td>
          </tr>
        </tbody>
      </table>

      <div className="text-[12px]">
        <span className={rowLabel}>Remarks / Notes: </span>
        Payment received against Invoice {invoice.no} for project "{invoice.projectName}".
      </div>

      <SignatureBlock left="Received By (Cashier / Accountant)" right="Approved By (Manager)" />
    </Sheet>
  );
}

/* ---------- STATEMENT OF ACCOUNT ---------- */

export function PrintStatement({ client }: { client: Client }) {
  const { invoices, purchaseOrders, quotations, settings } = useStore();
  const { rows, totalLpo, totalBilled, totalPaid, balanceDue } = buildClientStatement(
    client.id,
    purchaseOrders,
    invoices,
    quotations,
  );

  const settingsAny = settings as unknown as Record<string, unknown>;
  const hasUploadedLetterhead = Boolean(
    (typeof settingsAny.letterheadDataUrl === "string" && settingsAny.letterheadDataUrl) ||
    (typeof settingsAny.letterheadImage === "string" && settingsAny.letterheadImage) ||
    (typeof settingsAny.letterhead === "string" && settingsAny.letterhead),
  );

  const topHeaderSrc = "/letterhead-top.png";
  const watermarkSrc = "/letterhead-watermark.png";
  const footerSrc = "/letterhead-footer.png";

  const outstanding = totalLpo > 0 ? Math.max(0, totalLpo - totalPaid) : balanceDue;

  return (
    <div className="statement-sheet">
      <Sheet landscape>
        <div className="relative">
          {/* Top Landscape Banner (no zoom/crop distortion) */}
          <div className="w-full mb-3 flex items-center justify-center overflow-hidden" style={{ maxHeight: "32mm" }}>
            {hasUploadedLetterhead ? (
              <img
                src={topHeaderSrc}
                alt="Iron Peak Header"
                className="w-full h-auto object-contain"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = "none";
                }}
              />
            ) : (
              <CompanyHeader subtitle="STATEMENT OF CUSTOMER ACCOUNT" />
            )}
          </div>

          {/* Faint Center Watermark */}
          {hasUploadedLetterhead && (
            <div
              className="pointer-events-none select-none flex items-center justify-center"
              style={{
                position: "absolute",
                inset: 0,
                opacity: 0.06,
                zIndex: 0,
              }}
            >
              <img
                src={watermarkSrc}
                alt=""
                className="w-[120mm] h-auto object-contain"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = "none";
                }}
              />
            </div>
          )}

          <div className="relative z-10">
            <DocumentTitle title="STATEMENT" />

            <div className="mb-2 text-xs font-bold uppercase" style={{ color: "#0f766e" }}>
              Customer Details
            </div>
            <table className="w-full text-[13px] mb-4">
              <tbody>
                <tr>
                  <td className={rowLabel} style={{ width: "18%" }}>Client Name:</td>
                  <td style={{ width: "40%" }}>{client.name}</td>
                  <td className={rowLabel} style={{ width: "18%" }}>Statement Date:</td>
                  <td style={{ width: "24%" }}>{new Date().toISOString().slice(0, 10)}</td>
                </tr>
                <tr>
                  <td className={rowLabel}>Contact Person:</td>
                  <td>{client.contact}</td>
                  <td className={rowLabel}>Account Status:</td>
                  <td
                    className="font-semibold"
                    style={{ color: outstanding > 0 ? "#b45309" : "#0f766e" }}
                  >
                    {outstanding > 0 ? "OUTSTANDING" : "SETTLED"}
                  </td>
                </tr>
                <tr>
                  <td className={rowLabel}>Email / Phone:</td>
                  <td colSpan={3}>
                    {client.email} / {client.phone}
                  </td>
                </tr>
              </tbody>
            </table>

            <table className="w-full border-collapse mb-4 statement-summary">
              <thead>
                <tr style={headBg}>
                  <th className={cellHead}>Total LPO Amount</th>
                  <th className={cellHead}>Total Paid to Date</th>
                  <th className={cellHead}>Outstanding Balance</th>
                </tr>
              </thead>
              <tbody>
                <tr style={totalBg}>
                  <td className={cellBody + " text-center tabular-nums font-bold"}>
                    {money(totalLpo, settings.currency)}
                  </td>
                  <td
                    className={cellBody + " text-center tabular-nums font-bold"}
                    style={{ color: "#0f766e" }}
                  >
                    {money(totalPaid, settings.currency)}
                  </td>
                  <td
                    className={cellBody + " text-center tabular-nums font-bold"}
                    style={{ color: "#b45309" }}
                  >
                    {money(outstanding, settings.currency)}
                  </td>
                </tr>
              </tbody>
            </table>

            <table className="w-full border-collapse table-auto text-[12px]">
              <thead style={{ display: "table-header-group" }}>
                <tr style={headBg}>
                  <th className={cellHead + " text-left whitespace-nowrap"}>Doc Date</th>
                  <th className={cellHead + " text-left"}>Project Name</th>
                  <th className={cellHead + " text-left whitespace-nowrap"}>Invoice / Voucher</th>
                  <th className={cellHead + " text-left whitespace-nowrap"}>LPO No.</th>
                  <th className={cellHead + " text-right whitespace-nowrap"}>LPO Amount</th>
                  <th className={cellHead + " text-right whitespace-nowrap"}>Invoice Billed</th>
                  <th className={cellHead + " text-right whitespace-nowrap"}>Paid Amount</th>
                  <th className={cellHead + " text-right whitespace-nowrap"}>Balance</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i} className="print-page-break">
                    <td className={cellBody + " whitespace-nowrap text-[11px]"}>{r.date}</td>
                    <td className={cellBody + " break-words text-[12px]"}>{r.project}</td>
                    <td className={cellBody + " font-mono text-[11px] whitespace-nowrap"}>
                      {r.invoiceRef}
                    </td>
                    <td className={cellBody + " font-mono text-[11px] whitespace-nowrap"}>
                      {r.lpoNo || "-"}
                    </td>
                    <td className={cellBody + " text-right tabular-nums whitespace-nowrap text-[11px]"}>
                      {r.lpoAmount ? money(r.lpoAmount, settings.currency) : "-"}
                    </td>
                    <td className={cellBody + " text-right tabular-nums whitespace-nowrap text-[11px]"}>
                      {r.billed ? money(r.billed, settings.currency) : "-"}
                    </td>
                    <td
                      className={cellBody + " text-right tabular-nums whitespace-nowrap text-[11px]"}
                      style={{ color: r.paid ? "#0f766e" : undefined }}
                    >
                      {r.paid ? money(r.paid, settings.currency) : "-"}
                    </td>
                    <td className={cellBody + " text-right tabular-nums font-semibold whitespace-nowrap text-[11px]"}>
                      {money(r.balance, settings.currency)}
                    </td>
                  </tr>
                ))}
                <tr style={totalBg} className="print-page-break">
                  <td
                    colSpan={4}
                    className={cellBody + " text-right font-bold uppercase whitespace-nowrap text-[11px]"}
                  >
                    Total Summary:
                  </td>
                  <td className={cellBody + " text-right tabular-nums font-bold whitespace-nowrap text-[11px]"}>
                    {money(totalLpo, settings.currency)}
                  </td>
                  <td className={cellBody + " text-right tabular-nums font-bold whitespace-nowrap text-[11px]"}>
                    {money(totalBilled, settings.currency)}
                  </td>
                  <td className={cellBody + " text-right tabular-nums font-bold whitespace-nowrap text-[11px]"}>
                    {money(totalPaid, settings.currency)}
                  </td>
                  <td className={cellBody + " text-right tabular-nums font-bold whitespace-nowrap text-[11px]"}>
                    {money(outstanding, settings.currency)}
                  </td>
                </tr>
              </tbody>
            </table>

            <div className="mt-6 text-[11px] print-page-break">
              <div className="font-bold uppercase mb-1" style={{ color: "#0f766e" }}>
                Important Notes:
              </div>
              <ol className="list-decimal pl-5 space-y-0.5">
                <li>
                  This statement reflects all finalized invoices and partial or full payment receipts
                  allocated against active LPOs.
                </li>
                <li>&apos;Paid Amount&apos; column shows breakdown adjustments per installment.</li>
                <li>
                  Any discrepancy must be reported to our accounts department within 7 business working
                  days.
                </li>
              </ol>
            </div>

            <div className="statement-signatures print-page-break">
              <SignatureBlock
                left="Prepared By (Finance Dept)"
                right="Confirmed By (Customer Audit)"
              />
            </div>

            {hasUploadedLetterhead && (
              <div className="w-full mt-4 flex items-center justify-center overflow-hidden" style={{ maxHeight: "14mm" }}>
                <img
                  src={footerSrc}
                  alt="Iron Peak Footer"
                  className="w-full h-auto object-contain"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).style.display = "none";
                  }}
                />
              </div>
            )}
          </div>
        </div>
      </Sheet>
    </div>
  );
}

/* ---------- Dialog wrapper ---------- */

export function DocumentDialog({ open, onClose, children, initialLetterhead = false }: { open: boolean; onClose: () => void; children: ReactNode; initialLetterhead?: boolean }) {
  const { settings, updateSettings } = useStore();
  const contentRef = useRef<HTMLDivElement>(null);
  const [letterhead, setLetterhead] = useState(initialLetterhead);
  const [topMargin, setTopMargin] = useState(45);
  const lockedMargins = settings.lockedPageMargins;
  const effectiveTopMargin = lockedMargins?.top ?? topMargin;
  const hasLetterheadImage = !!settings.letterhead;
  const isLandscape = isValidElement(children) && children.type === PrintStatement;
  let driveDocType: DocType | null = null;
  let driveFileName: string | undefined;
  if (isValidElement(children)) {
    if (children.type === PrintInvoice) {
      driveDocType = "invoice";
      const inv = (children.props as { invoice?: Invoice }).invoice;
      if (inv?.no) driveFileName = `${inv.no.replace(/\s+/g, "-")}.pdf`;
    } else if (children.type === PrintQuotation) {
      driveDocType = "quotation";
      const quote = (children.props as { quotation?: Quotation }).quotation;
      if (quote?.no) driveFileName = `${quote.no.replace(/\s+/g, "-")}.pdf`;
    }
  }

  useEffect(() => {
    if (open) setLetterhead(initialLetterhead);
  }, [initialLetterhead, open]);

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent
        className={`print-dialog ${isLandscape ? "max-w-[310mm] w-[96vw]" : "max-w-[220mm]"} max-h-[95vh] overflow-y-auto overflow-x-hidden p-4 bg-neutral-100${letterhead ? " letterhead-mode" : ""}${letterhead && hasLetterheadImage ? " has-letterhead-image" : ""}`}
        style={{
          ["--letterhead-top" as string]: `${effectiveTopMargin}mm`,
          ["--page-left" as string]: `${settings.pageMarginLeft ?? 12}mm`,
          ["--page-right" as string]: `${settings.pageMarginRight ?? 12}mm`,
        }}
      >
        <DialogTitle className="sr-only">Document Preview</DialogTitle>
        <div ref={contentRef} className="w-full">
          {children}
        </div>
        <div className="no-print sticky bottom-0 bg-neutral-100 pt-2 space-y-3">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-md border border-border bg-card p-3 text-sm">
            <label className="flex items-center gap-2 cursor-pointer font-medium">
              <Checkbox checked={letterhead} onCheckedChange={(v) => setLetterhead(v === true)} />
              Print on Physical Letterhead
            </label>
            {letterhead && (
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                Top margin (mm)
                <Input
                  type="number"
                  min={0}
                  max={120}
                  value={effectiveTopMargin}
                  disabled={!!lockedMargins}
                  onChange={(e) => setTopMargin(Number(e.target.value) || 0)}
                  className="h-8 w-20"
                />
                <span className="hidden sm:inline">
                  {hasLetterheadImage
                    ? "Your uploaded letterhead is placed behind the document — the digital header is hidden."
                    : "Space for your paper's printed logo — the company header is hidden."}
                </span>
              </label>
            )}
            <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">Page Setting</span>
              <label className="flex items-center gap-2">
                Left margin (mm)
                <Input
                  type="number"
                  min={0}
                  max={50}
                  value={settings.pageMarginLeft ?? 12}
                  disabled={!!lockedMargins}
                  onChange={(e) => updateSettings({ pageMarginLeft: Math.max(0, Number(e.target.value) || 0) })}
                  className="h-8 w-20"
                />
              </label>
              <label className="flex items-center gap-2">
                Right margin (mm)
                <Input
                  type="number"
                  min={0}
                  max={50}
                  value={settings.pageMarginRight ?? 12}
                  disabled={!!lockedMargins}
                  onChange={(e) => updateSettings({ pageMarginRight: Math.max(0, Number(e.target.value) || 0) })}
                  className="h-8 w-20"
                />
              </label>
              <label className="flex items-center gap-2">
                <Switch
                  aria-label="Auto Amount Width"
                  checked={settings.autoAmountWidth ?? true}
                  onCheckedChange={(autoAmountWidth) => updateSettings({ autoAmountWidth })}
                />
                Auto Amount Width
              </label>
              <label className="flex items-center gap-2">
                <Switch
                  aria-label="Lock Page Margins"
                  checked={!!lockedMargins}
                  onCheckedChange={(locked) => {
                    if (!locked) setTopMargin(effectiveTopMargin);
                    updateSettings({
                      lockedPageMargins: locked ? {
                        top: effectiveTopMargin,
                        left: settings.pageMarginLeft ?? 12,
                        right: settings.pageMarginRight ?? 12,
                      } : null
                    });
                  }}
                />
                Lock Page Margins
              </label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={onClose}><X className="h-4 w-4" /> Close</Button>
            {driveDocType && (
              <SaveToDriveButton
                targetRef={contentRef}
                docType={driveDocType}
                folderId={DRIVE_FOLDERS[driveDocType]}
                fileName={driveFileName}
                letterheadMode={letterhead}
                hasLetterheadImage={hasLetterheadImage}
                topMarginMm={effectiveTopMargin}
                leftMarginMm={settings.pageMarginLeft ?? 12}
                rightMarginMm={settings.pageMarginRight ?? 12}
              />
            )}
            <Button onClick={() => window.print()}><Printer className="h-4 w-4" /> Print / Save PDF</Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}


