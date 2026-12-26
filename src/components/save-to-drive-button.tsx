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

function sanitizeOklchOnly(doc: Document, root: HTMLElement) {
  // Replace oklch(...) inside <style> tags instead of deleting stylesheets
  doc.querySelectorAll("style").forEach((styleTag) => {
    if (styleTag.textContent && styleTag.textContent.includes("oklch")) {
      styleTag.textContent = styleTag.textContent.replace(/oklch\([^)]*\)/gi, "#111827");
    }
  });

  // Replace oklch(...) inside inline styles only
  const nodes = [root, ...Array.from(root.querySelectorAll<HTMLElement>("*"))];
  for (const el of nodes) {
    const styleAttr = el.getAttribute("style") || "";
    if (styleAttr.toLowerCase().includes("oklch")) {
      el.setAttribute("style", styleAttr.replace(/oklch\([^)]*\)/gi, "#111827"));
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

  async function onClick() {
    const el = findBestTarget(targetSelector);
    setSaving(true);
    setStatus("idle");
    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import("html2canvas"),
        import("jspdf"),
      ]);

      const canvas = await html2canvas(el, {
        scale: 2,
        useCORS: true,
        backgroundColor: "#ffffff",
        logging: false,
        windowWidth: el.scrollWidth,
        windowHeight: el.scrollHeight,
        onclone: (doc) => {
          const target =
            (doc.querySelector(targetSelector) as HTMLElement) ||
            (doc.querySelector('[role="dialog"]') as HTMLElement) ||
            doc.body;
          sanitizeOklchOnly(doc, target);
        },
      });

      const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const imgWidth = pageWidth;
      const imgHeight = (canvas.height * imgWidth) / canvas.width;

      const imgData = canvas.toDataURL("image/jpeg", 0.92);
      let heightLeft = imgHeight;
      let position = 0;

      pdf.addImage(imgData, "JPEG", 0, position, imgWidth, imgHeight);
      heightLeft -= pageHeight;

      while (heightLeft > 2) {
        position = heightLeft - imgHeight;
        pdf.addPage();
        pdf.addImage(imgData, "JPEG", 0, position, imgWidth, imgHeight);
        heightLeft -= pageHeight;
      }

      const base64Pdf = pdf.output("datauristring").split(",")[1] || "";
      await uploadPdfToDrive({ docType, fileName, base64Pdf });
      setStatus("sent");
    } catch {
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
    <Button type="button" variant="outline" disabled={saving} onClick={onClick}>
      {label}
    </Button>
  );
}
