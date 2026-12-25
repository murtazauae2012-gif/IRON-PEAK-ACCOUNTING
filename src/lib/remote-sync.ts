import type { PersistedSnapshot } from "@/lib/persistence";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
const WORKSPACE_ID = (import.meta.env.VITE_WORKSPACE_ID as string | undefined) || "default";
const SNAPSHOT_TABLE = "app_snapshots";
const ASSETS_BUCKET = "company-assets";

export function isRemoteSyncConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

function headers(extra?: Record<string, string>): Record<string, string> {
  return {
    apikey: SUPABASE_ANON_KEY ?? "",
    Authorization: `Bearer ${SUPABASE_ANON_KEY ?? ""}`,
    ...extra,
  };
}

export async function pullRemoteSnapshot(): Promise<PersistedSnapshot | null> {
  if (!isRemoteSyncConfigured()) return null;
  const url = `${SUPABASE_URL}/rest/v1/${SNAPSHOT_TABLE}?workspace_id=eq.${encodeURIComponent(WORKSPACE_ID)}&select=payload&limit=1`;
  const res = await fetch(url, { method: "GET", headers: headers() });
  if (!res.ok) throw new Error(`Remote load failed (${res.status}).`);
  const rows = (await res.json()) as Array<{ payload?: PersistedSnapshot }>;
  return rows[0]?.payload ?? null;
}

export async function pushRemoteSnapshot(snapshot: PersistedSnapshot): Promise<void> {
  if (!isRemoteSyncConfigured()) return;
  const url = `${SUPABASE_URL}/rest/v1/${SNAPSHOT_TABLE}?on_conflict=workspace_id`;
  const res = await fetch(url, {
    method: "POST",
    headers: headers({
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates",
    }),
    body: JSON.stringify({
      workspace_id: WORKSPACE_ID,
      payload: snapshot,
      updated_at: snapshot.updatedAt,
    }),
  });
  if (!res.ok) throw new Error(`Remote save failed (${res.status}).`);
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [meta, base64] = dataUrl.split(",");
  const mime = meta?.match(/data:(.*?);/)?.[1] ?? "application/octet-stream";
  const binary = atob(base64 ?? "");
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export async function uploadRemoteAsset(name: "logo" | "letterhead", dataUrl: string): Promise<void> {
  if (!isRemoteSyncConfigured()) return;
  const path = `${WORKSPACE_ID}/${name}`;
  const url = `${SUPABASE_URL}/storage/v1/object/${ASSETS_BUCKET}/${path}`;
  if (!dataUrl) {
    await fetch(url, { method: "DELETE", headers: headers() });
    return;
  }
  const blob = dataUrlToBlob(dataUrl);
  const res = await fetch(url, {
    method: "POST",
    headers: headers({ "Content-Type": blob.type, "x-upsert": "true" }),
    body: blob,
  });
  if (!res.ok) throw new Error(`Remote ${name} upload failed (${res.status}).`);
}
