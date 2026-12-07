"use client";

import React, { useRef, useState } from 'react';
import { Loader2, AlertCircle } from 'lucide-react';

export interface MediaUploadResult {
  info: {
    secure_url: string;
    url: string;
    fileId?: string;
    name?: string;
    key?: string;
    path?: string;
  };
}

export interface MediaUploadWidgetProps {
  children: (props: { open: () => void; isUploading: boolean }) => React.ReactNode;
  onSuccess?: (result: MediaUploadResult) => void;
  onError?: (error: any) => void;
  onOpen?: () => void;
  onClose?: () => void;
  folder?: string;
  uploadPreset?: string;
  options?: {
    multiple?: boolean;
    resourceType?: 'image' | 'video' | 'auto';
    maxFileSize?: number;
    sources?: string[];
    cropping?: boolean;
    croppingAspectRatio?: number;
    showSkipCropButton?: boolean;
  };
}

export type ImageKitUploadWidgetProps = MediaUploadWidgetProps;

export default function MediaUploadWidget({
  children,
  onSuccess,
  onError,
  onOpen,
  onClose,
  folder = '/products',
  options = {},
}: MediaUploadWidgetProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<string>('');
  const [errorToast, setErrorToast] = useState<string | null>(null);

  const resourceType = options?.resourceType || 'image';
  const isMultiple = Boolean(options?.multiple);

  const acceptTypes = resourceType === 'video'
    ? 'video/*'
    : resourceType === 'auto'
      ? 'image/*,video/*'
      : 'image/*';

  const triggerOpen = () => {
    setErrorToast(null);
    if (onOpen) onOpen();
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) {
      if (onClose) onClose();
      return;
    }

    setIsUploading(true);
    setErrorToast(null);

    const maxAllowedSize = options?.maxFileSize || (resourceType === 'video' ? 100 * 1024 * 1024 : 15 * 1024 * 1024);

    for (const file of Array.from(files)) {
      if (file.size > maxAllowedSize) {
        const sizeMb = (maxAllowedSize / (1024 * 1024)).toFixed(0);
        const err = `File "${file.name}" exceeds the maximum allowed size of ${sizeMb}MB.`;
        setErrorToast(err);
        setIsUploading(false);
        if (onError) onError(new Error(err));
        if (onClose) onClose();
        return;
      }
    }

    try {
      const fileList = Array.from(files);
      const targetFolder = folder.replace(/^\/+/, '') || 'products';

      for (let i = 0; i < fileList.length; i++) {
        const file = fileList[i];
        const safeFileName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const contentType = file.type || (resourceType === 'video' ? 'video/mp4' : 'image/jpeg');

        setUploadProgress(
          fileList.length > 1
            ? `Uploading ${i + 1} of ${fileList.length} (${file.name})...`
            : `Uploading ${file.name}...`
        );

        let uploadData: any = null;

        // 1. Try direct browser-to-Cloudflare-R2 upload via presigned URL
        try {
          const presignRes = await fetch('/api/storage/presign', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              fileName: safeFileName,
              contentType,
              folder: targetFolder,
              fileSize: file.size,
            }),
          });

          const presignData = await presignRes.json().catch(() => ({}));

          if (presignRes.status === 503 || presignRes.status === 400) {
            throw new Error(presignData?.error || 'Cloudflare R2 upload configuration error.');
          }

          if (presignRes.ok && presignData?.directUpload && presignData?.uploadUrl) {
            const putRes = await fetch(presignData.uploadUrl, {
              method: 'PUT',
              headers: { 'Content-Type': contentType },
              body: file,
            });

            if (putRes.ok) {
              uploadData = {
                key: presignData.key,
                fileId: presignData.key,
                name: presignData.name || safeFileName,
                url: presignData.publicUrl || presignData.url,
                secure_url: presignData.publicUrl || presignData.secure_url,
                filePath: presignData.filePath,
              };
            } else {
              console.warn('Direct R2 PUT upload returned HTTP', putRes.status, 'falling back to server upload...');
            }
          }
        } catch (presignOrDirectErr: any) {
          const msg = String(presignOrDirectErr?.message || '');
          if (msg.includes('not configured') || msg.includes('maximum allowed') || msg.includes('allowed')) {
            throw presignOrDirectErr;
          }
          console.warn('Direct R2 upload failed (likely CORS), falling back to server upload:', presignOrDirectErr);
        }

        // 2. Fallback: upload via Next.js server route (/api/storage/upload) -> Cloudflare R2
        if (!uploadData) {
          const serverFormData = new FormData();
          serverFormData.append('file', file);
          serverFormData.append('fileName', safeFileName);
          serverFormData.append('folder', targetFolder);

          const serverRes = await fetch('/api/storage/upload', {
            method: 'POST',
            body: serverFormData,
          });

          if (!serverRes.ok) {
            const serverErr = await serverRes.json().catch(() => ({}));
            throw new Error(serverErr?.error || serverErr?.message || 'Cloudflare R2 upload failed.');
          }

          uploadData = await serverRes.json();
        }

        const secureUrl = uploadData.url || uploadData.secure_url;
        const key = uploadData.key || uploadData.filePath?.replace(/^\/+/, '') || '';

        if (!secureUrl) {
          throw new Error('Upload succeeded but public CDN URL was not returned. Check NEXT_PUBLIC_R2_PUBLIC_URL.');
        }

        if (onSuccess) {
          onSuccess({
            info: {
              key: key || secureUrl,
              path: key || secureUrl,
              secure_url: secureUrl,
              url: secureUrl,
              fileId: uploadData.fileId || key,
              name: uploadData.name || safeFileName,
            },
          });
        }
      }

      setIsUploading(false);
      setUploadProgress('');
      if (onClose) onClose();
    } catch (err: any) {
      console.error('Cloudflare R2 upload error:', err);
      const msg = err?.message || 'Upload failed. Please try again.';
      setErrorToast(msg);
      setIsUploading(false);
      setUploadProgress('');
      if (onError) onError(err);
      if (onClose) onClose();
    }
  };

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept={acceptTypes}
        multiple={isMultiple}
        onChange={handleFileChange}
        className="hidden"
        aria-hidden="true"
      />

      {children({ open: triggerOpen, isUploading })}

      {/* Uploading Status Overlay Toast */}
      {isUploading && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-3 bg-slate-900 text-white px-5 py-3.5 rounded-2xl shadow-2xl border border-slate-700 animate-in fade-in slide-in-from-bottom-4 duration-200">
          <Loader2 className="h-5 w-5 animate-spin text-orange-400 shrink-0" />
          <div className="text-xs">
            <p className="font-bold text-slate-100">{uploadProgress || 'Uploading media...'}</p>
            <p className="text-[10px] text-slate-400">Powered by Cloudflare R2</p>
          </div>
        </div>
      )}

      {/* Error Toast */}
      {errorToast && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-3 bg-rose-900/95 text-white px-5 py-3.5 rounded-2xl shadow-2xl border border-rose-700 animate-in fade-in slide-in-from-bottom-4 duration-200 max-w-sm">
          <AlertCircle className="h-5 w-5 text-rose-300 shrink-0" />
          <div className="text-xs">
            <p className="font-bold text-rose-100">Upload Error</p>
            <p className="text-[11px] text-rose-200">{errorToast}</p>
          </div>
          <button
            type="button"
            onClick={() => setErrorToast(null)}
            className="ml-2 text-rose-300 hover:text-white text-xs font-bold shrink-0"
          >
            ✕
          </button>
        </div>
      )}
    </>
  );
}

// Preserve backward-compatible aliases across admin/vendor/orders pages
export { MediaUploadWidget, MediaUploadWidget as ImageKitUploadWidget, MediaUploadWidget as CldUploadWidget };
