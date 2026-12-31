import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import type { PhotoTemplate, PublicConfig, ThemePack } from '@boothstack/shared';
import { api } from '../lib/api';
import { allPhotoTemplates, resolveActivePhotoTemplates } from '../lib/photo-template';
import { PhotoTemplatePreview } from './PhotoTemplatePreview';

interface Props {
  config: PublicConfig;
  onSelect: (template: PhotoTemplate) => void;
  onBack: () => void;
  /** Called when no active templates are available (legacy single-photo flow). */
  onFallback?: () => void;
}

/**
 * Guest Photo template picker: shows the event's active Photo templates.
 * Selecting one starts a multi-photo capture session driven by the template.
 */
export function TemplateScreen({ config, onSelect, onBack, onFallback }: Props): ReactElement {
  const [themes, setThemes] = useState<ThemePack[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fallbackRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    api
      .getThemes()
      .then((t) => {
        if (!cancelled) setThemes(t);
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message || 'Could not load theme packs');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const active = useMemo(() => {
    if (!themes) return [];
    return resolveActivePhotoTemplates(
      allPhotoTemplates(themes),
      config.photoTemplates.activeTemplateIds,
      config.photoTemplates.activeThemePackId,
    );
  }, [themes, config.photoTemplates.activeTemplateIds, config.photoTemplates.activeThemePackId]);

  useEffect(() => {
    if (themes === null) return;
    if (active.length === 0 && !fallbackRef.current) {
      fallbackRef.current = true;
      onFallback?.();
    }
  }, [themes, active.length, onFallback]);

  return (
    <div className="screen template-screen">
      <div className="template-header">
        <button className="btn btn-icon btn-ghost" onClick={onBack} aria-label="Back">
          ←
        </button>
        <h1>Choose a Photo template</h1>
      </div>

      {error && (
        <div className="template-error">
          <p className="small">{error}</p>
          <button className="btn btn-ghost" onClick={onBack}>
            Back
          </button>
        </div>
      )}

      {!error && themes === null && (
        <div className="loading-screen">
          <div className="spinner" /> Loading templates…
        </div>
      )}

      {!error && themes !== null && active.length === 0 && (
        <div className="template-empty">
          <p className="small">No active Photo templates for this event.</p>
        </div>
      )}

      {!error && active.length > 0 && (
        <div className="template-grid">
          {active.map((template) => (
            <button
              key={template.id}
              className="template-card"
              onClick={() => onSelect(template)}
              aria-label={`Select ${template.name}`}
            >
              <div className="template-thumb">
                <PhotoTemplatePreview template={template} />
              </div>
              <div className="template-info">
                <h2>{template.name}</h2>
                {template.description && <p className="small">{template.description}</p>}
                <span className="template-meta">
                  {template.photos.length} photo{template.photos.length === 1 ? '' : 's'}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
