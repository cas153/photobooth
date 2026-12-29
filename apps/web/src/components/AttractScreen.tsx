import { useEffect, useState } from 'react';
import type { EventInfo, PublicConfig } from '@photobooth/shared';
import { api } from '../lib/api';
import { buildEventUrl } from '../lib/event-url';
import { PhoneQrDialog } from './PhoneQrDialog';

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

  const [eventInfo, setEventInfo] = useState<EventInfo | null>(null);
  const [showPhoneQr, setShowPhoneQr] = useState(false);
  const [qrError, setQrError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .getEventInfo()
      .then((info) => {
        if (!cancelled) setEventInfo(info);
      })
      .catch(() => {
        /* QR falls back to the current page URL if event info is unavailable */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const openPhoneQr = async () => {
    setQrError(null);
    try {
      const info = eventInfo ?? (await api.getEventInfo());
      setEventInfo(info);
      setShowPhoneQr(true);
    } catch (err) {
      setQrError(err instanceof Error ? err.message : 'Could not load event link');
    }
  };

  const eventUrl = eventInfo
    ? buildEventUrl(eventInfo.code, eventInfo.serverHostname)
    : window.location.href;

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
      <button
        className="btn btn-ghost phone-qr-btn"
        onClick={(e) => {
          e.stopPropagation();
          void openPhoneQr();
        }}
      >
        📱 Open On Your Phone
      </button>
      {qrError && <div className="phone-qr-error small">{qrError}</div>}
      <PhoneQrDialog open={showPhoneQr} url={eventUrl} onClose={() => setShowPhoneQr(false)} />
    </div>
  );
}
