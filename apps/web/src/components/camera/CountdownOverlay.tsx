/** Countdown number overlay (animated per tick via key). */

export interface CountdownOverlayProps {
  remaining: number;
}

export function CountdownOverlay({ remaining }: CountdownOverlayProps) {
  return (
    <div className="countdown-overlay">
      <div className="countdown-number" key={remaining}>
        {remaining}
      </div>
    </div>
  );
}
