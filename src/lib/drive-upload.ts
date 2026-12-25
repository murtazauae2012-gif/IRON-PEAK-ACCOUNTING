const DRIVE_UPLOAD_URL =
  import.meta.env.VITE_DRIVE_UPLOAD_URL ||
  "https://script.google.com/macros/s/AKfycbyFwywVw0b3W3xDoaz59fKpG2fXRkJZbLVcM-Gqi3b0Yt2hWtu_63eZxOARcMtus_74Qw/exec";

export async function uploadPdfToDrive(params: {
  docType: "quotation" | "invoice";
  fileName: string;
  base64Pdf: string;
}) {
  const res = await fetch(DRIVE_UPLOAD_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(params),
  });

  if (res.type === "opaque") {
    return { ok: true };
  }

  const data = await res.json().catch(() => ({ ok: res.ok }));
  if (!res.ok || data?.ok === false) {
    throw new Error(data?.error || "Drive upload failed");
  }
  return data;
}
