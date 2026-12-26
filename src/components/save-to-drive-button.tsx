import { useState } from "react";
import { Button } from "@/components/ui/button";
import { uploadPdfToDrive } from "@/lib/drive-upload";

type Props = {
  targetSelector?: string;
  docType: "quotation" | "invoice";
  fileName: string;
};

const UNSUPPORTED_COLOR_RE = /(?:oklch|oklab|lab|lch|color-mix|color)\([^)]*\)/gi;

function getTargetElement(selector: string): HTMLElement {
  const all = Array.from(document.querySelectorAll<HTMLElement>(selector));
  const visible = all.filter((el) => el.offsetParent !== null && el.offsetHeight > 100);
  if (visible.length > 0) return visible[visible.length - 1];
  if (all.length > 0) return all[all.length - 1];
  return (document.querySelector('[role="dialog"]') as HTMLElement) || document.body;
}

function sanitizeClonedStyles(doc: Document, root: HTMLElement) {
  // Remove external stylesheets that can contain Tailwind v4 oklch()/color-mix() rules html2canvas cannot parse
  doc.querySelectorAll('link[rel="stylesheet"]').forEach((el) => el.remove());

  // Strip unsupported color functions inside inline <style> tags
  doc.querySelectorAll("style").forEach((styleEl) => {
    if (styleEl.textContent && UNSUPPORTED_COLOR_RE.test(styleEl.textContent)) {
      styleEl.textContent = styleEl.textContent.replace(UNSUPPORTED_COLOR_RE, "#111827");
    }
  });

  // Keep letterhead background and sheet layout intact while removing unsupported inline colors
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
  docType,
  fileName,
}: Props) {
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<"idle" | "sent" | "error">("idle");
  const [errMsg, setErrMsg] = useState("");

  async function onClick() {
    const target = getTargetElement(targetSelector);
    setSaving(true);
    setStatus("idle");
    setErrMsg("");

    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import("html2canvas"),
        import("jspdf"),
      ]);

      const canvas = await html2canvas(target, {
        scale: 1.25,
        useCORS: true,
        allowTaint: true,
        backgroundColor: "#ffffff",
        logging: false,
        ignoreElements: (el) => el.classList?.contains("no-print"),
        onclone: (clonedDoc) => {
          const clonedTarget =
            (clonedDoc.querySelector(targetSelector) as HTMLElement) || clonedDoc.body;
          sanitizeClonedStyles(clonedDoc, clonedTarget);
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

      const imgData = canvas.toDataURL("image/jpeg", 0.82);
      let heightLeft = imgH;
      let y = 0;

      pdf.addImage(imgData, "JPEG", 0, y, imgW, imgH, undefined, "FAST");
      heightLeft -= pageH;

      while (heightLeft > 2) {
        y = heightLeft - imgH;
        pdf.addPage();
        pdf.addImage(imgData, "JPEG", 0, y, imgW, imgH, undefined, "FAST");
        heightLeft -= pageH;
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
