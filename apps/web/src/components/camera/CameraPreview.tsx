/** Live preview layer: raw video + processed canvas driven by LivePreview. */

import { useEffect, type RefObject } from 'react';
import type { BackgroundMode } from '@boothstack/shared';
import { LivePreview } from '../../lib/live-preview';
import type { LookSettings } from '../../lib/look';

export interface CameraPreviewProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  mode: BackgroundMode;
  background: HTMLImageElement | null;
  look: LookSettings;
  mirror: boolean;
  aiUnavailable: boolean;
  onAiUnavailable: () => void;
}

export function CameraPreview({
  videoRef,
  canvasRef,
  mode,
  background,
  look,
  mirror,
  aiUnavailable,
  onAiUnavailable,
}: CameraPreviewProps) {
  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    if (mode === 'none' || aiUnavailable) return;
    const preview = new LivePreview({
      canvas,
      source: video,
      mode,
      background,
      look,
      maxDim: mode === 'ai' ? 480 : 854,
      aiStrategy: mode === 'ai' ? 'decoupled' : 'serial',
      maskMaxDim: 480,
      frameIntervalMs: 33,
      aiFailureLimit: 3,
      onAiUnavailable,
    });
    return () => preview.stop();
  }, [mode, background, look, mirror, aiUnavailable, videoRef, canvasRef, onAiUnavailable]);

  return (
    <>
      <video
        ref={videoRef}
        className={`camera-video${mirror ? ' mirrored' : ''}`}
        autoPlay
        playsInline
        muted
      />

      {/* Live processed preview: opaque once the first composited frame lands,
          so it simply covers the raw video underneath (seamless hand-off). */}
      <canvas
        ref={canvasRef}
        className={`camera-preview${mirror ? ' mirrored' : ''}`}
        style={{ display: mode !== 'none' && !aiUnavailable ? undefined : 'none' }}
        aria-hidden="true"
      />
    </>
  );
}
