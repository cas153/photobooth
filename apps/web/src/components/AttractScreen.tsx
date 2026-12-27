import type { PublicConfig } from '@photobooth/shared';

interface Props {
  config: PublicConfig;
  onStart: () => void;
  onAdmin: () => void;
}

/** Attract screen: title + "tap to start", themed with admin colors. */
export function AttractScreen({ config, onStart, onAdmin }: Props) {
  const bg = config.theme.menuBackground;
  const isImage = /\.(png|jpe?g|webp|svg)$/i.test(bg);
  const style = isImage ? { backgroundImage: `url(${bg})` } : { background: bg };

  return (
    <div className="screen attract" style={style} onClick={onStart} role="button" tabIndex={0}>
      <h1>{config.title || 'Photobooth'}</h1>
      <div className="tap-hint">Tap anywhere to start</div>
      <button
        className="btn btn-icon btn-ghost admin-gear"
        aria-label="Admin settings"
        onClick={(e) => {
          e.stopPropagation();
          onAdmin();
        }}
      >
        ⚙
      </button>
    </div>
  );
}