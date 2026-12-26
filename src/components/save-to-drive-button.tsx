import { useState } from "react";
import { Button } from "@/components/ui/button";
import { uploadPdfToDrive } from "@/lib/drive-upload";

type Props = {
  targetSelector?: string;
  docType: "quotation" | "invoice";
  fileName: string;
};

function findBestTarget(targetSelector: string): HTMLElement {
  const matches = Array.from(document.querySelectorAll<HTMLElement>(targetSelector));
  if (matches.length > 0) {
    const visible = matches.filter((el) => el.offsetHeight > 200 && el.offsetWidth > 200);
    if (visible.length > 0) {
      return visible.sort((a, b) => b.scrollHeight - a.scrollHeight)[0];
    }
    return matches[0];
  }
  return (document.querySelector('[role="dialog"]') as HTMLElement) || document.body;
}

function sanitizeOklchDeep(doc: Document, root: HTMLElement) {
  doc.querySelectorAll("style").forEach((styleTag) => {
    if (styleTag.textContent && /oklch|lab\(|lch\(|color-mix/i.test(styleTag.textContent)) {
      styleTag.textContent = styleTag.textContent
        .replace(/oklch\([^)]*\)/gi, "#111827")
        .replace(/color-mix\([^)]*\)/gi, "#111827");
    }
  });

  const nodes = [root, ...Array.from(root.querySelectorAll<HTMLElement>("*"))];
  for (const el of nodes) {
    const styleAttr = el.getAttribute("style") || "";
    if (/oklch|color-mix/i.test(styleAttr)) {
      el.setAttribute(
        "style",
        styleAttr
          .replace(/oklch\([^)]*\)/gi, "#111827")
          .replace(/color-mix\([^)]*\)/gi, "#111827")
      );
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

  async function renderCanvas(el: HTMLElement, useCors: boolean, scale: number) {
    const { default: html2canvas } = await import("html2canvas");
    return html2canvas(el, {
      scale,
      useCORS: useCors,
      allowTaint: !useCors,
      backgroundColor: "#ffffff",
      logging: false,
      windowWidth: Math.max(el.scrollWidth, 794),
      windowHeight: el.scrollHeight,
      onclone: (doc) => {
        const target =
          (doc.querySelector(targetSelector) as HTMLElement) ||
          (doc.querySelector('[role="dialog"]') as HTMLElement) ||
          doc.body;
        sanitizeOklchDeep(doc, target);
      },
    });
  }

  async function onClick() {
    const el = findBestTarget(targetSelector);
    setSaving(true);
    setStatus("idle");
    setErrMsg("");
    try {
      const { jsPDF } = await import("jspdf");

      let canvas: HTMLCanvasElement;
      try {
        canvas = await renderCanvas(el, true, 1.25);
      } catch {
        // Retry capture once with relaxed image CORS for external letterhead assets
        canvas = await renderCanvas(el, false, 1);
      }

      const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const imgWidth = pageWidth;
      const imgHeight = (canvas.height * imgWidth) / canvas.width;

      const imgData = canvas.toDataURL("image/jpeg", 0.78);
      let heightLeft = imgHeight;
      let position = 0;
      let pages = 0;

      pdf.addImage(imgData, "JPEG", 0, position, imgWidth, imgHeight, undefined, "FAST");
      heightLeft -= pageHeight;

      while (heightLeft > 2 && pages < 8) {
        pages += 1;
        position = heightLeft - imgHeight;
        pdf.addPage();
        pdf.addImage(imgData, "JPEG", 0, position, imgWidth, imgHeight, undefined, "FAST");
        heightLeft -= pageHeight;
      }

      const base64Pdf = pdf.output("datauristring").split(",")[1] || "";
      await uploadPdfToDrive({ docType, fileName, base64Pdf });
      setStatus("sent");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error("SaveToDrive failed:", err);
      setErrMsg(msg.slice(0, 60));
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
        <span className="text-xs text-red-600 max-w-[220px] truncate" title={errMsg}>
          {errMsg}
        </span>
      ) : null}
    </div>
  );
}
