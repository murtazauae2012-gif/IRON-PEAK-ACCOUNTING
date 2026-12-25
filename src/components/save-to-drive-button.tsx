import { useState } from "react";
import { Button } from "@/components/ui/button";
import { uploadPdfToDrive } from "@/lib/drive-upload";

type Props = {
  targetSelector?: string;
  docType: "quotation" | "invoice";
  fileName: string;
};

function stripOklchStyles(doc: Document, root: HTMLElement) {
  doc.querySelectorAll('style, link[rel="stylesheet"]').forEach((node) => node.remove());
  doc.documentElement.style.cssText = "background:#ffffff;color:#111827;";
  doc.body.style.cssText = "background:#ffffff;color:#111827;margin:0;";

  const nodes = [root, ...Array.from(root.querySelectorAll<HTMLElement>("*"))];
  for (const el of nodes) {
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
  const [status, setStatus] = useState<"idle" | "saved" | "failed">("idle");

  async function onClick() {
    const el = (document.querySelector(targetSelector) || document.body) as HTMLElement;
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
        onclone: (doc) => {
          const target = (doc.querySelector(targetSelector) || doc.body) as HTMLElement;
          stripOklchStyles(doc, target);
        },
      });
      const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
      const w = pdf.internal.pageSize.getWidth();
      const h = (canvas.height * w) / canvas.width;
      pdf.addImage(canvas.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, w, h);

      const base64Pdf = pdf.output("datauristring").split(",")[1] || "";
      try {
        await uploadPdfToDrive({ docType, fileName, base64Pdf });
        setStatus("saved");
      } catch {
        // Backup: agar browser CORS se fetch block kare to PDF download kar dein taake kaam na ruke
        pdf.save(fileName);
        setStatus("failed");
      }
    } finally {
      setSaving(false);
    }
  }

  const label = saving
    ? "Saving..."
    : status === "saved"
      ? "Saved to Drive"
      : status === "failed"
        ? "PDF Downloaded"
        : "Save to Drive";

  return (
    <Button type="button" variant="outline" disabled={saving} onClick={onClick}>
      {label}
    </Button>
  );
}
