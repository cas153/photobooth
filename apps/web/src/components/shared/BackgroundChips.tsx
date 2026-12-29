/** Shared background chip buttons (none + catalog images + optional extras). */

import type { ReactNode } from 'react';
import type { BackgroundItem } from '@photobooth/shared';

export interface BackgroundChipsProps {
  backgrounds: BackgroundItem[];
  selectedId: string;
  noneLabel?: string;
  onSelect: (id: string) => void;
  /** Extra chips after the background options (e.g. AI cutout toggle). */
  children?: ReactNode;
}

export function BackgroundChips({
  backgrounds,
  selectedId,
  noneLabel = 'No background',
  onSelect,
  children,
}: BackgroundChipsProps) {
  return (
    <>
      <button className={`chip${selectedId === 'none' ? ' active' : ''}`} onClick={() => onSelect('none')}>
        {noneLabel}
      </button>
      {backgrounds.map((bg) => (
        <button
          key={bg.id}
          className={`chip${selectedId === bg.id ? ' active' : ''}`}
          onClick={() => onSelect(bg.id)}
        >
          <img src={bg.url} alt="" />
          {bg.name}
        </button>
      ))}
      {children}
    </>
  );
}
