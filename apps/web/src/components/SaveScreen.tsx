import { useEffect, useMemo, useState } from 'react';
import type { PublicConfig, StoredPhoto } from '@photobooth/shared';
import type { BoothState } from '../App';
import { api } from '../lib/api';

interface Props {
  config: PublicConfig;
  booth: BoothState;
  patchBooth: (patch: Partial<BoothState>) => void;
  onRestart: () => void;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Save screen: uploads the finished photo, then offers email delivery
 * (durable queue — see ADR 0004), local download, guest delete, and restart.
 */
export function SaveScreen({ config, booth, patchBooth, onRestart }: Props) {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<{ kind: 'ok' | 'err' | 'info'; text: string } | null>(null);
  const [uploading, setUploading] = useState(true);
  const [photo, setPhoto] = useState<StoredPhoto | null>(booth.photo);
  const [deleteToken, setDeleteToken] = useState<string | null>(null);

  // Upload the finished canvas once.
  useEffect(() => {
    if (photo) {
      setUploading(false);
      return;
    }
    const canvas = booth.processedCanvas;
    if (!canvas) {
      setStatus({ kind: 'err', text: 'No photo to save — please retake.' });
      setUploading(false);
      return;
    }
    let cancelled = false;
    setUploading(true);
    canvas.toBlob(
      (blob) => {
        if (!blob || cancelled) {
          if (!cancelled) setUploading(false);
          return;
        }
        api
          .uploadPhoto(blob, {
            sessionId: booth.sessionId,
            seq: booth.seq,
            camera: booth.cameraLabel,
            cameraId: booth.cameraId,
          })
          .then(({ photo: stored, deleteToken: token }) => {
            if (cancelled) return;
            setPhoto(stored);
            setDeleteToken(token);
            patchBooth({ photo: stored });
            setStatus({ kind: 'ok', text: 'Photo saved ✓' });
          })
          .catch((err: Error) => {
            if (!cancelled) setStatus({ kind: 'err', text: `Upload failed: ${err.message}` });
          })
          .finally(() => {
            if (!cancelled) setUploading(false);
          });
      },
      'image/jpeg',
      0.92,
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const previewUrl = useMemo(() => {
    if (!booth.processedCanvas) return null;
    return booth.processedCanvas.toDataURL('image/jpeg', 0.9);
  }, [booth.processedCanvas]);

  const sendEmail = async () => {
    if (!photo) return;
    const addr = email.trim();
    if (!EMAIL_RE.test(addr)) {
      setStatus({ kind: 'err', text: 'Please enter a valid email address.' });
      return;
    }
    setStatus({ kind: 'info', text: 'Sending…' });
    try {
      const res = await api.emailPhoto(photo.id, addr);
      if (res.delivered) {
        setStatus({ kind: 'ok', text: `Photo emailed to ${addr} ✓` });
      } else {
        setStatus({
          kind: 'ok',
          text: `Saved to the send queue — it will be delivered to ${addr} later${res.reason ? ` (${res.reason})` : ''}.`,
        });
      }
      setEmail('');
    } catch (err) {
      setStatus({ kind: 'err', text: err instanceof Error ? err.message : 'Email failed' });
    }
  };

  const download = () => {
    if (!previewUrl || !photo) return;
    const a = document.createElement('a');
    a.href = previewUrl;
    a.download = `photobooth-${photo.id}.jpg`;
    a.click();
  };

  const guestDelete = async () => {
    if (!photo || !deleteToken) return;
    try {
      await api.deletePhoto(photo.id, deleteToken);
      setStatus({ kind: 'ok', text: 'Photo deleted.' });
      onRestart();
    } catch (err) {
      setStatus({ kind: 'err', text: err instanceof Error ? err.message : 'Delete failed' });
    }
  };

  return (
    <div className="screen save-screen">
      {previewUrl ? (
        <img className="save-photo" src={previewUrl} alt="Your photobooth photo" />
      ) : (
        <div className="spinner" />
      )}

      <div className="email-row">
        <input
          type="email"
          inputMode="email"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          placeholder="Your email — we'll send the photo"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void sendEmail();
          }}
          aria-label="Email address"
          disabled={uploading || !photo}
        />
        <button className="btn btn-accent" onClick={() => void sendEmail()} disabled={uploading || !photo || !email.trim()}>
          Email it
        </button>
      </div>

      <div className={`save-status${status ? ` ${status.kind}` : ''}`} role="status">
        {uploading ? 'Saving photo…' : status?.text}
      </div>

      <div className="save-actions">
        <button className="btn" onClick={download} disabled={!photo}>
          ⬇ Download
        </button>
        <button className="btn btn-danger" onClick={() => void guestDelete()} disabled={!photo}>
          🗑 Delete
        </button>
        <button className="btn btn-primary" onClick={onRestart}>
          Next guest →
        </button>
      </div>

      {!config.smtp.enabled && (
        <p className="small" style={{ textAlign: 'center', maxWidth: 520 }}>
          Email delivery isn’t configured on this booth yet — requests are queued to a JSON
          file on the device and can be sent later from the admin page.
        </p>
      )}
    </div>
  );
}