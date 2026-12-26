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

function stripOklchStyles(doc: Document, root: HTMLElement) {
  doc.querySelectorAll('style, link[rel="stylesheet"]').forEach((node) => node.remove());
  doc.documentElement.style.cssText = "background:#ffffff;color:#111827;";
  doc.body.style.cssText = "background:#ffffff;color:#111827;margin:0;";

  const nodes = [root, ...Array.from(root.querySelectorAll<HTMLElement>("*"))];
  for (const el of nodes) {
    el.style.overflow = "visible";
    el.style.maxHeight = "none";
    el.style.height = "auto";
    const styleAttr = el.getAttribute("style") || "";
    if (styleAttr.includes("oklch")) {
      const cleaned = styleAttr
        .split(";")
        .filter((rule) => !rule.toLowerCase().includes("oklch"))
        .join(";");
      if (cleaned.trim()) el.setAttribute("style", cleaned);
      else el.removeAttribute("style");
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
        scale: 1.5,
        useCORS: true,
        backgroundColor: "#ffffff",
        windowWidth: el.scrollWidth,
        windowHeight: el.scrollHeight,
        onclone: (doc) => {
          const target =
            (doc.querySelector(targetSelector) as HTMLElement) ||
            (doc.querySelector('[role="dialog"]') as HTMLElement) ||
            doc.body;
          stripOklchStyles(doc, target);
        },
      });

      const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const imgWidth = pageWidth;
      const imgHeight = (canvas.height * imgWidth) / canvas.width;

      let heightLeft = imgHeight;
      let position = 0;

      const imgData = canvas.toDataURL("image/jpeg", 0.9);
      pdf.addImage(imgData, "JPEG", 0, position, imgWidth, imgHeight);
      heightLeft -= pageHeight;

      while (heightLeft > 1) {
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
