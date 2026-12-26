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

const UNSUPPORTED_FN = /(?:oklch|oklab|lab|lch|color-mix|color)\([^)]*\)/gi;

function sanitizeColorFunctions(doc: Document, root: HTMLElement) {
  doc.querySelectorAll("style").forEach((styleTag) => {
    if (styleTag.textContent && UNSUPPORTED_FN.test(styleTag.textContent)) {
      styleTag.textContent = styleTag.textContent.replace(UNSUPPORTED_FN, "#111827");
    }
  });

  const all = [root, ...Array.from(root.querySelectorAll<HTMLElement>("*"))];
  for (const el of all) {
    const styleAttr = el.getAttribute("style");
    if (styleAttr && UNSUPPORTED_FN.test(styleAttr)) {
      el.setAttribute("style", styleAttr.replace(UNSUPPORTED_FN, "#111827"));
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
    const el = findBestTarget(targetSelector);
    setSaving(true);
    setStatus("idle");
    setErrMsg("");
    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import("html2canvas"),
        import("jspdf"),
      ]);

      const canvas = await html2canvas(el, {
        scale: 1.25,
        useCORS: true,
        allowTaint: true,
        backgroundColor: "#ffffff",
        logging: false,
        ignoreElements: (node) =>
          node instanceof HTMLElement && node.tagName === "LINK" && node.rel === "stylesheet",
        windowWidth: Math.max(el.scrollWidth, 794),
        windowHeight: el.scrollHeight,
        onclone: (doc) => {
          const target =
            (doc.querySelector(targetSelector) as HTMLElement) ||
            (doc.querySelector('[role="dialog"]') as HTMLElement) ||
            doc.body;
          sanitizeColorFunctions(doc, target);
        },
      });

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
      setErrMsg(msg.slice(0, 70));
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
