import { useState } from "react";
import { Button } from "@/components/ui/button";
import { uploadPdfToDrive } from "@/lib/drive-upload";

type Props = {
  targetSelector?: string;
  docType?: "quotation" | "invoice";
  fileName?: string;
};

const UNSUPPORTED_COLOR_RE = /(?:oklch|oklab|lab|lch|color-mix|color)\([^)]*\)/gi;

function getTargetElement(selector: string): HTMLElement {
  const all = Array.from(document.querySelectorAll<HTMLElement>(selector));
  const visible = all.filter((el) => el.offsetParent !== null && el.offsetHeight > 100);
  if (visible.length > 0) return visible[visible.length - 1];
  if (all.length > 0) return all[all.length - 1];
  return (document.querySelector('[role="dialog"]') as HTMLElement) || document.body;
}

function detectDocMeta(
  target: HTMLElement,
  explicitType?: "quotation" | "invoice",
  explicitName?: string
) {
  const text = target.innerText || "";
  const isInvoice =
    explicitType === "invoice" ||
    (!explicitType && /\b(TAX INVOICE|INVOICE NO|INV[-_ ]?\d+|20\d{6}-INV\d+)\b/i.test(text));
  const docType: "quotation" | "invoice" = isInvoice ? "invoice" : "quotation";

  const match = text.match(/\b(?:INV[-_ ]?\d+|QTN[-_ ]?\d+|20\d{6}-INV\d+|20\d{6}-QT\d+)\b/i);
  const autoName = match ? `${match[0].replace(/\s+/g, "-")}.pdf` : `${docType}.pdf`;
  const fileName = explicitName && explicitName !== "document.pdf" ? explicitName : autoName;

  return { docType, fileName };
}

function prepareTargetClone(doc: Document, root: HTMLElement, sourceRect: DOMRect) {
  doc.querySelectorAll('link[rel="stylesheet"]').forEach((el) => el.remove());

  doc.querySelectorAll("style").forEach((styleEl) => {
    if (styleEl.textContent && UNSUPPORTED_COLOR_RE.test(styleEl.textContent)) {
      styleEl.textContent = styleEl.textContent.replace(UNSUPPORTED_COLOR_RE, "#111827");
    }
  });

  // Preserve exact A4 aspect ratio & real print typography without breaking grids/borders
  const targetWidthPx = Math.max(Math.round(sourceRect.width), 794);
  const baseStyle = doc.createElement("style");
  baseStyle.textContent = `
    html, body {
      margin: 0 !important;
      padding: 0 !important;
      background: #ffffff !important;
      font-family: Arial, Helvetica, "Segoe UI", sans-serif !important;
      color: #111827 !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .print-sheet {
      width: ${targetWidthPx}px !important;
      min-height: ${Math.round((targetWidthPx * 297) / 210)}px !important;
      margin: 0 auto !important;
      background: #ffffff !important;
      position: relative !important;
      overflow: hidden !important;
      box-sizing: border-box !important;
    }
  `;
  doc.head.appendChild(baseStyle);

  const letterheadBg =
    root.querySelector<HTMLElement>(".letterhead-bg") ||
    root.querySelector<HTMLElement>('img[alt*="letterhead" i], img[src*="letterhead" i]');

  if (letterheadBg) {
    letterheadBg.style.position = "absolute";
    letterheadBg.style.inset = "0";
    letterheadBg.style.width = "100%";
    letterheadBg.style.height = "100%";
    letterheadBg.style.objectFit = "fill";
    letterheadBg.style.zIndex = "0";
    letterheadBg.style.pointerEvents = "none";

    root.querySelectorAll<HTMLElement>(".digital-header").forEach((hdr) => {
      hdr.style.display = "none";
    });
  }

  Array.from(root.children).forEach((child) => {
    if (child instanceof HTMLElement && child !== letterheadBg) {
      child.style.position = "relative";
      child.style.zIndex = "1";
    }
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
  targetSelector = ".print-sheet",
  docType: explicitType,
  fileName: explicitName,
}: Props) {
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<"idle" | "sent" | "error">("idle");
  const [errMsg, setErrMsg] = useState("");

  async function onClick() {
    const target = getTargetElement(targetSelector);
    const { docType, fileName } = detectDocMeta(target, explicitType, explicitName);
    const sourceRect = target.getBoundingClientRect();

    setSaving(true);
    setStatus("idle");
    setErrMsg("");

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
        windowWidth: Math.max(Math.round(sourceRect.width), 794),
        ignoreElements: (el) => el.classList?.contains("no-print"),
        onclone: (clonedDoc) => {
          const clonedTarget =
            (clonedDoc.querySelector(targetSelector) as HTMLElement) || clonedDoc.body;
          prepareTargetClone(clonedDoc, clonedTarget, sourceRect);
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
      await uploadPdfToDrive({ docType, fileName, base64Pdf });
      setStatus("sent");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrMsg(msg.slice(0, 80));
      setStatus("error");
    } finally {
      setSaving(false);
    }
  }

  const label = saving
    ? "Saving..."
    : status === "sent"
      ? "Sent to Drive"
      : status === "error"
        ? "Retry Drive"
        : "Save to Drive";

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

