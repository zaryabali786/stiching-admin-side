export interface ImageUpload {
  name: string;
  dataUrl: string;
}

const MAX_DIMENSION = 1200;
const JPEG_QUALITY = 0.82;
/** Every photo is brought down to about this size before it is uploaded (KB, not MB). */
export const TARGET_BYTES = 300 * 1024;

function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the file.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('This file is not a readable image.'));
    img.src = src;
  });
}

/** A picture decoded no larger than needed, and a way to free it. */
export interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
}

/**
 * Opens a picked photo WITHOUT first reading it into a base64 string and WITHOUT decoding it at full size: a 12 MP phone photo
 * is ~48 MB once decoded, and that (several times in a row) made the Android WebView run out of memory, so the app went blank or
 * closed. createImageBitmap decodes straight to the smaller size; browsers without that fall back to an object URL (still no base64).
 */
export async function decodeImage(file: Blob, maxDimension: number): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      // width only: the height follows the photo's shape. The photo is also turned upright, as the camera recorded it.
      const bmp = await createImageBitmap(file, { resizeWidth: maxDimension, resizeQuality: 'medium', imageOrientation: 'from-image' } as ImageBitmapOptions);
      // a browser that ignores the resize options hands back the full size: the caller scales it when drawing
      return { source: bmp, width: bmp.width, height: bmp.height, release: () => bmp.close() };
    } catch {
      /* not supported for this file or browser: use the picture element below */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('This file is not a readable image.'));
      el.src = url;
    });
    return { source: img, width: img.naturalWidth || 1, height: img.naturalHeight || 1, release: () => { img.src = ''; URL.revokeObjectURL(url); } };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

const dataUrlBytes = (dataUrl: string): number => Math.floor(((dataUrl.length - dataUrl.indexOf(',') - 1) * 3) / 4);

function drawJpeg(img: DecodedImage, maxDimension: number, quality: number): string | null {
  const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#ffffff'; // flatten transparent PNGs
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img.source, 0, 0, canvas.width, canvas.height);
  const out = canvas.toDataURL('image/jpeg', quality);
  canvas.width = 0; // hand the pixel memory back now, not whenever the garbage collector runs
  canvas.height = 0;
  return out;
}

/**
 * Draw a decoded picture as a JPEG data URL that is at most `targetBytes` (a few hundred KB, never megabytes):
 * lower the quality step by step, then shrink the picture, until it fits. A picture that cannot get that small
 * (very detailed) is sent at the smallest size tried, which is still far below the original.
 */
export function encodeJpeg(img: DecodedImage, maxDimension: number, quality: number, targetBytes = TARGET_BYTES): string | null {
  let dim = maxDimension;
  let best: string | null = null;
  for (let round = 0; round < 6; round++) {
    for (const q of [quality, quality - 0.12, quality - 0.24]) {
      const out = drawJpeg(img, dim, Math.max(0.4, q));
      if (!out) return best;
      best = out;
      if (dataUrlBytes(out) <= targetBytes) return out;
    }
    dim = Math.round(dim * 0.8);
    if (dim < 640) break;
  }
  return best;
}

/**
 * Reads an image file and always re-encodes it on a canvas: longest edge capped at 1200px,
 * JPEG 0.85, so catalogue pictures stay small and uniform.
 */
export async function compressImage(file: File, maxDimension = MAX_DIMENSION): Promise<ImageUpload> {
  if (!file.type.startsWith('image/')) throw new Error(`${file.name} is not an image.`);
  const baseName = file.name.replace(/\.[^.]+$/, '') || 'photo';
  const img = await decodeImage(file, maxDimension);
  try {
    const dataUrl = encodeJpeg(img, maxDimension, JPEG_QUALITY);
    if (!dataUrl) throw new Error('Could not process this image on this device.');
    return { name: `${baseName}.jpg`, dataUrl };
  } finally {
    img.release();
  }
}

const ICON_MAX_DIMENSION = 640;
const SVG_MAX_BYTES = 600 * 1024;

/**
 * An icon / illustration for a card: unlike a photo it is not flattened onto white. A PNG, WebP or GIF keeps its transparent
 * background (re-encoded as PNG, longest edge 640px); a JPG stays a JPG; an SVG is sent untouched (the server checks it is a plain drawing).
 */
export async function prepareIcon(file: File): Promise<ImageUpload> {
  const isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
  if (isSvg) {
    if (file.size > SVG_MAX_BYTES) throw new Error('This SVG is too big. Keep it under 600 KB.');
    const text = await file.text();
    const dataUrl = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(text)));
    return { name: file.name, dataUrl };
  }
  if (!file.type.startsWith('image/')) throw new Error(`${file.name} is not a picture.`);
  const original = await readAsDataUrl(file);
  const img = await loadImage(original);
  const scale = Math.min(1, ICON_MAX_DIMENSION / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not process this picture in your browser.');
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const baseName = file.name.replace(/\.[^.]+$/, '') || 'icon';
  const jpeg = file.type === 'image/jpeg';
  return { name: `${baseName}.${jpeg ? 'jpg' : 'png'}`, dataUrl: canvas.toDataURL(jpeg ? 'image/jpeg' : 'image/png', 0.9) };
}
