// =============================================================================
// IMAGE COMPRESSOR ENGINE: High-Efficiency Image Compression for Web
// =============================================================================
// Compresses high-resolution payment receipts, screenshots, and camera photos
// (often 3MB - 10MB) into ultra-lightweight WebP/JPEG files (~15KB - 40KB)
// while keeping receipt text, transaction IDs, timestamps, and amounts razor-sharp.
// =============================================================================

export interface CompressOptions {
  /** Maximum width in pixels (default: 900) */
  maxWidth?: number;
  /** Maximum height in pixels (default: 1200) */
  maxHeight?: number;
  /** Initial compression quality from 0.1 to 1.0 (default: 0.68) */
  initialQuality?: number;
  /** Minimum acceptable compression quality during adaptive pass (default: 0.45) */
  minQuality?: number;
  /** Target max file size in bytes (default: 50 * 1024 = 50KB) */
  targetMaxBytes?: number;
  /** Preferred output format (default: image/webp with image/jpeg fallback) */
  preferredMimeType?: 'image/webp' | 'image/jpeg';
}

export interface CompressedImageResult {
  /** The compressed File object */
  file: File;
  /** The compressed base64 data URL */
  dataUrl: string;
  /** Original file size in bytes */
  originalSize: number;
  /** Compressed file size in bytes */
  compressedSize: number;
  /** Percentage of file size reduced (e.g. 98.4) */
  reductionPercentage: number;
  /** Output image width in pixels */
  width: number;
  /** Output image height in pixels */
  height: number;
  /** Output mime type (e.g. 'image/webp') */
  mimeType: string;
  /** Human-readable original size (e.g. '4.2 MB') */
  formattedOriginalSize: string;
  /** Human-readable compressed size (e.g. '28.5 KB') */
  formattedCompressedSize: string;
  /** Original file name */
  fileName: string;
}

/**
 * Format raw bytes into human-readable string (KB, MB, etc.)
 */
export function formatBytes(bytes: number, decimals: number = 1): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
}

/**
 * Loads an image File into an HTMLImageElement
 */
function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(new Error(`Failed to load image: ${file.name}`));
    };
    img.src = url;
  });
}

/**
 * Checks if browser canvas supports WebP export
 */
function isWebPSupported(): boolean {
  if (typeof document === 'undefined') return false;
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  return canvas.toDataURL('image/webp').indexOf('image/webp') === 5;
}

/**
 * Core image compressor:
 * 1. Rescales proportionally to fit within maxWidth and maxHeight.
 * 2. Uses bicubic-quality canvas rendering.
 * 3. Compresses to WebP (or JPEG fallback).
 * 4. Runs an adaptive secondary pass if needed to hit targetMaxBytes.
 */
export async function compressPaymentProof(
  file: File,
  options: CompressOptions = {}
): Promise<CompressedImageResult> {
  const {
    maxWidth = 900,
    maxHeight = 1200,
    initialQuality = 0.68,
    minQuality = 0.45,
    targetMaxBytes = 50 * 1024, // 50 KB
    preferredMimeType = isWebPSupported() ? 'image/webp' : 'image/jpeg',
  } = options;

  const originalSize = file.size;
  const img = await loadImage(file);

  // Calculate proportional dimensions
  let targetWidth = img.naturalWidth || img.width;
  let targetHeight = img.naturalHeight || img.height;

  if (targetWidth > maxWidth || targetHeight > maxHeight) {
    const widthRatio = maxWidth / targetWidth;
    const heightRatio = maxHeight / targetHeight;
    const bestRatio = Math.min(widthRatio, heightRatio);
    targetWidth = Math.round(targetWidth * bestRatio);
    targetHeight = Math.round(targetHeight * bestRatio);
  }

  // Draw to off-screen canvas with high quality smoothing
  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d', { alpha: false });

  if (!ctx) {
    throw new Error('Canvas 2D context is not available.');
  }

  // Draw pure white background in case of transparent png receipts
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetWidth, targetHeight);

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  // First pass compression
  let quality = initialQuality;
  let mimeType = preferredMimeType;
  let dataUrl = canvas.toDataURL(mimeType, quality);

  // If mimeType fell back to png (older browser), use image/jpeg
  if (!dataUrl.startsWith(`data:${mimeType}`)) {
    mimeType = 'image/jpeg';
    dataUrl = canvas.toDataURL(mimeType, quality);
  }

  // Convert dataUrl to blob to check byte length
  let blob = await (await fetch(dataUrl)).blob();

  // Adaptive pass if size exceeds targetMaxBytes
  if (blob.size > targetMaxBytes && quality > minQuality) {
    // Step-down quality to hit smallest possible size
    const qualityStep = (quality - minQuality) / 3;
    while (blob.size > targetMaxBytes && quality > minQuality) {
      quality = Math.max(minQuality, quality - qualityStep);
      dataUrl = canvas.toDataURL(mimeType, quality);
      blob = await (await fetch(dataUrl)).blob();
    }
  }

  const compressedSize = blob.size;
  const reductionPercentage = originalSize > 0
    ? Math.max(0, parseFloat((((originalSize - compressedSize) / originalSize) * 100).toFixed(1)))
    : 0;

  // Generate safe filename with appropriate extension
  const baseName = file.name.substring(0, file.name.lastIndexOf('.')) || 'payment_proof';
  const ext = mimeType === 'image/webp' ? 'webp' : 'jpg';
  const compressedFileName = `${baseName}_compressed.${ext}`;

  const compressedFile = new File([blob], compressedFileName, {
    type: mimeType,
    lastModified: Date.now(),
  });

  return {
    file: compressedFile,
    dataUrl,
    originalSize,
    compressedSize,
    reductionPercentage,
    width: targetWidth,
    height: targetHeight,
    mimeType,
    formattedOriginalSize: formatBytes(originalSize),
    formattedCompressedSize: formatBytes(compressedSize),
    fileName: compressedFileName,
  };
}
