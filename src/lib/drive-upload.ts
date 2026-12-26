export type UploadPdfParams = {
  docType: "quotation" | "invoice";
  fileName: string;
  base64Pdf: string;
};

const DRIVE_PROXY_URL =
  "https://script.google.com/macros/s/AKfycbyFwywVw0b3W3xDoaz59fKpG2fXRkJZbLVcM-Gqi3b0Yt2hWtu_63eZxOARcMtus_74Qw/exec";

const FOLDER_IDS = {
  quotation: "1B_YmhB51GfewkTmQz6h0P1qCLS2GZh4k",
  invoice: "187frHohWaIA4pIcv0YceHHDa1NLcJfF4",
} as const;

export async function uploadPdfToDrive({
  docType,
  fileName,
  base64Pdf,
}: UploadPdfParams): Promise<void> {
  if (!base64Pdf) {
    throw new Error("Empty PDF payload");
  }

  const payload = JSON.stringify({
    docType,
    folderId: FOLDER_IDS[docType],
    fileName,
    mimeType: "application/pdf",
    base64Pdf,
  });

  await fetch(DRIVE_PROXY_URL, {
    method: "POST",
    mode: "no-cors",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: payload,
  });
}
