import type { ReactElement } from 'react';
import type { PhotoTemplate } from '@boothstack/shared';

interface Props {
  template: PhotoTemplate;
  className?: string;
}

/**
 * Schematic preview of a Photo template: the Backdrop base image, the
 * foreground frame overlays at their template rectangles, and a numbered box
 * for each photo slot in capture order. Used by the guest Photo template
 * picker and the admin Photo template activation list.
 */
export function PhotoTemplatePreview({ template, className = '' }: Props): ReactElement {
  const { backdrop, photos, foregrounds } = template;
  const pct = (value: number, total: number) => `${(value / total) * 100}%`;

  return (
    <div
      className={`photo-template-preview ${className}`.trim()}
      style={{ aspectRatio: `${backdrop.width} / ${backdrop.height}` }}
      role="img"
      aria-label={`${template.name} preview: ${photos.length} photo${photos.length === 1 ? '' : 's'}`}
    >
      <img className="photo-template-preview-backdrop" src={backdrop.url} alt="" />
      {photos.map((slot, index) => (
        <div
          key={`photo-${index}`}
          className="photo-template-preview-photo"
          style={{
            left: pct(slot.x1, backdrop.width),
            top: pct(slot.y1, backdrop.height),
            width: pct(slot.x2 - slot.x1, backdrop.width),
            height: pct(slot.y2 - slot.y1, backdrop.height),
          }}
        >
          <span className="photo-template-preview-number">{index + 1}</span>
        </div>
      ))}
      {foregrounds.map((fg, index) => (
        <img
          key={fg.id ?? `frame-${index}`}
          className="photo-template-preview-frame"
          src={fg.url}
          alt=""
          style={{
            left: pct(fg.x1, backdrop.width),
            top: pct(fg.y1, backdrop.height),
            width: pct(fg.x2 - fg.x1, backdrop.width),
            height: pct(fg.y2 - fg.y1, backdrop.height),
          }}
        />
      ))}
    </div>
  );
}
