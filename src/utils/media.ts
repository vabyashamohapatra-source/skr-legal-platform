/**
 * Shared free-tier media upload service (Cloudinary Free, unsigned upload preset).
 * - Requires NO credit card, NO billing account, and NO Firebase Storage.
 * - Uses ONLY public identifiers (cloud name + unsigned upload preset); NO API secret is ever used in the browser.
 * - Shared across BOTH Blog images ('blog') and Video Insights ('video' & 'thumbnail').
 */

export type MediaKind = 'blog' | 'video' | 'thumbnail';

export interface UploadedMediaResult {
  secureUrl: string;
  publicId: string;
  deleteToken?: string;
}

// Public, non-secret unsigned Cloudinary configuration
const CLOUD_NAME = (import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || 'gxuicadb').trim();
const UPLOAD_PRESET = (import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET || 'skr_legal_upload').trim();

export const MAX_VIDEO_BYTES = 100 * 1024 * 1024; // 100 MB (Cloudinary Free max video upload)
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB (Cloudinary Free max image upload)

const ALLOWED_VIDEO_MIMES = new Set(['video/mp4', 'video/quicktime', 'video/webm']);
const ALLOWED_VIDEO_EXTENSIONS = new Set(['mp4', 'mov', 'webm']);
const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp']);

const FOLDER_BY_KIND: Record<MediaKind, string> = {
  blog: 'skr-legal/blog',
  video: 'skr-legal/videos',
  thumbnail: 'skr-legal/video-thumbnails',
};

export function isMediaStorageConfigured(): boolean {
  return Boolean(CLOUD_NAME && UPLOAD_PRESET);
}

export function getFileExtension(fileName: string): string {
  const parts = fileName.toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function validateVideoFile(file: File): string | null {
  const ext = getFileExtension(file.name);
  if (
    !ALLOWED_VIDEO_EXTENSIONS.has(ext) ||
    (file.type && !ALLOWED_VIDEO_MIMES.has(file.type.toLowerCase()))
  ) {
    return 'Please select a supported video format (MP4, MOV, or WebM).';
  }
  if (file.size <= 0) {
    return 'The selected video file appears to be empty.';
  }
  if (file.size > MAX_VIDEO_BYTES) {
    return `This video is ${formatFileSize(file.size)}. Please choose a file up to 100 MB.`;
  }
  return null;
}

export function validateImageFile(file: File, label = 'image'): string | null {
  const ext = getFileExtension(file.name);
  if (
    !ALLOWED_IMAGE_EXTENSIONS.has(ext) ||
    (file.type && !ALLOWED_IMAGE_MIMES.has(file.type.toLowerCase()))
  ) {
    return `Please select a JPG, JPEG, PNG, or WebP file for the ${label}.`;
  }
  if (file.size <= 0) {
    return `The selected ${label} appears to be empty.`;
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return `This ${label} is ${formatFileSize(file.size)}. Cloudinary Free allows images up to 10 MB.`;
  }
  return null;
}

export function isSafeHttpsUrl(url: string): boolean {
  if (!url || typeof url !== 'string') return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Generates an optimized JPEG poster URL automatically from a Cloudinary video URL.
 */
export function buildCloudinaryThumbnailUrl(videoUrl: string): string {
  if (!isSafeHttpsUrl(videoUrl)) return '';
  if (!videoUrl.includes('res.cloudinary.com') || !videoUrl.includes('/video/upload/')) {
    return videoUrl;
  }
  const withTransform = videoUrl.replace(
    '/video/upload/',
    '/video/upload/so_1,f_jpg,q_auto,w_1280,h_720,c_fill/'
  );
  return withTransform.replace(/\.(mp4|mov|webm)(\?.*)?$/i, '.jpg$2');
}

function mapUploadErrorMessage(status: number, rawMessage?: string): string {
  const lower = (rawMessage || '').toLowerCase();

  if (
    status === 429 ||
    lower.includes('quota') ||
    lower.includes('limit') ||
    lower.includes('credit') ||
    lower.includes('exceed')
  ) {
    return 'Free Cloudinary quota reached. Uploads have been stopped safely with no charges. Please remove unused media or try again next cycle.';
  }

  if (lower.includes('file size too large') || status === 413) {
    return 'This file exceeds the free upload size limit (10 MB for images, 100 MB for videos). Please choose a smaller file.';
  }

  if (lower.includes('unsupported') || lower.includes('invalid image') || lower.includes('invalid video')) {
    return 'This file format is not supported. Allowed formats: JPG, JPEG, PNG, WebP images and MP4, MOV, WebM videos.';
  }

  if (lower.includes('upload preset') || lower.includes('cloud name') || status === 401) {
    return 'Could not connect to Cloudinary. Please verify the unsigned upload preset "skr_legal_upload" is enabled.';
  }

  return rawMessage || 'Upload failed. Please check your internet connection and try again.';
}

/**
 * Uploads an image or video directly to Cloudinary Free using an unsigned upload preset
 * with strict pre-upload validation and real-time progress reporting.
 */
export function uploadMediaFile(
  file: Blob,
  kind: MediaKind,
  onProgress?: (percent: number) => void,
  fileName?: string
): Promise<UploadedMediaResult> {
  if (!isMediaStorageConfigured()) {
    return Promise.reject(
      new Error('Cloudinary upload configuration is missing. Uploads have been stopped.')
    );
  }

  if (file instanceof File) {
    const validationError =
      kind === 'video'
        ? validateVideoFile(file)
        : validateImageFile(file, kind === 'thumbnail' ? 'thumbnail' : 'image');
    if (validationError) {
      return Promise.reject(new Error(validationError));
    }
  } else if (file.size <= 0 || file.size > (kind === 'video' ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES)) {
    return Promise.reject(
      new Error(
        kind === 'video'
          ? 'Video file must be under 100 MB.'
          : 'Image file must be under 10 MB.'
      )
    );
  }

  const resourceType = kind === 'video' ? 'video' : 'image';
  const uploadUrl = `https://api.cloudinary.com/v1_1/${encodeURIComponent(CLOUD_NAME)}/${resourceType}/upload`;

  return new Promise<UploadedMediaResult>((resolve, reject) => {
    const formData = new FormData();
    if (fileName) {
      formData.append('file', file, fileName);
    } else {
      formData.append('file', file);
    }
    formData.append('upload_preset', UPLOAD_PRESET);
    formData.append('folder', FOLDER_BY_KIND[kind]);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', uploadUrl);

    xhr.upload.onprogress = (event) => {
      if (onProgress && event.lengthComputable && event.total > 0) {
        const pct = Math.min(99, Math.round((event.loaded / event.total) * 100));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const data = JSON.parse(xhr.responseText) as {
            secure_url?: string;
            public_id?: string;
            delete_token?: string;
          };
          if (!data.secure_url || !data.public_id || !isSafeHttpsUrl(data.secure_url)) {
            reject(new Error('Upload completed, but the returned media link was invalid.'));
            return;
          }
          onProgress?.(100);
          resolve({
            secureUrl: data.secure_url,
            publicId: data.public_id,
            deleteToken: data.delete_token,
          });
        } catch {
          reject(new Error('Could not read the upload response. Please try again.'));
        }
      } else {
        try {
          const errData = JSON.parse(xhr.responseText) as { error?: { message?: string } };
          reject(new Error(mapUploadErrorMessage(xhr.status, errData.error?.message)));
        } catch {
          reject(new Error(mapUploadErrorMessage(xhr.status)));
        }
      }
    };

    xhr.onerror = () => {
      reject(new Error('Network error during upload. Please check your internet connection.'));
    };

    xhr.send(formData);
  });
}

/**
 * Best-effort cleanup using Cloudinary's temporary delete token (valid ~10 min after upload)
 * if saving to Firestore fails right after a fresh upload.
 */
export async function cleanupRecentUpload(deleteToken?: string): Promise<void> {
  if (!deleteToken || !CLOUD_NAME) return;
  try {
    const formData = new FormData();
    formData.append('token', deleteToken);
    await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(CLOUD_NAME)}/delete_by_token`, {
      method: 'POST',
      body: formData,
    });
  } catch {
    // Best-effort only; never block error reporting
  }
}
