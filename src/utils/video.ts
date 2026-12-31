import {
  MAX_VIDEO_BYTES,
  MAX_IMAGE_BYTES,
  isSafeHttpsUrl,
  buildCloudinaryThumbnailUrl,
  uploadMediaFile,
  cleanupRecentUpload,
  getFileExtension,
  formatFileSize,
  validateVideoFile,
  validateImageFile,
} from './media';

export {
  MAX_VIDEO_BYTES,
  MAX_IMAGE_BYTES,
  isSafeHttpsUrl,
  buildCloudinaryThumbnailUrl,
  uploadMediaFile,
  cleanupRecentUpload,
  getFileExtension,
  formatFileSize,
  validateVideoFile,
};

export const MAX_THUMBNAIL_BYTES = MAX_IMAGE_BYTES;
export const DEFAULT_VIDEO_THUMBNAIL = 'https://skrlegal.in/profile.jpg';

export type VideoStatus = 'draft' | 'published' | 'unpublished';

export interface VideoInsight {
  id: string;
  title: string;
  slug: string;
  description: string;
  videoUrl: string;
  videoPublicId: string;
  thumbnailUrl: string;
  thumbnailPublicId?: string;
  status: VideoStatus;
  featured: boolean;
  authorId: string;
  createdAt: any;
  updatedAt: any;
  publishedAt?: any;
}

export function slugifyTitle(title: string): string {
  const cleaned = title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);

  return cleaned || `video-${Date.now()}`;
}

export function isValidSlug(slug: string): boolean {
  return slug.length >= 1 && slug.length <= 120 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug);
}

export function validateThumbnailFile(file: File): string | null {
  return validateImageFile(file, 'thumbnail');
}

/**
 * Captures a JPEG preview frame from a local video File inside the browser
 * so the admin sees an instant preview before uploading.
 */
export function captureVideoThumbnailBlob(file: File): Promise<Blob | null> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    const objectUrl = URL.createObjectURL(file);
    let settled = false;

    const cleanup = (blob: Blob | null) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(objectUrl);
      video.removeAttribute('src');
      video.load();
      resolve(blob);
    };

    const timer = window.setTimeout(() => cleanup(null), 6000);

    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;

    video.onloadedmetadata = () => {
      const seekTime =
        Number.isFinite(video.duration) && video.duration > 1 ? Math.min(1, video.duration / 4) : 0;
      try {
        video.currentTime = seekTime;
      } catch {
        window.clearTimeout(timer);
        cleanup(null);
      }
    };

    video.onseeked = () => {
      window.clearTimeout(timer);
      try {
        const width = video.videoWidth || 1280;
        const height = video.videoHeight || 720;
        const maxWidth = 1280;
        const scale = width > maxWidth ? maxWidth / width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          cleanup(null);
          return;
        }
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => cleanup(blob), 'image/jpeg', 0.85);
      } catch {
        cleanup(null);
      }
    };

    video.onerror = () => {
      window.clearTimeout(timer);
      cleanup(null);
    };

    video.src = objectUrl;
  });
}

export function formatVideoDate(timestamp: any): string {
  if (!timestamp) return 'Recently';
  try {
    const date = typeof timestamp.toDate === 'function' ? timestamp.toDate() : new Date(timestamp);
    if (Number.isNaN(date.getTime())) return 'Recently';
    return new Intl.DateTimeFormat('en-IN', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(date);
  } catch {
    return 'Recently';
  }
}
