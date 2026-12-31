import type { CSSProperties, ReactElement } from 'react';
import type { PublicConfig } from '@boothstack/shared';

interface Props {
  config: PublicConfig;
  className?: string;
  /** Hide the QR hint when the Booth Server (event links) is unavailable. */
  showQr?: boolean;
}

/**
 * Scaled-down, non-interactive preview of the guest attract screen.
 * Uses the same background rule as AttractScreen: image URLs become a
 * background-image, everything else becomes a CSS background (color/gradient).
 */
export function AttractPreview({ config, className = '', showQr = true }: Props): ReactElement {
  const bg = config.theme.menuBackground;
  const isImage = /\.(png|jpe?g|webp|svg)$/i.test(bg);
  const style: CSSProperties = isImage
    ? { backgroundImage: `url(${bg})`, color: config.theme.text }
    : { background: bg, color: config.theme.text };

  return (
    <div
      className={`attract-preview ${className}`.trim()}
      style={style}
      role="img"
      aria-label={`Attract screen preview: ${config.title || 'BoothStack'}`}
    >
      <div className="attract-preview-inner">
        <h1>{config.title || 'BoothStack'}</h1>
        <div
          className="tap-hint"
          style={{
            background: config.theme.primary,
            border: `2px solid ${config.theme.accent}`,
            color: config.theme.text,
          }}
        >
          Tap anywhere to start
        </div>
      </div>
      <span className="attract-preview-gear" aria-hidden="true">
        ⚙
      </span>
      {showQr && (
        <span className="attract-preview-qr" aria-hidden="true">
          📱 Open On Your Phone
        </span>
      )}
    </div>
  );
}
