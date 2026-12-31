import type { CollageTemplate } from '@boothstack/shared';

interface Props {
  template: CollageTemplate;
  className?: string;
}

/**
 * Schematic preview of a collage template: the background base image, the
 * foreground frame overlays at their template rectangles, and a numbered box
 * for each photo slot in capture order. Used by the guest template picker and
 * the admin template activation list.
 */
export function CollagePreview({ template, className = '' }: Props) {
  const { backdrop, photos, foregrounds } = template;
  const pct = (value: number, total: number) => `${(value / total) * 100}%`;

  return (
    <div
      className={`collage-preview ${className}`.trim()}
      style={{ aspectRatio: `${backdrop.width} / ${backdrop.height}` }}
      role="img"
      aria-label={`${template.name} preview: ${photos.length} photo${photos.length === 1 ? '' : 's'}`}
    >
      <img className="collage-preview-bg" src={backdrop.url} alt="" />
      {photos.map((slot, index) => (
        <div
          key={`photo-${index}`}
          className="collage-preview-photo"
          style={{
            left: pct(slot.x1, backdrop.width),
            top: pct(slot.y1, backdrop.height),
            width: pct(slot.x2 - slot.x1, backdrop.width),
            height: pct(slot.y2 - slot.y1, backdrop.height),
          }}
        >
          <span className="collage-preview-number">{index + 1}</span>
        </div>
      ))}
      {foregrounds.map((fg, index) => (
        <img
          key={fg.id ?? `frame-${index}`}
          className="collage-preview-frame"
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
