/**
 * Utility Penguncian Gambar Lokal ke Server Cloudflare Workers KV (/api/media/<id>)
 * Mengonversi gambar lokal / data URL / File ke URL server permanen
 * sehingga otomatis tersimpan di server dan bisa dilihat semua orang (HP & PC).
 */

import { getAdminSessionToken } from "./adminAuth";

export function dataUrlToBlob(dataUrl: string): Blob {
  const cleanUrl = dataUrl.split("#")[0] || dataUrl;
  const commaIdx = cleanUrl.indexOf(",");
  if (commaIdx === -1) {
    throw new Error("Data URL gambar tidak valid");
  }
  const header = cleanUrl.slice(0, commaIdx);
  const base64Part = cleanUrl.slice(commaIdx + 1);
  const mime = header.match(/:(.*?);/)?.[1] || "image/jpeg";
  const bstr = atob(base64Part);
  let n = bstr.length;
  const u8arr = new Uint8Array(n);
  while (n--) {
    u8arr[n] = bstr.charCodeAt(n);
  }
  return new Blob([u8arr], { type: mime });
}

export async function uploadImageToWebSystem(
  fileOrDataUrl: File | Blob | string,
  fileName = "upload.jpg"
): Promise<string> {
  const blob: Blob =
    typeof fileOrDataUrl === "string"
      ? dataUrlToBlob(fileOrDataUrl)
      : fileOrDataUrl;

  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_") || "upload.jpg";

  const endpoints = [
    "/api/upload-image",
    "https://rohissmapa.farisnasrul542.workers.dev/api/upload-image",
    "https://rohis-sman4pwt.web.id/api/upload-image",
  ];

  const token = getAdminSessionToken();
  const authHeaders: Record<string, string> = token
    ? { Authorization: `Bearer ${token}` }
    : {};

  let lastServerError = "";

  // Retry up to 2 rounds against Worker server endpoints (stores permanently in Cloudflare AUTH_KV)
  for (let attempt = 0; attempt < 2; attempt++) {
    for (const ep of endpoints) {
      try {
        const formData = new FormData();
        formData.append("file", blob, safeName);
        const res = await fetch(ep, {
          method: "POST",
          headers: authHeaders,
          credentials: "include",
          body: formData,
        });
        if (res.ok) {
          const json = await res.json();
          if (json?.ok && typeof json?.url === "string" && json.url) {
            return json.url;
          }
        } else {
          try {
            const errJson = await res.json();
            if (errJson?.error) lastServerError = String(errJson.error);
          } catch {}
        }
      } catch {}
    }
    if (attempt === 0) {
      await new Promise((r) => setTimeout(r, 400));
    }
  }

  throw new Error(
    lastServerError || "Gagal menyimpan foto ke server web. Pastikan sesi login admin aktif."
  );
}
