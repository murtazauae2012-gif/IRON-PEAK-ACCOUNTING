import { useState, type RefObject } from "react";
import { Button } from "@/components/ui/button";
import { DRIVE_FOLDERS, uploadPdfToDrive, type DocType } from "@/lib/drive-upload";

type Props = {
  targetRef?: RefObject<HTMLElement | null>;
  targetSelector?: string;
  docType?: DocType;
  folderId?: string;
  fileName?: string;
  letterheadMode?: boolean;
  hasLetterheadImage?: boolean;
  topMarginMm?: number;
  leftMarginMm?: number;
  rightMarginMm?: number;
};

type PreviewLayoutState = {
  letterheadMode: boolean;
  hasLetterheadImage: boolean;
  topMarginMm: number;
  leftMarginMm: number;
  rightMarginMm: number;
};

const UNSUPPORTED_COLOR_RE = /(?:oklch|oklab|lab|lch|color-mix|color)\([^)]*\)/gi;
const A4_WIDTH_PX = 794; // 210mm at 96dpi
const A4_HEIGHT_PX = 1123; // 297mm at 96dpi
const CAPTURE_ATTR = "data-drive-capture-target";

function getTargetElement(selector: string, targetRef?: RefObject<HTMLElement | null>): HTMLElement {
  const refEl = targetRef?.current;
  if (refEl) {
    if (refEl.matches(selector)) return refEl;
    const nested = refEl.querySelector<HTMLElement>(selector);
    if (nested) return nested;
    return refEl;
  }
  const all = Array.from(document.querySelectorAll<HTMLElement>(selector));
  const visible = all.filter((el) => el.offsetParent !== null && el.offsetHeight > 100);
  if (visible.length > 0) return visible[visible.length - 1];
  if (all.length > 0) return all[all.length - 1];
  return (document.querySelector('[role="dialog"]') as HTMLElement) || document.body;
}

function parseMm(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function readPreviewLayoutState(target: HTMLElement, props: Props): PreviewLayoutState {
  const dialog = target.closest<HTMLElement>(".print-dialog");
  const letterheadMode =
    props.letterheadMode ?? dialog?.classList.contains("letterhead-mode") ?? false;
  const hasLetterheadImage =
    props.hasLetterheadImage ?? dialog?.classList.contains("has-letterhead-image") ?? false;
  const topMarginMm =
    props.topMarginMm ?? parseMm(dialog?.style.getPropertyValue("--letterhead-top"), 45);
  const leftMarginMm =
    props.leftMarginMm ?? parseMm(dialog?.style.getPropertyValue("--page-left"), 12);
  const rightMarginMm =
    props.rightMarginMm ?? parseMm(dialog?.style.getPropertyValue("--page-right"), 12);

  return {
    letterheadMode,
    hasLetterheadImage,
    topMarginMm,
    leftMarginMm,
    rightMarginMm,
  };
}

function detectDocMeta(
  target: HTMLElement,
  explicitType?: DocType,
  explicitName?: string
) {
  const text = target.innerText || "";
  const docType: DocType =
    explicitType === "invoice" || explicitType === "quotation"
      ? explicitType
      : /\b(TAX INVOICE|INVOICE NO|INV[-_ ]?\d+|20\d{6}-INV\d+)\b/i.test(text)
        ? "invoice"
        : "quotation";

  const match = text.match(/\b(?:INV[-_ ]?\d+|QTN[-_ ]?\d+|20\d{6}-INV\d+|20\d{6}-QT\d+)\b/i);
  const autoName = match ? `${match[0].replace(/\s+/g, "-")}.pdf` : `${docType}.pdf`;
  const fileName = explicitName && explicitName !== "document.pdf" ? explicitName : autoName;

  return { docType, fileName };
}

function prepareTargetClone(
  doc: Document,
  root: HTMLElement,
  layout: PreviewLayoutState
) {
  doc.querySelectorAll('link[rel="stylesheet"]').forEach((el) => el.remove());

  doc.querySelectorAll("style").forEach((styleEl) => {
    if (styleEl.textContent && UNSUPPORTED_COLOR_RE.test(styleEl.textContent)) {
      styleEl.textContent = styleEl.textContent.replace(UNSUPPORTED_COLOR_RE, "#111827");
    }
  });

  // Preserve exact A4 width, margins, table alignment, and normal letter-spacing
  const paddingTop = layout.letterheadMode ? `${layout.topMarginMm}mm` : "14mm";
  const paddingRight = `${layout.rightMarginMm + 2}mm`;
  const paddingBottom = "14mm";
  const paddingLeft = `${layout.leftMarginMm + 2}mm`;

  const baseStyle = doc.createElement("style");
  baseStyle.textContent = `
    *, *::before, *::after {
      box-sizing: border-box !important;
    }
    html, body {
      margin: 0 !important;
      padding: 0 !important;
      width: ${A4_WIDTH_PX}px !important;
      background: #ffffff !important;
      font-family: 'Helvetica Neue', Arial, Helvetica, sans-serif !important;
      letter-spacing: normal !important;
      color: #111827 !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .print-sheet {
      width: ${A4_WIDTH_PX}px !important;
      min-width: ${A4_WIDTH_PX}px !important;
      max-width: ${A4_WIDTH_PX}px !important;
      min-height: ${A4_HEIGHT_PX}px !important;
      margin: 0 !important;
      padding: ${paddingTop} ${paddingRight} ${paddingBottom} ${paddingLeft} !important;
      background: #ffffff !important;
      position: relative !important;
      overflow: hidden !important;
      box-sizing: border-box !important;
      letter-spacing: normal !important;
      --letterhead-top: ${layout.topMarginMm}mm !important;
      --page-left: ${layout.leftMarginMm}mm !important;
      --page-right: ${layout.rightMarginMm}mm !important;
    }
    .print-sheet table {
      border-collapse: collapse !important;
      letter-spacing: normal !important;
    }
    .print-sheet .document-items-table {
      width: 100% !important;
      table-layout: auto !important;
      border-collapse: collapse !important;
    }
    .print-sheet .document-items-table th,
    .print-sheet .document-items-table td {
      letter-spacing: normal !important;
      vertical-align: top !important;
    }
    .print-sheet .whitespace-nowrap {
      white-space: nowrap !important;
    }
    .print-sheet .text-right {
      text-align: right !important;
    }
    .print-sheet .text-center {
      text-align: center !important;
    }
    .print-sheet .text-left {
      text-align: left !important;
    }
    .print-sheet .tabular-nums {
      font-variant-numeric: tabular-nums !important;
    }
    .print-sheet .flex {
      display: flex !important;
    }
    .print-sheet .items-end {
      align-items: flex-end !important;
    }
    .print-sheet .justify-between {
      justify-content: space-between !important;
    }
    .print-sheet .shrink-0 {
      flex-shrink: 0 !important;
    }
    .print-sheet .grid-cols-2 {
      display: grid !important;
      grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
    }
    .print-sheet table.shrink-0 {
      width: auto !important;
      flex-shrink: 0 !important;
      margin-left: auto !important;
    }
    .print-sheet table.shrink-0 td {
      white-space: nowrap !important;
      letter-spacing: normal !important;
    }
    .print-sheet .document-title {
      letter-spacing: 0.18em !important;
    }
  `;
  doc.head.appendChild(baseStyle);

  const letterheadBg =
    root.querySelector<HTMLElement>(".letterhead-bg") ||
    root.querySelector<HTMLElement>('img[alt*="letterhead" i], img[src*="letterhead" i]');

  if (layout.letterheadMode) {
    root.querySelectorAll<HTMLElement>(".digital-header").forEach((hdr) => {
      hdr.style.display = "none";
    });
    root.querySelectorAll<HTMLElement>(".document-title").forEach((title) => {
      title.style.display = "block";
    });
    if (letterheadBg) {
      letterheadBg.style.display = layout.hasLetterheadImage ? "block" : "none";
      letterheadBg.style.position = "absolute";
      letterheadBg.style.inset = "0";
      letterheadBg.style.width = "100%";
      letterheadBg.style.height = "100%";
      letterheadBg.style.objectFit = "contain";
      letterheadBg.style.objectPosition = "top center";
      letterheadBg.style.zIndex = "0";
      letterheadBg.style.pointerEvents = "none";
    }
  } else {
    root.querySelectorAll<HTMLElement>(".digital-header").forEach((hdr) => {
      hdr.style.display = "";
    });
    root.querySelectorAll<HTMLElement>(".document-title").forEach((title) => {
      title.style.display = "none";
    });
    if (letterheadBg) {
      letterheadBg.style.display = "none";
    }
  }

  Array.from(root.children).forEach((child) => {
    if (child instanceof HTMLElement && child !== letterheadBg) {
      child.style.position = "relative";
      child.style.zIndex = "1";
    }
  });

  // Prevent squeezing on numeric headers/cells and the Subtotal/VAT/Grand Total summary table
  root.querySelectorAll<HTMLElement>(".document-items-table th.whitespace-nowrap, .document-items-table td.whitespace-nowrap").forEach((cell) => {
    cell.style.whiteSpace = "nowrap";
    cell.style.letterSpacing = "normal";
  });

  root.querySelectorAll<HTMLElement>("table.shrink-0").forEach((summaryTable) => {
    summaryTable.style.width = "auto";
    summaryTable.style.flexShrink = "0";
    summaryTable.style.borderCollapse = "collapse";
    summaryTable.querySelectorAll<HTMLElement>("td").forEach((cell) => {
      cell.style.whiteSpace = "nowrap";
      cell.style.letterSpacing = "normal";
    });
  });

  root.querySelectorAll<HTMLElement>('[data-words-box="true"]').forEach((box) => {
    box.style.border = "1px solid #cbd5e1";
    box.style.backgroundColor = "#f8fafc";
    box.style.padding = "6px 10px";
    box.style.fontStyle = "italic";
    box.style.fontSize = "11px";
    box.style.color = "#0f172a";
    box.style.borderRadius = "4px";
    box.style.display = "block";
  });

  const nodes = [root, ...Array.from(root.querySelectorAll<HTMLElement>("*"))];
  for (const el of nodes) {
    const inlineStyle = el.getAttribute("style");
    if (inlineStyle && UNSUPPORTED_COLOR_RE.test(inlineStyle)) {
      el.setAttribute("style", inlineStyle.replace(UNSUPPORTED_COLOR_RE, "#111827"));
    }
  }
}

export function SaveToDriveButton({
  targetRef,
  targetSelector = ".print-sheet",
  docType: explicitType,
  folderId: explicitFolderId,
  fileName: explicitName,
  letterheadMode,
  hasLetterheadImage,
  topMarginMm,
  leftMarginMm,
  rightMarginMm,
}: Props) {
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<"idle" | "sent" | "error">("idle");
  const [errMsg, setErrMsg] = useState("");

  async function onClick() {
    const target = getTargetElement(targetSelector, targetRef);
    const { docType, fileName } = detectDocMeta(target, explicitType, explicitName);
    const folderId = explicitFolderId?.trim() || DRIVE_FOLDERS[docType];
    const layout = readPreviewLayoutState(target, {
      letterheadMode,
      hasLetterheadImage,
      topMarginMm,
      leftMarginMm,
      rightMarginMm,
    });

    setSaving(true);
    setStatus("idle");
    setErrMsg("");

    target.setAttribute(CAPTURE_ATTR, "true");
    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import("html2canvas"),
        import("jspdf"),
      ]);

      const canvas = await html2canvas(target, {
        scale: 2,
        useCORS: true,
        allowTaint: true,
        backgroundColor: "#ffffff",
        logging: false,
        width: A4_WIDTH_PX,
        windowWidth: A4_WIDTH_PX,
        scrollX: 0,
        scrollY: 0,
        x: 0,
        y: 0,
        ignoreElements: (el) => el.classList?.contains("no-print"),
        onclone: (clonedDoc) => {
          const clonedTarget =
            clonedDoc.querySelector<HTMLElement>(`[${CAPTURE_ATTR}="true"]`) ||
            clonedDoc.querySelector<HTMLElement>(targetSelector) ||
            clonedDoc.body;
          prepareTargetClone(clonedDoc, clonedTarget, layout);
        },
      });

      const pdf = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: "a4",
        compress: true,
      });

      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      const imgW = pageW;
      const imgH = (canvas.height * imgW) / canvas.width;
      const imgData = canvas.toDataURL("image/jpeg", 0.92);

      if (imgH <= pageH + 4) {
        pdf.addImage(imgData, "JPEG", 0, 0, imgW, Math.min(imgH, pageH), undefined, "FAST");
      } else {
        let heightLeft = imgH;
        let y = 0;
        pdf.addImage(imgData, "JPEG", 0, y, imgW, imgH, undefined, "FAST");
        heightLeft -= pageH;

        while (heightLeft > 4) {
          y = heightLeft - imgH;
          pdf.addPage();
          pdf.addImage(imgData, "JPEG", 0, y, imgW, imgH, undefined, "FAST");
          heightLeft -= pageH;
        }
      }

      const base64Pdf = pdf.output("datauristring").split(",")[1] || "";
      await uploadPdfToDrive({ docType, folderId, fileName, base64Pdf });
      setStatus("sent");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrMsg(msg.slice(0, 80));
      setStatus("error");
    } finally {
      target.removeAttribute(CAPTURE_ATTR);
      setSaving(false);
    }
  }

  const idleLabel = explicitType === "invoice" ? "Invoice to Drive" : "Quote to Drive";
  const retryLabel = explicitType === "invoice" ? "Retry Invoice" : "Retry Quote";

  const label = saving
    ? "Saving..."
    : status === "sent"
      ? "Sent to Drive"
      : status === "error"
        ? retryLabel
        : idleLabel;

  return (
    <div className="inline-flex items-center gap-2">
      <Button type="button" variant="outline" disabled={saving} onClick={onClick}>
        {label}
      </Button>
      {status === "error" && errMsg ? (
        <span className="text-xs text-red-600 max-w-[240px] truncate" title={errMsg}>
          {errMsg}
        </span>
      ) : null}
    </div>
  );
}

/* DRIVE_A4_EXPORT_FIX */
[data-drive-export="true"], [data-pdf-sheet="true"] {
width: 794px !important;
max-width: 794px !important;
min-width: 794px !important;
overflow: visible !important;
transform: none !important;
box-sizing: border-box !important;
}
[data-drive-export="true"] table, [data-pdf-sheet="true"] table {
width: 100% !important;
table-layout: fixed !important;
border-collapse: collapse !important;
}
[data-drive-export="true"] th, [data-drive-export="true"] td,
[data-pdf-sheet="true"] th, [data-pdf-sheet="true"] td {
white-space: nowrap !important;
padding-left: 6px !important;
padding-right: 6px !important;
}
[data-drive-export="true"] .totals-box, [data-pdf-sheet="true"] .totals-box {
margin-left: auto !important;
width: 260px !important;
}
