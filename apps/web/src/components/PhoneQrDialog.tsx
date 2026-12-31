import { useEffect, useMemo, useRef, type ReactElement } from 'react';
import qrcode from 'qrcode-generator';

interface Props {
  open: boolean;
  url: string;
  onClose: () => void;
  /** Auto-close delay in milliseconds. Defaults to 30 seconds. */
  autoCloseMs?: number;
}

function makeQrDataUrl(url: string): string {
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  return qr.createDataURL(8, 2);
}

/** Modal dialog that shows a QR code for the current event and auto-closes. */
export function PhoneQrDialog({ open, url, onClose, autoCloseMs = 30_000 }: Props): ReactElement | null {
  const qrDataUrl = useMemo(() => (open ? makeQrDataUrl(url) : ''), [open, url]);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => onCloseRef.current(), autoCloseMs);
    return () => window.clearTimeout(timer);
  }, [open, autoCloseMs]);

  if (!open) return null;

  return (
    <div className="phone-qr-overlay" onClick={(e) => e.stopPropagation()} role="presentation">
      <div className="phone-qr-card" role="dialog" aria-modal="true" aria-label="Open on your phone">
        <h2>Open on your phone</h2>
        <img className="phone-qr-img" src={qrDataUrl} alt={`QR code for ${url}`} />
        <p className="phone-qr-url">{url}</p>
        <p className="small">Scan this code to open the booth on your phone.</p>
        <p className="small">This dialog closes automatically in 30 seconds.</p>
        <button className="btn btn-primary phone-qr-close" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
