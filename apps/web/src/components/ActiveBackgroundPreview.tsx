import type { BackgroundItem } from '@boothstack/shared';

interface Props {
  backgroundId: string;
  backgrounds: BackgroundItem[];
}

/**
 * Preview of the background currently selected as the event default
 * (`behavior.defaultBackgroundId`). Falls back to a clear placeholder when the
 * default is "none" or the selected id is not present in the catalog.
 */
export function ActiveBackgroundPreview({ backgroundId, backgrounds }: Props) {
  const bg =
    backgroundId && backgroundId !== 'none'
      ? backgrounds.find((b) => b.id === backgroundId)
      : undefined;

  if (!bg) {
    return (
      <div className="bg-preview bg-preview-empty" role="img" aria-label="No active background">
        <span className="small">None (original camera view)</span>
      </div>
    );
  }

  return (
    <div
      className="bg-preview"
      style={{ backgroundImage: `url(${bg.url})` }}
      role="img"
      aria-label={`Active background: ${bg.name}`}
    >
      <span className="bg-preview-name">{bg.name}</span>
    </div>
  );
}
