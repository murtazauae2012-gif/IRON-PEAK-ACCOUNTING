export interface CompressImageOptions {
  maxWidth: number;
  maxHeight: number;
  /** Quality between 0 and 1 for JPEG/WebP output. Defaults to 0.85. */
  quality?: number;
  /** When true, preserves transparency using PNG/WebP instead of JPEG. */
  preserveAlpha?: boolean;
}

const MAX_INPUT_BYTES = 15 * 1024 * 1024;

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read the selected image file."));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not decode the selected image."));
    img.src = src;
  });
}

function fitDimensions(width: number, height: number, maxWidth: number, maxHeight: number) {
  const ratio = Math.min(1, maxWidth / Math.max(1, width), maxHeight / Math.max(1, height));
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
  };
}

/**
 * Resizes and compresses an uploaded image file so large A4 letterheads and logos
 * stay crisp for print while remaining small and fast to store in IndexedDB.
 */
export async function compressImageFile(file: File, options: CompressImageOptions): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Please choose an image file (PNG, JPG, or WebP).");
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error("Image must be smaller than 15 MB.");
  }

  const rawDataUrl = await readAsDataUrl(file);
  const img = await loadImage(rawDataUrl);
  const { width, height } = fitDimensions(
    img.naturalWidth || img.width,
    img.naturalHeight || img.height,
    options.maxWidth,
    options.maxHeight,
  );

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return rawDataUrl;

  const quality = options.quality ?? 0.85;
  const useAlpha = options.preserveAlpha || file.type === "image/png";

  if (!useAlpha) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(img, 0, 0, width, height);

  if (options.preserveAlpha) {
    const pngUrl = canvas.toDataURL("image/png");
    if (pngUrl.length < 400_000) return pngUrl;
    return canvas.toDataURL("image/webp", quality);
  }

  // Prefer JPEG for opaque A4 letterheads (much smaller than PNG for full-page scans).
  const jpegUrl = canvas.toDataURL("image/jpeg", quality);
  if (jpegUrl.length < rawDataUrl.length || width < img.naturalWidth || height < img.naturalHeight) {
    return jpegUrl;
  }
  return rawDataUrl;
}
