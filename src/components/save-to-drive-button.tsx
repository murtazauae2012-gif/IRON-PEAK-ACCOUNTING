import { useState } from "react";
import { Button } from "@/components/ui/button";
import { uploadPdfToDrive } from "@/lib/drive-upload";

type Props = {
  targetSelector?: string;
  docType: "quotation" | "invoice";
  fileName: string;
};

export function SaveToDriveButton({
  targetSelector = ".print-sheet",
  docType,
  fileName,
}: Props) {
  const [saving, setSaving] = useState(false);

  async function onClick() {
    const el = document.querySelector(targetSelector) as HTMLElement | null;
    if (!el) return;
    setSaving(true);
    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import("html2canvas"),
        import("jspdf"),
      ]);
      const canvas = await html2canvas(el, { scale: 2, useCORS: true, backgroundColor: "#ffffff" });
      const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
      const w = pdf.internal.pageSize.getWidth();
      const h = (canvas.height * w) / canvas.width;
      pdf.addImage(canvas.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, w, h);
      const base64Pdf = pdf.output("datauristring").split(",")[1] || "";
      await uploadPdfToDrive({ docType, fileName, base64Pdf });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Button type="button" variant="outline" disabled={saving} onClick={onClick}>
      {saving ? "Saving..." : "Save to Drive"}
    </Button>
  );
}
