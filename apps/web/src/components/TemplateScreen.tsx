import { useEffect, useMemo, useRef, useState } from 'react';
import type { CollageTemplate, PublicConfig, ThemePack } from '@photobooth/shared';
import { api } from '../lib/api';
import { allCollages, resolveActiveCollages } from '../lib/collage';
import { CollagePreview } from './CollagePreview';

interface Props {
  config: PublicConfig;
  onSelect: (template: CollageTemplate) => void;
  onBack: () => void;
  /** Called when no active templates are available (legacy single-photo flow). */
  onFallback?: () => void;
}

/**
 * Guest template picker: shows the event's active photo collage templates.
 * Selecting one starts a multi-photo capture session driven by the template.
 */
export function TemplateScreen({ config, onSelect, onBack, onFallback }: Props) {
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
    return resolveActiveCollages(
      allCollages(themes),
      config.collage.activeTemplateIds,
      config.collage.activeThemePackId,
    );
  }, [themes, config.collage.activeTemplateIds, config.collage.activeThemePackId]);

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
        <h1>Choose a photo collage</h1>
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
          <p className="small">No active photo collage templates for this event.</p>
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
                <CollagePreview template={template} />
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
