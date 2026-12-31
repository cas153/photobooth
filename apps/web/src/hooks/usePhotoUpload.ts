/**
 * Uploads the finished canvas once (JPEG 0.92) and exposes the stored photo +
 * delete token + error state. Skips upload when a stored photo is supplied.
 */

import { useEffect, useRef, useState } from 'react';
import type { PhotoUploadMeta, StoredPhoto } from '@boothstack/shared';
import { api } from '../lib/api';

export interface UsePhotoUploadOptions {
  canvas: HTMLCanvasElement | null;
  meta: PhotoUploadMeta;
  initialPhoto?: StoredPhoto | null;
  onUploaded: (photo: StoredPhoto, deleteToken: string) => void;
}

export interface PhotoUploadState {
  photo: StoredPhoto | null;
  deleteToken: string | null;
  uploading: boolean;
  error: string | null;
}

export function usePhotoUpload({
  canvas,
  meta,
  initialPhoto,
  onUploaded,
}: UsePhotoUploadOptions): PhotoUploadState {
  const [photo, setPhoto] = useState<StoredPhoto | null>(initialPhoto ?? null);
  const [deleteToken, setDeleteToken] = useState<string | null>(null);
  const [uploading, setUploading] = useState(!initialPhoto);
  const [error, setError] = useState<string | null>(null);
  const onUploadedRef = useRef(onUploaded);
  onUploadedRef.current = onUploaded;

  useEffect(() => {
    if (initialPhoto) {
      setUploading(false);
      return;
    }
    if (!canvas) {
      setError('No photo to save — please retake.');
      setUploading(false);
      return;
    }
    let cancelled = false;
    setUploading(true);
    canvas.toBlob(
      (blob) => {
        if (!blob || cancelled) {
          if (!cancelled) setUploading(false);
          return;
        }
        api
          .uploadPhoto(blob, meta)
          .then(({ photo: stored, deleteToken: token }) => {
            if (cancelled) return;
            setPhoto(stored);
            setDeleteToken(token);
            onUploadedRef.current(stored, token);
          })
          .catch((err: Error) => {
            if (!cancelled) setError(`Upload failed: ${err.message}`);
          })
          .finally(() => {
            if (!cancelled) setUploading(false);
          });
      },
      'image/jpeg',
      0.92,
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { photo, deleteToken, uploading, error };
}
