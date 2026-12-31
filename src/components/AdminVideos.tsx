import React, { useState, useEffect, useRef } from 'react';
import {
  collection,
  doc,
  getDoc,
  updateDoc,
  writeBatch,
  serverTimestamp,
} from 'firebase/firestore';
import {
  Plus,
  Edit2,
  Trash2,
  Star,
  Upload,
  Film,
  Image as ImageIcon,
  X,
  ArrowLeft,
  Send,
  Bookmark,
  EyeOff,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { db, OperationType, handleFirestoreError } from '../firebase';
import {
  VideoInsight,
  VideoStatus,
  DEFAULT_VIDEO_THUMBNAIL,
  slugifyTitle,
  validateVideoFile,
  validateThumbnailFile,
  formatFileSize,
  formatVideoDate,
  buildCloudinaryThumbnailUrl,
  captureVideoThumbnailBlob,
  uploadMediaFile,
  cleanupRecentUpload,
  isSafeHttpsUrl,
} from '../utils/video';

interface AdminVideosProps {
  user: any;
  videos: VideoInsight[];
  startInCreateMode?: boolean;
  onCreateModeHandled?: () => void;
}

const STATUS_BADGE: Record<VideoStatus, { label: string; className: string }> = {
  published: {
    label: 'Published',
    className: 'bg-emerald-950/60 text-emerald-400 border-emerald-800/40',
  },
  draft: {
    label: 'Draft',
    className: 'bg-amber-950/60 text-amber-400 border-amber-800/40',
  },
  unpublished: {
    label: 'Unpublished',
    className: 'bg-slate-800/70 text-gray-300 border-white/15',
  },
};

export default function AdminVideos({
  user,
  videos,
  startInCreateMode = false,
  onCreateModeHandled,
}: AdminVideosProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [editingVideo, setEditingVideo] = useState<VideoInsight | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [featured, setFeatured] = useState(false);

  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState('');

  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null);
  const [autoThumbBlob, setAutoThumbBlob] = useState<Blob | null>(null);
  const [thumbnailPreviewUrl, setThumbnailPreviewUrl] = useState('');
  const [usingCustomThumb, setUsingCustomThumb] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [uploadStage, setUploadStage] = useState('');
  const [uploadProgress, setUploadProgress] = useState(0);

  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<VideoInsight | null>(null);
  const [deleting, setDeleting] = useState(false);

  const videoInputRef = useRef<HTMLInputElement>(null);
  const thumbInputRef = useRef<HTMLInputElement>(null);
  const localVideoObjectUrl = useRef<string | null>(null);
  const localThumbObjectUrl = useRef<string | null>(null);

  const revokeLocalUrls = () => {
    if (localVideoObjectUrl.current) {
      URL.revokeObjectURL(localVideoObjectUrl.current);
      localVideoObjectUrl.current = null;
    }
    if (localThumbObjectUrl.current) {
      URL.revokeObjectURL(localThumbObjectUrl.current);
      localThumbObjectUrl.current = null;
    }
  };

  useEffect(() => {
    return () => {
      revokeLocalUrls();
    };
  }, []);

  const resetForm = () => {
    revokeLocalUrls();
    setEditingVideo(null);
    setTitle('');
    setDescription('');
    setFeatured(false);
    setVideoFile(null);
    setVideoPreviewUrl('');
    setThumbnailFile(null);
    setAutoThumbBlob(null);
    setThumbnailPreviewUrl('');
    setUsingCustomThumb(false);
    setUploadStage('');
    setUploadProgress(0);
    setError('');
  };

  const openCreateForm = () => {
    resetForm();
    setSuccessMessage('');
    setIsEditing(true);
  };

  const openEditForm = (video: VideoInsight) => {
    resetForm();
    setSuccessMessage('');
    setEditingVideo(video);
    setTitle(video.title);
    setDescription(video.description || '');
    setFeatured(Boolean(video.featured));
    setVideoPreviewUrl(video.videoUrl);
    setThumbnailPreviewUrl(video.thumbnailUrl);
    setUsingCustomThumb(Boolean(video.thumbnailPublicId));
    setIsEditing(true);
  };

  useEffect(() => {
    if (startInCreateMode) {
      openCreateForm();
      onCreateModeHandled?.();
    }
  }, [startInCreateMode]);

  const handleVideoSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    setError('');
    const file = event.target.files?.[0];
    if (!file) return;

    const validationError = validateVideoFile(file);
    if (validationError) {
      setError(validationError);
      event.target.value = '';
      return;
    }

    if (localVideoObjectUrl.current) {
      URL.revokeObjectURL(localVideoObjectUrl.current);
    }

    const previewUrl = URL.createObjectURL(file);
    localVideoObjectUrl.current = previewUrl;
    setVideoFile(file);
    setVideoPreviewUrl(previewUrl);

    // Automatically capture a thumbnail frame preview if no custom thumbnail was chosen
    if (!thumbnailFile && !editingVideo?.thumbnailPublicId) {
      const captured = await captureVideoThumbnailBlob(file);
      if (captured) {
        if (localThumbObjectUrl.current) {
          URL.revokeObjectURL(localThumbObjectUrl.current);
        }
        const thumbUrl = URL.createObjectURL(captured);
        localThumbObjectUrl.current = thumbUrl;
        setAutoThumbBlob(captured);
        setThumbnailPreviewUrl(thumbUrl);
        setUsingCustomThumb(false);
      }
    }
  };

  const handleThumbnailSelected = (event: React.ChangeEvent<HTMLInputElement>) => {
    setError('');
    const file = event.target.files?.[0];
    if (!file) return;

    const validationError = validateThumbnailFile(file);
    if (validationError) {
      setError(validationError);
      event.target.value = '';
      return;
    }

    if (localThumbObjectUrl.current) {
      URL.revokeObjectURL(localThumbObjectUrl.current);
    }

    const previewUrl = URL.createObjectURL(file);
    localThumbObjectUrl.current = previewUrl;
    setThumbnailFile(file);
    setThumbnailPreviewUrl(previewUrl);
    setUsingCustomThumb(true);
  };

  const handleClearCustomThumbnail = () => {
    setThumbnailFile(null);
    setUsingCustomThumb(false);
    if (thumbInputRef.current) thumbInputRef.current.value = '';

    if (localThumbObjectUrl.current) {
      URL.revokeObjectURL(localThumbObjectUrl.current);
      localThumbObjectUrl.current = null;
    }

    if (autoThumbBlob) {
      const thumbUrl = URL.createObjectURL(autoThumbBlob);
      localThumbObjectUrl.current = thumbUrl;
      setThumbnailPreviewUrl(thumbUrl);
    } else if (editingVideo?.videoUrl) {
      setThumbnailPreviewUrl(
        buildCloudinaryThumbnailUrl(editingVideo.videoUrl) || DEFAULT_VIDEO_THUMBNAIL
      );
    } else {
      setThumbnailPreviewUrl('');
    }
  };

  const findUniqueSlug = async (baseTitle: string, currentVideoId?: string): Promise<string> => {
    const base = slugifyTitle(baseTitle);
    let candidate = base;
    let counter = 2;

    while (counter <= 20) {
      const slugRef = doc(db, 'videoSlugs', candidate);
      const snap = await getDoc(slugRef);
      if (!snap.exists() || snap.data()?.videoId === currentVideoId) {
        return candidate;
      }
      const suffix = `-${counter}`;
      candidate = `${base.slice(0, 120 - suffix.length)}${suffix}`;
      counter += 1;
    }

    return `${base.slice(0, 100)}-${Date.now()}`;
  };

  const handleSave = async (targetStatus: VideoStatus) => {
    setError('');
    setSuccessMessage('');

    const trimmedTitle = title.trim();
    const trimmedDesc = description.trim();

    if (!trimmedTitle) {
      setError('Please enter a video title.');
      return;
    }

    if (trimmedTitle.length > 200) {
      setError('Video title must be 200 characters or fewer.');
      return;
    }

    if (trimmedDesc.length > 3000) {
      setError('Video description must be 3,000 characters or fewer.');
      return;
    }

    if (!editingVideo && !videoFile) {
      setError('Please choose a video file to upload.');
      return;
    }

    setUploading(true);
    setUploadProgress(0);

    let nextVideoUrl = editingVideo?.videoUrl || '';
    let nextVideoPublicId = editingVideo?.videoPublicId || '';
    let nextThumbUrl = editingVideo?.thumbnailUrl || '';
    let nextThumbPublicId = editingVideo?.thumbnailPublicId || '';

    let uploadedVideoToken: string | undefined;
    let uploadedThumbToken: string | undefined;

    try {
      // 1. Upload video file directly to Cloudinary Free if newly selected
      if (videoFile) {
        setUploadStage('Uploading video...');
        const uploadedVideo = await uploadMediaFile(
          videoFile,
          'video',
          (pct) => setUploadProgress(pct),
          videoFile.name
        );
        nextVideoUrl = uploadedVideo.secureUrl;
        nextVideoPublicId = uploadedVideo.publicId;
        uploadedVideoToken = uploadedVideo.deleteToken;
      }

      // 2. Upload custom thumbnail, or auto-generate poster directly from Cloudinary video URL
      if (thumbnailFile) {
        setUploadStage('Uploading thumbnail...');
        setUploadProgress(0);
        const uploadedThumb = await uploadMediaFile(
          thumbnailFile,
          'thumbnail',
          (pct) => setUploadProgress(pct),
          thumbnailFile.name
        );
        nextThumbUrl = uploadedThumb.secureUrl;
        nextThumbPublicId = uploadedThumb.publicId;
        uploadedThumbToken = uploadedThumb.deleteToken;
      } else if (!usingCustomThumb) {
        nextThumbUrl = buildCloudinaryThumbnailUrl(nextVideoUrl) || DEFAULT_VIDEO_THUMBNAIL;
        nextThumbPublicId = '';
      }

      setUploadStage('Saving video details...');
      setUploadProgress(100);

      const batch = writeBatch(db);

      if (editingVideo) {
        const videoRef = doc(db, 'videos', editingVideo.id);
        const keepSlug = editingVideo.slug;
        const payload: Record<string, any> = {
          title: trimmedTitle,
          slug: keepSlug,
          description: trimmedDesc,
          videoUrl: nextVideoUrl,
          videoPublicId: nextVideoPublicId,
          thumbnailUrl: nextThumbUrl,
          thumbnailPublicId: nextThumbPublicId,
          status: targetStatus,
          featured,
          updatedAt: serverTimestamp(),
        };

        if (targetStatus === 'published' && !editingVideo.publishedAt) {
          payload.publishedAt = serverTimestamp();
        } else if (editingVideo.publishedAt) {
          payload.publishedAt = editingVideo.publishedAt;
        }

        batch.update(videoRef, payload);
        try {
          await batch.commit();
        } catch (err) {
          await cleanupRecentUpload(uploadedVideoToken);
          await cleanupRecentUpload(uploadedThumbToken);
          handleFirestoreError(err, OperationType.UPDATE, `videos/${editingVideo.id}`);
        }
      } else {
        const newVideoRef = doc(collection(db, 'videos'));
        const uniqueSlug = await findUniqueSlug(trimmedTitle);
        const slugRef = doc(db, 'videoSlugs', uniqueSlug);

        const payload: Record<string, any> = {
          title: trimmedTitle,
          slug: uniqueSlug,
          description: trimmedDesc,
          videoUrl: nextVideoUrl,
          videoPublicId: nextVideoPublicId,
          thumbnailUrl: nextThumbUrl,
          thumbnailPublicId: nextThumbPublicId,
          status: targetStatus,
          featured,
          authorId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };

        if (targetStatus === 'published') {
          payload.publishedAt = serverTimestamp();
        }

        batch.set(newVideoRef, payload);
        batch.set(slugRef, { videoId: newVideoRef.id });

        try {
          await batch.commit();
        } catch (err) {
          await cleanupRecentUpload(uploadedVideoToken);
          await cleanupRecentUpload(uploadedThumbToken);
          handleFirestoreError(err, OperationType.CREATE, 'videos');
        }
      }

      resetForm();
      setIsEditing(false);
      setSuccessMessage(
        targetStatus === 'published'
          ? 'Video published! It is now live on Learnings.'
          : targetStatus === 'unpublished'
            ? 'Video unpublished and hidden from the public website.'
            : 'Video saved as a draft.'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save the video. Please try again.';
      setError(msg);
    } finally {
      setUploading(false);
      setUploadStage('');
      setUploadProgress(0);
    }
  };

  const handleToggleStatus = async (video: VideoInsight) => {
    setError('');
    setSuccessMessage('');
    setBusyId(video.id);

    const nextStatus: VideoStatus = video.status === 'published' ? 'unpublished' : 'published';
    const updatePayload: Record<string, any> = {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    };
    if (nextStatus === 'published' && !video.publishedAt) {
      updatePayload.publishedAt = serverTimestamp();
    }

    try {
      await updateDoc(doc(db, 'videos', video.id), updatePayload);
      setSuccessMessage(
        nextStatus === 'published'
          ? `"${video.title}" is now published.`
          : `"${video.title}" has been unpublished and hidden from public view.`
      );
    } catch (err) {
      setError('Could not update publication status. Please try again.');
      handleFirestoreError(err, OperationType.UPDATE, `videos/${video.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleFeatured = async (video: VideoInsight) => {
    setError('');
    setSuccessMessage('');
    setBusyId(video.id);

    const nextFeatured = !video.featured;
    try {
      await updateDoc(doc(db, 'videos', video.id), {
        featured: nextFeatured,
        updatedAt: serverTimestamp(),
      });
      setSuccessMessage(
        nextFeatured
          ? `"${video.title}" is now marked as Featured.`
          : `"${video.title}" was removed from Featured.`
      );
    } catch (err) {
      setError('Could not update featured status. Please try again.');
      handleFirestoreError(err, OperationType.UPDATE, `videos/${video.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setError('');
    setSuccessMessage('');
    setDeleting(true);

    try {
      // Remove Firestore video document and slug lock atomically so it disappears from the website immediately
      const batch = writeBatch(db);
      batch.delete(doc(db, 'videos', deleteTarget.id));
      batch.delete(doc(db, 'videoSlugs', deleteTarget.slug));

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `videos/${deleteTarget.id}`);
      }

      setSuccessMessage(`"${deleteTarget.title}" has been removed from your website.`);
      setDeleteTarget(null);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Could not delete the video. Please try again.';
      setError(msg);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Alerts */}
      {error && (
        <div className="bg-red-900/20 border border-red-500/50 text-red-300 p-4 flex items-start justify-between gap-3 rounded-sm">
          <div className="flex items-start gap-2.5 text-sm">
            <AlertCircle size={18} className="shrink-0 mt-0.5 text-red-400" />
            <p>{error}</p>
          </div>
          <button type="button" onClick={() => setError('')} aria-label="Dismiss error">
            <X size={16} />
          </button>
        </div>
      )}

      {successMessage && (
        <div className="bg-emerald-950/40 border border-emerald-500/50 text-emerald-300 p-4 flex items-start justify-between gap-3 rounded-sm">
          <div className="flex items-start gap-2.5 text-sm">
            <CheckCircle2 size={18} className="shrink-0 mt-0.5 text-emerald-400" />
            <p>{successMessage}</p>
          </div>
          <button type="button" onClick={() => setSuccessMessage('')} aria-label="Dismiss message">
            <X size={16} />
          </button>
        </div>
      )}

      {/* Upload / Edit Form */}
      {isEditing ? (
        <div className="bg-[#0a1142] border border-white/10 p-6 md:p-8 rounded-sm">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pb-6 border-b border-white/10 mb-6">
            <div>
              <button
                type="button"
                disabled={uploading}
                onClick={() => {
                  resetForm();
                  setIsEditing(false);
                }}
                className="flex items-center text-xs uppercase tracking-widest text-gray-400 hover:text-[#d4af37] transition-colors mb-2 disabled:opacity-50"
              >
                <ArrowLeft size={14} className="mr-1" /> Back to all videos
              </button>
              <h2 className="font-serif text-2xl">
                {editingVideo ? 'Edit Video' : 'Add New Video'}
              </h2>
            </div>

            {editingVideo && (
              <span
                className={`inline-flex items-center px-3 py-1 rounded text-xs font-medium border ${STATUS_BADGE[editingVideo.status].className}`}
              >
                {STATUS_BADGE[editingVideo.status].label}
              </span>
            )}
          </div>

          <div className="space-y-7">
            {/* Step 1: Choose Video */}
            <div>
              <label className="text-xs uppercase tracking-widest text-gray-300 block mb-2 font-medium">
                1. Video File {!editingVideo && <span className="text-[#d4af37]">*</span>}
              </label>
              <p className="text-xs text-gray-400 font-light mb-3">
                Upload a video directly from your phone or computer (MP4, MOV, or WebM, up to 100 MB).
              </p>

              <input
                ref={videoInputRef}
                type="file"
                accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
                onChange={handleVideoSelected}
                className="hidden"
              />

              <div className="bg-[#050a30] border border-dashed border-white/20 p-5 md:p-6 rounded-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-full bg-[#0a1142] border border-[#d4af37]/30 flex items-center justify-center text-[#d4af37] shrink-0">
                    <Film size={20} />
                  </div>
                  <div className="min-w-0">
                    {videoFile ? (
                      <>
                        <p className="text-sm text-white font-medium truncate">{videoFile.name}</p>
                        <p className="text-xs text-gray-400">{formatFileSize(videoFile.size)} • Ready to upload</p>
                      </>
                    ) : editingVideo ? (
                      <>
                        <p className="text-sm text-white font-medium">Current video attached</p>
                        <p className="text-xs text-gray-400">
                          Choose a new file only if you want to replace it.
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="text-sm text-gray-200">No video selected yet</p>
                        <p className="text-xs text-gray-500">Recommended length: 1–5 minutes</p>
                      </>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => videoInputRef.current?.click()}
                  className="inline-flex items-center justify-center px-5 py-2.5 bg-white/10 hover:bg-white/15 border border-white/20 text-white text-xs uppercase tracking-widest font-medium transition-colors rounded shrink-0 disabled:opacity-50"
                >
                  <Upload size={14} className="mr-2 text-[#d4af37]" />
                  {videoFile || editingVideo ? 'Change Video' : 'Choose Video'}
                </button>
              </div>

              {/* Video Preview before publishing */}
              {videoPreviewUrl && (
                <div className="mt-4 bg-[#020518] border border-white/10 overflow-hidden rounded-sm">
                  <video
                    src={videoPreviewUrl}
                    controls
                    playsInline
                    preload="metadata"
                    poster={thumbnailPreviewUrl || undefined}
                    className="w-full max-h-[360px] bg-black"
                  />
                </div>
              )}
            </div>

            {/* Step 2: Video Title */}
            <div>
              <label
                htmlFor="video-title"
                className="text-xs uppercase tracking-widest text-gray-300 block mb-2 font-medium"
              >
                2. Video Title <span className="text-[#d4af37]">*</span>
              </label>
              <input
                id="video-title"
                type="text"
                maxLength={200}
                disabled={uploading}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Understanding Bail Rights in Criminal Cases"
                className="w-full bg-[#050a30] border border-white/10 px-4 py-3 focus:outline-none focus:border-[#d4af37] transition-colors text-white text-lg font-serif rounded-sm disabled:opacity-60"
              />
            </div>

            {/* Step 3: Short Description */}
            <div>
              <label
                htmlFor="video-description"
                className="text-xs uppercase tracking-widest text-gray-300 block mb-2 font-medium"
              >
                3. Short Description
              </label>
              <textarea
                id="video-description"
                rows={4}
                maxLength={3000}
                disabled={uploading}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Briefly explain what this video covers..."
                className="w-full bg-[#050a30] border border-white/10 px-4 py-3 focus:outline-none focus:border-[#d4af37] transition-colors text-white text-sm font-light leading-relaxed rounded-sm disabled:opacity-60"
              />
            </div>

            {/* Step 4: Thumbnail (Automatic or Custom) */}
            <div>
              <label className="text-xs uppercase tracking-widest text-gray-300 block mb-2 font-medium">
                4. Thumbnail Image (Optional)
              </label>
              <p className="text-xs text-gray-400 font-light mb-3">
                A cover image is created automatically from your video, or you can upload your own JPG, PNG, or WebP image.
              </p>

              <input
                ref={thumbInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                onChange={handleThumbnailSelected}
                className="hidden"
              />

              <div className="flex flex-col sm:flex-row gap-5 items-start">
                <div className="w-full sm:w-56 aspect-video bg-[#050a30] border border-white/10 overflow-hidden rounded-sm flex items-center justify-center shrink-0">
                  {thumbnailPreviewUrl ? (
                    <img
                      src={thumbnailPreviewUrl}
                      alt="Thumbnail preview"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="text-center text-gray-500 px-3">
                      <ImageIcon size={24} className="mx-auto mb-1.5" />
                      <p className="text-[11px]">Automatic preview</p>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => thumbInputRef.current?.click()}
                    className="inline-flex items-center px-4 py-2.5 bg-white/10 hover:bg-white/15 border border-white/20 text-white text-xs uppercase tracking-widest font-medium transition-colors rounded disabled:opacity-50"
                  >
                    <ImageIcon size={14} className="mr-2 text-[#d4af37]" />
                    {usingCustomThumb ? 'Replace Thumbnail' : 'Upload Custom Thumbnail'}
                  </button>

                  {usingCustomThumb && (
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={handleClearCustomThumbnail}
                      className="inline-flex items-center px-4 py-2.5 border border-white/15 hover:border-white/40 text-gray-300 hover:text-white text-xs uppercase tracking-widest font-medium transition-colors rounded disabled:opacity-50"
                    >
                      Use Automatic Thumbnail
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Step 5: Featured */}
            <label className="flex items-start gap-3 bg-[#050a30] border border-white/10 p-4 rounded-sm cursor-pointer">
              <input
                type="checkbox"
                checked={featured}
                disabled={uploading}
                onChange={(e) => setFeatured(e.target.checked)}
                className="mt-1 h-4 w-4 accent-[#d4af37]"
              />
              <div>
                <p className="text-sm text-white font-medium flex items-center gap-1.5">
                  <Star size={14} className="text-[#d4af37]" fill={featured ? '#d4af37' : 'none'} />
                  Feature this video
                </p>
                <p className="text-xs text-gray-400 font-light mt-0.5">
                  Highlights this video at the top of the Learnings page when published.
                </p>
              </div>
            </label>

            {/* Upload Progress Bar */}
            {uploading && (
              <div className="bg-[#050a30] border border-[#d4af37]/40 p-4 rounded-sm space-y-2">
                <div className="flex justify-between text-xs">
                  <span className="text-[#d4af37] font-medium">{uploadStage || 'Uploading...'}</span>
                  <span className="text-gray-300">{uploadProgress}%</span>
                </div>
                <div className="w-full h-2 bg-white/10 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#d4af37] transition-all duration-200"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
                <p className="text-[11px] text-gray-400">
                  Please keep this page open until the upload finishes.
                </p>
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center justify-end gap-3 pt-6 border-t border-white/10">
              <button
                type="button"
                disabled={uploading}
                onClick={() => {
                  resetForm();
                  setIsEditing(false);
                }}
                className="px-5 py-2.5 border border-white/20 hover:border-white transition-colors uppercase tracking-widest text-xs font-bold rounded disabled:opacity-50"
              >
                Cancel
              </button>

              {editingVideo?.status === 'published' && (
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => handleSave('unpublished')}
                  className="inline-flex items-center px-5 py-2.5 bg-white/10 hover:bg-white/15 border border-white/20 text-white uppercase tracking-widest text-xs font-bold rounded disabled:opacity-50"
                >
                  <EyeOff size={14} className="mr-2" /> Unpublish
                </button>
              )}

              <button
                type="button"
                disabled={uploading}
                onClick={() => handleSave('draft')}
                className="inline-flex items-center px-5 py-2.5 bg-white/10 hover:bg-white/15 border border-white/20 text-white uppercase tracking-widest text-xs font-bold rounded disabled:opacity-50"
              >
                <Bookmark size={14} className="mr-2" /> Save as Draft
              </button>

              <button
                type="button"
                disabled={uploading}
                onClick={() => handleSave('published')}
                className="inline-flex items-center px-7 py-2.5 bg-[#d4af37] hover:bg-white text-[#050a30] uppercase tracking-widest text-xs font-bold transition-colors rounded disabled:opacity-50"
              >
                <Send size={14} className="mr-2" />
                {uploading ? 'Uploading...' : 'Publish'}
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* Video Library List */
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-serif text-2xl">Manage Videos</h2>
              <p className="text-sm text-gray-400 font-light">
                Upload and manage videos for your separate Learnings page.
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateForm}
              className="inline-flex items-center justify-center px-6 py-3 bg-[#d4af37] text-[#050a30] uppercase tracking-widest text-xs font-bold hover:bg-white transition-colors rounded-sm shrink-0"
            >
              <Plus size={16} className="mr-2" /> Add New Video
            </button>
          </div>

          <div className="bg-[#0a1142] border border-white/5 overflow-hidden rounded-sm">
            {videos.length === 0 ? (
              <div className="p-14 text-center text-gray-400 font-light">
                <Film size={36} className="mx-auto text-gray-500 mb-3" />
                <p className="text-lg font-serif mb-2 text-white">No videos uploaded yet</p>
                <p className="text-sm text-gray-400 mb-6">
                  Upload your first video briefing from your phone or computer.
                </p>
                <button
                  type="button"
                  onClick={openCreateForm}
                  className="inline-flex items-center px-6 py-3 bg-[#d4af37] text-[#050a30] uppercase tracking-widest text-xs font-bold hover:bg-white transition-colors rounded-sm"
                >
                  <Plus size={16} className="mr-2" /> Add New Video
                </button>
              </div>
            ) : (
              <>
                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-white/10 text-xs uppercase tracking-widest text-gray-400 bg-white/5">
                        <th className="p-5 font-medium">Video</th>
                        <th className="p-5 font-medium">Date</th>
                        <th className="p-5 font-medium">Status</th>
                        <th className="p-5 font-medium">Featured</th>
                        <th className="p-5 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {videos.map((video) => {
                        const badge = STATUS_BADGE[video.status] || STATUS_BADGE.draft;
                        const isBusy = busyId === video.id;
                        return (
                          <tr
                            key={video.id}
                            className="border-b border-white/5 hover:bg-white/5 transition-colors"
                          >
                            <td className="p-5">
                              <div className="flex items-center gap-4">
                                <div className="w-24 aspect-video bg-[#020518] border border-white/10 overflow-hidden shrink-0">
                                  {isSafeHttpsUrl(video.thumbnailUrl) ? (
                                    <img
                                      src={video.thumbnailUrl}
                                      alt={video.title}
                                      loading="lazy"
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    <div className="w-full h-full flex items-center justify-center text-gray-500">
                                      <Film size={18} />
                                    </div>
                                  )}
                                </div>
                                <div className="min-w-0 max-w-xs">
                                  <p className="font-serif text-base text-white truncate">
                                    {video.title}
                                  </p>
                                  {video.status === 'published' && (
                                    <a
                                      href={`/video-insights/${video.slug}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center text-[11px] text-[#d4af37] hover:underline mt-1"
                                    >
                                      View page <ExternalLink size={11} className="ml-1" />
                                    </a>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td className="p-5 text-sm text-gray-400 font-light whitespace-nowrap">
                              {formatVideoDate(video.createdAt)}
                            </td>
                            <td className="p-5 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center px-2.5 py-0.5 rounded text-xs font-medium border ${badge.className}`}
                              >
                                {badge.label}
                              </span>
                            </td>
                            <td className="p-5 whitespace-nowrap">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleToggleFeatured(video)}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded border text-xs transition-colors disabled:opacity-50 ${
                                  video.featured
                                    ? 'bg-[#d4af37]/15 border-[#d4af37]/50 text-[#d4af37]'
                                    : 'bg-white/5 border-white/10 text-gray-400 hover:text-white'
                                }`}
                                title={video.featured ? 'Remove from Featured' : 'Mark as Featured'}
                              >
                                <Star
                                  size={13}
                                  fill={video.featured ? '#d4af37' : 'none'}
                                />
                                {video.featured ? 'Featured' : 'Set Featured'}
                              </button>
                            </td>
                            <td className="p-5 text-right whitespace-nowrap">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleToggleStatus(video)}
                                className="px-3 py-1.5 text-xs border border-white/15 hover:border-[#d4af37] text-gray-300 hover:text-[#d4af37] transition-colors mr-2 rounded disabled:opacity-50"
                              >
                                {video.status === 'published' ? 'Unpublish' : 'Publish'}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => openEditForm(video)}
                                className="p-2 text-gray-400 hover:text-[#d4af37] transition-colors mr-1 rounded hover:bg-white/5 disabled:opacity-50"
                                title="Edit video"
                              >
                                <Edit2 size={16} />
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setDeleteTarget(video)}
                                className="p-2 text-gray-400 hover:text-red-400 transition-colors rounded hover:bg-white/5 disabled:opacity-50"
                                title="Delete video"
                              >
                                <Trash2 size={16} />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards */}
                <div className="md:hidden divide-y divide-white/10">
                  {videos.map((video) => {
                    const badge = STATUS_BADGE[video.status] || STATUS_BADGE.draft;
                    const isBusy = busyId === video.id;
                    return (
                      <div key={video.id} className="p-5 space-y-4">
                        <div className="flex gap-3">
                          <div className="w-28 aspect-video bg-[#020518] border border-white/10 overflow-hidden shrink-0">
                            {isSafeHttpsUrl(video.thumbnailUrl) ? (
                              <img
                                src={video.thumbnailUrl}
                                alt={video.title}
                                loading="lazy"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-gray-500">
                                <Film size={18} />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="font-serif text-base text-white leading-snug mb-1.5">
                              {video.title}
                            </p>
                            <p className="text-xs text-gray-400 mb-2">
                              {formatVideoDate(video.createdAt)}
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border ${badge.className}`}
                              >
                                {badge.label}
                              </span>
                              {video.featured && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] bg-[#d4af37]/15 text-[#d4af37] border border-[#d4af37]/40">
                                  <Star size={10} fill="#d4af37" /> Featured
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleStatus(video)}
                            className="flex-1 px-3 py-2 text-xs bg-white/10 border border-white/15 text-white rounded disabled:opacity-50"
                          >
                            {video.status === 'published' ? 'Unpublish' : 'Publish'}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleFeatured(video)}
                            className="px-3 py-2 text-xs border border-white/15 text-[#d4af37] rounded disabled:opacity-50"
                          >
                            {video.featured ? 'Unfeature' : 'Feature'}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => openEditForm(video)}
                            className="p-2 border border-white/15 text-gray-200 rounded disabled:opacity-50"
                            aria-label="Edit video"
                          >
                            <Edit2 size={15} />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setDeleteTarget(video)}
                            className="p-2 border border-red-500/30 text-red-400 rounded disabled:opacity-50"
                            aria-label="Delete video"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Permanent Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-[#0a1142] border border-red-500/40 max-w-md w-full p-6 md:p-8 rounded-sm shadow-2xl">
            <h3 className="font-serif text-2xl mb-3 text-white">Delete Video?</h3>
            <p className="text-sm text-gray-300 font-light leading-relaxed mb-6">
              Are you sure you want to permanently delete{' '}
              <strong className="text-white font-medium">"{deleteTarget.title}"</strong>? This will
              remove the video from the website and cannot be undone.
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-5 py-2.5 border border-white/20 hover:border-white text-xs uppercase tracking-widest font-bold rounded disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="px-5 py-2.5 bg-red-600 hover:bg-red-500 text-white text-xs uppercase tracking-widest font-bold rounded disabled:opacity-50"
              >
                {deleting ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
