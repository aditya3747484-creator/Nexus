import { resolveAuthMediaUrl } from './serverConfig.js';

const STORAGE_KEY = 'nexus_copied_image_v1';
let memoryCopiedImage = null;

function notifyCopied(item) {
  try {
    window.dispatchEvent(new CustomEvent('nexus-image-copied', { detail: item }));
  } catch {
    // Ignore
  }
}

export function getCopiedNexusImage() {
  if (memoryCopiedImage) return memoryCopiedImage;
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.downloadUrl) {
      memoryCopiedImage = parsed;
      return parsed;
    }
  } catch {
    // Ignore
  }
  return null;
}

export function clearCopiedNexusImage() {
  memoryCopiedImage = null;
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
  notifyCopied(null);
}

/**
 * Fetches an authenticated Nexus image (B2 or Nextcloud) and returns a Blob.
 */
export async function fetchNexusImageBlob(item) {
  const url = resolveAuthMediaUrl(item?.downloadUrl || '');
  if (!url) throw new Error('Image URL is missing.');
  const resp = await fetch(url, { credentials: 'include' });
  if (!resp.ok) throw new Error(`Could not load image (${resp.status}).`);
  return await resp.blob();
}

/**
 * Fetches an authenticated Nexus image and returns a File object ready for upload/paste.
 */
export async function fetchNexusImageAsFile(item) {
  const blob = await fetchNexusImageBlob(item);
  const type = item?.mimeType || blob.type || 'image/jpeg';
  const name = item?.name || 'nexus-photo.jpg';
  return new File([blob], name, { type });
}

/**
 * Converts any image blob to PNG (required by most browser ClipboardItem APIs).
 */
async function blobToPng(blob) {
  if (blob.type === 'image/png') return blob;
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
      img.src = objectUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    return await new Promise((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG conversion failed'))), 'image/png');
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Copies an image into the reusable Nexus Image Clipboard AND (best-effort)
 * into the device's system clipboard so it can be pasted into Memories or any other app.
 */
export async function copyNexusImage({ name, mimeType, downloadUrl, source = 'gallery' }) {
  const payload = {
    name: name || 'photo.jpg',
    mimeType: mimeType || 'image/jpeg',
    downloadUrl,
    source,
    copiedAt: Date.now()
  };

  memoryCopiedImage = payload;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
  notifyCopied(payload);

  let systemCopied = false;
  if (typeof navigator !== 'undefined' && navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
    try {
      const blob = await fetchNexusImageBlob(payload);
      const pngBlob = await blobToPng(blob);
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
      systemCopied = true;
    } catch {
      // Fallback gracefully — Nexus internal clipboard is already populated
      systemCopied = false;
    }
  }

  return { ok: true, systemCopied, item: payload };
}
