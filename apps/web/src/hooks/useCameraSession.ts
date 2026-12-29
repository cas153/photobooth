/**
 * Camera session lifecycle: opens the configured source on mount, attaches the
 * stream to the video element, and stops tracks on unmount or retry.
 *
 * Input: video ref + optional preferred device id.
 * Output: session, status ('opening' | 'live' | 'error'), error message, retry().
 */

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { openCamera, type CameraSession } from '../lib/camera';

export type CameraSessionStatus = 'opening' | 'live' | 'error';

export interface UseCameraSessionOptions {
  videoRef: RefObject<HTMLVideoElement | null>;
  deviceId?: string;
}

export interface CameraSessionController {
  session: CameraSession | null;
  status: CameraSessionStatus;
  error: string | null;
  retry: () => Promise<void>;
}

export function useCameraSession({ videoRef, deviceId }: UseCameraSessionOptions): CameraSessionController {
  const [session, setSession] = useState<CameraSession | null>(null);
  const [status, setStatus] = useState<CameraSessionStatus>('opening');
  const [error, setError] = useState<string | null>(null);
  const sessionRef = useRef<CameraSession | null>(null);

  const open = useCallback(async () => {
    setStatus('opening');
    setError(null);
    sessionRef.current?.stop();
    sessionRef.current = null;
    setSession(null);
    try {
      const s = await openCamera(deviceId || undefined);
      sessionRef.current = s;
      setSession(s);
      const video = videoRef.current;
      if (video) {
        video.srcObject = s.stream;
        await video.play().catch(() => undefined);
      }
      setStatus('live');
    } catch (err) {
      setStatus('error');
      setError(err instanceof Error ? err.message : 'Camera unavailable');
    }
  }, [deviceId, videoRef]);

  useEffect(() => {
    void open();
    return () => {
      sessionRef.current?.stop();
      sessionRef.current = null;
    };
  }, [open]);

  return { session, status, error, retry: open };
}
