import type { ReactElement } from 'react';
import type { BackgroundItem } from '@boothstack/shared';

interface Props {
  backdropId: string;
  backdrops: BackgroundItem[];
}

/**
 * Preview of the Backdrop currently selected as the event default
 * (`behavior.defaultBackdropId`). Falls back to a clear placeholder when the
 * default is "none" or the selected id is not present in the catalog.
 */
export function ActiveBackdropPreview({ backdropId, backdrops }: Props): ReactElement {
  const bg =
    backdropId && backdropId !== 'none'
      ? backdrops.find((b) => b.id === backdropId)
      : undefined;

  if (!bg) {
    return (
      <div className="backdrop-preview backdrop-preview-empty" role="img" aria-label="No active backdrop">
        <span className="small">None (original camera view)</span>
      </div>
    );
  }

  return (
    <div
      className="backdrop-preview"
      style={{ backgroundImage: `url(${bg.url})` }}
      role="img"
      aria-label={`Active backdrop: ${bg.name}`}
    >
      <span className="backdrop-preview-name">{bg.name}</span>
    </div>
  );
}
