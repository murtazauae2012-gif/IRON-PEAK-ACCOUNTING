export type DocType = "quotation" | "invoice";

export type UploadPdfParams = {
  docType: DocType;
  folderId?: string;
  fileName: string;
  base64Pdf: string;
};

const DRIVE_PROXY_URL =
  "https://script.google.com/macros/s/AKfycbyFwywVw0b3W3xDoaz59fKpG2fXRkJZbLVcM-Gqi3b0Yt2hWtu_63eZxOARcMtus_74Qw/exec";

export const DRIVE_FOLDERS: Record<DocType, string> = {
  quotation: "1B_YmhB51GfewkTmQz6h0P1qCLS2GZh4k",
  invoice: "187frHohWaIA4plcvOVceHHDAlNLcJfF4",
};

export function resolveDriveFolderId(docType: DocType, folderId?: string): string {
  if (docType !== "invoice" && docType !== "quotation") {
    throw new Error(`Unsupported document type for Drive upload: ${String(docType)}`);
  }
  return folderId?.trim() || DRIVE_FOLDERS[docType];
}

export async function uploadPdfToDrive({
  docType,
  folderId,
  fileName,
  base64Pdf,
}: UploadPdfParams): Promise<void> {
  if (!base64Pdf) {
    throw new Error("Empty PDF payload");
  }
  if (docType !== "invoice" && docType !== "quotation") {
    throw new Error(`Unsupported document type for Drive upload: ${String(docType)}`);
  }

  const resolvedFolderId = resolveDriveFolderId(docType, folderId);

  const response = await fetch(DRIVE_PROXY_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({
      docType,
      folderId: resolvedFolderId,
      fileName,
      base64Pdf,
    }),
  });

  if (!response.ok) {
    throw new Error(`Drive upload failed (${response.status})`);
  }
}
