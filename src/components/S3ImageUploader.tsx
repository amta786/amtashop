/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { Upload, Image as ImageIcon, CheckCircle, AlertCircle, Trash2, Star, CloudUpload, HardDrive, ExternalLink, Loader2, RefreshCw } from 'lucide-react';
import { ProductMedia } from '../types';

interface S3ImageUploaderProps {
  productId?: string;
  onMediaUploaded?: (mediaUrl: string, allMedia: ProductMedia[]) => void;
  onPrimaryImageSelected?: (mediaUrl: string) => void;
  initialMediaUrls?: string[];
}

export const S3ImageUploader: React.FC<S3ImageUploaderProps> = ({
  productId,
  onMediaUploaded,
  onPrimaryImageSelected,
  initialMediaUrls = []
}) => {
  const [s3Config, setS3Config] = useState<{
    configured: boolean;
    bucketName: string | null;
    region: string;
    hasAccessKey: boolean;
    hasSecretKey: boolean;
  }>({
    configured: false,
    bucketName: null,
    region: 'us-east-1',
    hasAccessKey: false,
    hasSecretKey: false
  });

  const [mediaList, setMediaList] = useState<ProductMedia[]>([]);
  const [loadingMedia, setLoadingMedia] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Fetch S3 Configuration
  const checkS3Config = async () => {
    try {
      const res = await fetch('/api/media/s3-config');
      if (res.ok) {
        const data = await res.json();
        setS3Config(data);
      }
    } catch (err) {
      console.error('Failed to fetch S3 config:', err);
    }
  };

  // Fetch product_media entries for this product
  const loadProductMedia = async () => {
    if (!productId) return;
    setLoadingMedia(true);
    try {
      const res = await fetch(`/api/products/${productId}/media`);
      if (res.ok) {
        const data = await res.json();
        setMediaList(data.items || []);
      }
    } catch (err) {
      console.error('Failed to fetch product media:', err);
    } finally {
      setLoadingMedia(false);
    }
  };

  useEffect(() => {
    checkS3Config();
    if (productId) {
      loadProductMedia();
    }
  }, [productId]);

  const handleFileSelect = async (files: FileList | null) => {
    if (!files || files.length === 0) return;

    setUploading(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    const uploadedItems: ProductMedia[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];

      // Validate file type
      if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) {
        setErrorMessage(`File "${file.name}" is not a supported image or video format.`);
        continue;
      }

      setUploadProgress(`Uploading "${file.name}" to AWS S3 bucket (${i + 1}/${files.length})...`);

      try {
        const base64Data = await readFileAsBase64(file);

        const res = await fetch('/api/media/upload', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            fileName: file.name,
            fileData: base64Data,
            fileType: file.type,
            productId: productId || 'temp_product',
            isPrimary: mediaList.length === 0 && i === 0,
            mediaType: file.type.startsWith('video/') ? 'video' : 'image'
          })
        });

        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.message || 'Failed to upload image');
        }

        const data = await res.json();
        if (data.success && data.media) {
          uploadedItems.push(data.media);
          setSuccessMessage(
            data.uploadInfo.isS3
              ? `Successfully uploaded to AWS S3 bucket: ${data.uploadInfo.bucket}`
              : data.uploadInfo.message
          );

          if (onPrimaryImageSelected && (data.media.isPrimary || mediaList.length === 0)) {
            onPrimaryImageSelected(data.media.mediaUrl);
          }
        }
      } catch (err: any) {
        console.error(err);
        setErrorMessage(`Error uploading ${file.name}: ${err.message || 'Upload failed'}`);
      }
    }

    setUploading(false);
    setUploadProgress(null);

    // Refresh media list
    if (productId) {
      await loadProductMedia();
    } else {
      setMediaList(prev => [...prev, ...uploadedItems]);
    }

    if (onMediaUploaded && uploadedItems.length > 0) {
      const lastItem = uploadedItems[uploadedItems.length - 1];
      onMediaUploaded(lastItem.mediaUrl, [...mediaList, ...uploadedItems]);
    }

    // Reset file input
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const readFileAsBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = error => reject(error);
      reader.readAsDataURL(file);
    });
  };

  const handleSetPrimary = async (media: ProductMedia) => {
    try {
      const res = await fetch(`/api/media/${media.id}/primary`, {
        method: 'PATCH'
      });
      if (res.ok) {
        if (productId) {
          await loadProductMedia();
        } else {
          setMediaList(prev =>
            prev.map(m => ({ ...m, isPrimary: m.id === media.id }))
          );
        }
        if (onPrimaryImageSelected) {
          onPrimaryImageSelected(media.mediaUrl);
        }
        setSuccessMessage('Primary product thumbnail updated successfully.');
      }
    } catch (err) {
      console.error('Failed to set primary image:', err);
    }
  };

  const handleDeleteMedia = async (mediaId: string) => {
    if (!window.confirm('Are you sure you want to delete this media item from AWS S3 and database?')) {
      return;
    }
    try {
      const res = await fetch(`/api/media/${mediaId}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        if (productId) {
          await loadProductMedia();
        } else {
          setMediaList(prev => prev.filter(m => m.id !== mediaId));
        }
        setSuccessMessage('Media removed from S3 bucket and database.');
      }
    } catch (err) {
      console.error('Failed to delete media:', err);
    }
  };

  return (
    <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-5 space-y-4">
      {/* Header & AWS S3 Configuration Status */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
        <div>
          <h4 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
            <CloudUpload className="w-4 h-4 text-amber-400" />
            AWS S3 Bucket Media Storage
          </h4>
          <p className="text-xs text-slate-400 mt-0.5">
            Directly upload high-resolution product photos & media to AWS S3 (`product_media` table)
          </p>
        </div>

        {/* S3 Badge */}
        <div className="flex items-center gap-2">
          {s3Config.configured ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
              <CheckCircle className="w-3.5 h-3.5" />
              S3 Bucket: <span className="font-mono text-emerald-300">{s3Config.bucketName}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-500/10 text-amber-300 border border-amber-500/30">
              <HardDrive className="w-3.5 h-3.5" />
              S3 Active (Local Preview Mode)
            </span>
          )}
          <button
            type="button"
            onClick={checkS3Config}
            className="p-1 text-slate-400 hover:text-slate-200 transition"
            title="Refresh S3 Status"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Info Banner if credentials need configuration */}
      {!s3Config.configured && (
        <div className="p-3 rounded-lg bg-amber-500/5 border border-amber-500/20 text-xs text-amber-200/90 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <span className="font-medium text-amber-300">AWS S3 Configuration Status:</span>
            <p>
              To stream uploads live to your production S3 bucket, specify <code className="bg-amber-950/60 text-amber-200 px-1 py-0.5 rounded font-mono text-[11px]">AWS_ACCESS_KEY_ID</code>, <code className="bg-amber-950/60 text-amber-200 px-1 py-0.5 rounded font-mono text-[11px]">AWS_SECRET_ACCESS_KEY</code> & <code className="bg-amber-950/60 text-amber-200 px-1 py-0.5 rounded font-mono text-[11px]">AWS_S3_BUCKET_NAME</code> in system environment variables.
            </p>
          </div>
        </div>
      )}

      {/* Messages */}
      {errorMessage && (
        <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300 flex items-center justify-between">
          <span>{errorMessage}</span>
          <button type="button" onClick={() => setErrorMessage(null)} className="text-red-400 hover:text-red-200">×</button>
        </div>
      )}

      {successMessage && (
        <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 flex items-center justify-between">
          <span className="flex items-center gap-1.5">
            <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
            {successMessage}
          </span>
          <button type="button" onClick={() => setSuccessMessage(null)} className="text-emerald-400 hover:text-emerald-200">×</button>
        </div>
      )}

      {/* Dropzone Upload Area */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragOver(false);
          handleFileSelect(e.dataTransfer.files);
        }}
        onClick={() => fileInputRef.current?.click()}
        className={`relative border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition ${
          isDragOver
            ? 'border-amber-400 bg-amber-500/10'
            : 'border-slate-700 bg-slate-950/40 hover:border-slate-500 hover:bg-slate-900/50'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,video/*"
          multiple
          className="hidden"
          onChange={(e) => handleFileSelect(e.target.files)}
        />

        <div className="flex flex-col items-center justify-center space-y-2">
          {uploading ? (
            <div className="flex flex-col items-center space-y-2 text-amber-400 py-2">
              <Loader2 className="w-8 h-8 animate-spin" />
              <p className="text-xs font-medium">{uploadProgress || 'Uploading to AWS S3...'}</p>
            </div>
          ) : (
            <>
              <div className="p-3 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-400">
                <Upload className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium text-slate-200">
                  Click to select files or drag & drop images
                </p>
                <p className="text-xs text-slate-400">
                  PNG, JPG, WEBP, GIF or MP4 up to 20MB. Directly streams into <span className="font-mono text-slate-300">product_media</span> table.
                </p>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Uploaded Media Items Grid */}
      {loadingMedia ? (
        <div className="flex items-center justify-center py-6 text-slate-400 gap-2 text-xs">
          <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
          <span>Fetching product media from database...</span>
        </div>
      ) : mediaList.length > 0 ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-slate-300 px-1">
            <span>Uploaded Media Entries ({mediaList.length})</span>
            <span className="text-slate-500 text-[11px]">Click star to set primary thumbnail</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {mediaList.map((media) => (
              <div
                key={media.id}
                className={`group relative rounded-lg overflow-hidden border bg-slate-950/80 transition ${
                  media.isPrimary ? 'border-amber-500 ring-1 ring-amber-500/50' : 'border-slate-800 hover:border-slate-700'
                }`}
              >
                {/* Media Image Thumbnail */}
                <div className="aspect-square relative overflow-hidden bg-slate-900">
                  <img
                    src={media.mediaUrl}
                    alt={media.fileName}
                    className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                    onError={(e) => {
                      (e.target as HTMLElement).setAttribute('src', 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=400&auto=format&fit=crop&q=80');
                    }}
                  />

                  {/* Primary Badge */}
                  {media.isPrimary && (
                    <span className="absolute top-2 left-2 bg-amber-500 text-slate-950 text-[10px] font-bold px-2 py-0.5 rounded shadow flex items-center gap-1">
                      <Star className="w-3 h-3 fill-slate-950" /> Primary
                    </span>
                  )}

                  {/* Overlay Action Buttons */}
                  <div className="absolute inset-0 bg-slate-950/70 opacity-0 group-hover:opacity-100 transition flex items-center justify-center gap-2 p-2">
                    {!media.isPrimary && (
                      <button
                        type="button"
                        onClick={() => handleSetPrimary(media)}
                        className="p-1.5 rounded-md bg-amber-500 text-slate-950 hover:bg-amber-400 transition"
                        title="Set as Primary Thumbnail"
                      >
                        <Star className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <a
                      href={media.mediaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 rounded-md bg-slate-800 text-slate-200 hover:bg-slate-700 transition"
                      title="View Full Resolution"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>

                    <button
                      type="button"
                      onClick={() => handleDeleteMedia(media.id)}
                      className="p-1.5 rounded-md bg-red-500/80 text-white hover:bg-red-600 transition"
                      title="Delete from S3 & Database"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Media File Details Footer */}
                <div className="p-2 text-[11px] space-y-0.5 bg-slate-900/90 border-t border-slate-800/60 truncate">
                  <p className="font-medium text-slate-200 truncate" title={media.fileName}>
                    {media.fileName}
                  </p>
                  <p className="text-[10px] text-slate-500 truncate font-mono">
                    {media.id}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
};
