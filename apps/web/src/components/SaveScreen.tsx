import { useEffect, useMemo, useState, type ReactElement } from 'react';
import type { PublicConfig, StoredPhoto } from '@boothstack/shared';
import type { BoothState } from '../App';
import { api } from '../lib/api';

interface Props {
  config: PublicConfig;
  booth: BoothState;
  patchBooth: (patch: Partial<BoothState>) => void;
  onRestart: () => void;
  /** Back to the camera (the "Try again" path clears the stored copy first). */
  onRetake: () => void;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Save screen: uploads the finished photo, then offers email delivery
 * (durable queue — see ADR 0004), local download, retry (clears the stored
 * copy and returns to the camera), and restart. Guest-facing copy stays on
 * the happy path: "Continue"/"Next Guest" are the primary actions and there
 * is no destructive "Delete"/"Skip" language — the old delete affordance is
 * folded into "Try again".
 */
export function SaveScreen({ config, booth, patchBooth, onRestart, onRetake }: Props): ReactElement {
  const localOnly = !api.capabilities.storage;
  const canShare = api.capabilities.sharing;
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<{ kind: 'ok' | 'err' | 'info'; text: string } | null>(null);
  const [uploading, setUploading] = useState(true);
  const [photo, setPhoto] = useState<StoredPhoto | null>(booth.photo);
  const [deleteToken, setDeleteToken] = useState<string | null>(null);

  // Upload the finished canvas once. The headless demo has no server, so it
  // creates a browser-local photo record and leaves storage/sharing disabled.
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
    if (localOnly) {
      const localPhoto: StoredPhoto = {
        id: `demo-${booth.sessionId}-${booth.seq}`,
        sessionId: booth.sessionId,
        seq: booth.seq,
        file: '',
        mime: 'image/jpeg',
        capturedAt: new Date().toISOString(),
        camera: {
          id: booth.cameraId || 'demo',
          kind: 'uvc',
          label: booth.cameraLabel || 'Demo camera (synthetic)',
          capabilities: { preview: true, stills: true, maxStill: { w: 1280, h: 720 } },
        },
        bytes: 0,
      };
      setPhoto(localPhoto);
      setUploading(false);
      setStatus({ kind: 'ok', text: 'Demo mode — ready to download.' });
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
    if (!photo || !canShare) return;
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
    a.download = `boothstack-${photo.id}.jpg`;
    a.click();
  };

  /**
   * Next guest: kick off an optional Immich upload for the finalized photo,
   * then reset the booth immediately. Immich is best-effort; the photo is
   * already stored on the booth and can be exported later from admin.
   */
  const nextGuest = () => {
    if (photo && canShare) {
      void api.uploadPhotoToImmich(photo.id).catch(() => {
        // Immich is optional; do not block the next guest on it.
      });
    }
    onRestart();
  };

  /**
   * Retry path: clears the uploaded copy (the old "delete" affordance, now
   * folded into retry so guests never see destructive language) and returns
   * to the camera. If clearing fails we stay put and say why — the guest is
   * never stranded with a photo they think is gone.
   */
  const retake = async () => {
    if (photo && deleteToken) {
      try {
        await api.deletePhoto(photo.id, deleteToken);
      } catch (err) {
        setStatus({
          kind: 'err',
          text: err instanceof Error ? err.message : 'Could not clear the last photo — please try again.',
        });
        return;
      }
    }
    onRetake();
  };

  return (
    <div className="screen save-screen">
      {previewUrl ? (
        <img className="save-photo" src={previewUrl} alt="Your BoothStack photo" />
      ) : (
        <div className="spinner" />
      )}

      {canShare && (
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
      )}

      <div className={`save-status${status ? ` ${status.kind}` : ''}`} role="status">
        {uploading ? 'Saving photo…' : status?.text}
      </div>

      <div className="save-actions">
        <button className="btn" onClick={download} disabled={!photo}>
          ⬇ Download
        </button>
        <button className="btn btn-ghost" onClick={() => void retake()} disabled={uploading}>
          ↺ Try again
        </button>
        <button className="btn btn-primary" onClick={nextGuest}>
          Next Guest →
        </button>
      </div>

      {localOnly ? (
        <p className="small" style={{ textAlign: 'center', maxWidth: 520 }}>
          Demo mode: photos stay in your browser. Saving to a Booth Server, email delivery, and Immich export require the Booth Server.
        </p>
      ) : (
        !config.smtp.enabled && (
          <p className="small" style={{ textAlign: 'center', maxWidth: 520 }}>
            Email delivery isn’t configured on this booth yet — requests are queued to a JSON
            file on the device and can be sent later from the admin page.
          </p>
        )
      )}
    </div>
  );
}