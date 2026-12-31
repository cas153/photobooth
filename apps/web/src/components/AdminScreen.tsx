import { useCallback, useEffect, useState, type ReactElement } from 'react';
import type { BackgroundItem, BehaviorConfig, EventMeta, PublicConfig, StickerPack, StoredPhoto, ThemePack } from '@boothstack/shared';
import { api } from '../lib/api';
import { listCameras } from '../lib/camera';
import { buildEventUrl } from '../lib/event-url';
import { CAMERA_EFFECTS } from '../lib/pipeline';
import { StageEditor } from './StageEditor';
import { PhotoTemplatePreview } from './PhotoTemplatePreview';
import { AttractPreview } from './AttractPreview';
import { ActiveBackdropPreview } from './ActiveBackdropPreview';

interface Props {
  config: PublicConfig;
  onConfigChanged: (cfg: PublicConfig) => void;
  onExit: () => void;
}

/** Flash message shown by the admin screen after an action. */
interface SaveState {
  kind: 'ok' | 'err';
  text: string;
}

/**
 * Admin page (route: #/admin). Gated by the admin code (default 0000).
 *
 * Event configuration and booth-global settings are separated:
 * - Event: selector + Manage panel, then Event Layout, Photo Library,
 *   Integrations and Guest Features.
 * - Global: Server (hostname), Admin (code) and Camera.
 */
export function AdminScreen({ config, onConfigChanged, onExit }: Props): ReactElement {
  const readOnly = !api.capabilities.adminWrites;
  const [code, setCode] = useState<string>('');
  const [unlocked, setUnlocked] = useState(readOnly);
  const [draft, setDraft] = useState<PublicConfig>(config);
  const [save, setSave] = useState<SaveState | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [showEventManager, setShowEventManager] = useState(false);
  const [eventTab, setEventTab] = useState<'attract' | 'guest' | 'templates' | 'photos' | 'export'>('attract');
  const [globalTab, setGlobalTab] = useState<'camera' | 'server' | 'admin'>('camera');

  const [cameras, setCameras] = useState<{ id: string; label: string }[]>([]);
  const [backdrops, setBackdrops] = useState<BackgroundItem[]>([]);
  const [themes, setThemes] = useState<ThemePack[]>([]);
  const [stickerPacks, setStickerPacks] = useState<StickerPack[]>([]);
  const [photos, setPhotos] = useState<StoredPhoto[]>([]);
  const [queue, setQueue] = useState<Awaited<ReturnType<typeof api.adminEmailQueue>>>([]);
  const [immichStatus, setImmichStatus] = useState<{ ok: boolean; message?: string; configured: boolean } | null>(null);
  // Events (booth-global list; the active one's config is what `draft` edits).
  const [events, setEvents] = useState<EventMeta[]>([]);
  const [newEventName, setNewEventName] = useState('');
  const [eventBusy, setEventBusy] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  // Booth-global server hostname (used for event links / phone QR).
  const [serverHostname, setServerHostname] = useState('');
  const [savedServerHostname, setSavedServerHostname] = useState('');

  const requireCode = useCallback(async (c: string): Promise<boolean> => {
    try {
      return await api.adminVerify(c);
    } catch {
      return false;
    }
  }, []);

  // Try the stored session code first (sessionStorage survives reloads within
  // the kiosk session but not across browser restarts — intentional).
  useEffect(() => {
    if (readOnly) return;
    const stored = sessionStorage.getItem('photobooth.admin');
    if (stored) {
      void requireCode(stored).then((ok) => {
        if (ok) {
          setUnlocked(true);
          setCode(stored);
        }
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refreshData = useCallback(async () => {
    if (!code && !readOnly) return;
    const [cams, bgs, ph, q, imm, ev, srv, th, sp] = await Promise.allSettled([
      listCameras(),
      api.getBackdrops(),
      api.adminListPhotos(code),
      api.adminEmailQueue(code),
      api.adminImmichStatus(code),
      api.adminListEvents(code),
      api.adminServerHostname(code),
      api.getThemes(),
      api.getStickerPacks(),
    ]);
    if (cams.status === 'fulfilled') setCameras(cams.value.map((c) => ({ id: c.id, label: c.label })));
    if (bgs.status === 'fulfilled') setBackdrops(bgs.value);
    if (ph.status === 'fulfilled') setPhotos(ph.value);
    if (q.status === 'fulfilled') setQueue(q.value);
    if (imm.status === 'fulfilled') setImmichStatus(imm.value);
    if (ev.status === 'fulfilled') setEvents(ev.value);
    if (srv.status === 'fulfilled') {
      setServerHostname(srv.value.hostname);
      setSavedServerHostname(srv.value.hostname);
    }
    if (th.status === 'fulfilled') setThemes(th.value);
    if (sp.status === 'fulfilled') setStickerPacks(sp.value);
  }, [code, readOnly]);

  useEffect(() => {
    if (unlocked) void refreshData();
  }, [unlocked, refreshData]);

  const login = async () => {
    setBusy('login');
    const ok = await requireCode(code);
    setBusy(null);
    if (ok) {
      setUnlocked(true);
      sessionStorage.setItem('photobooth.admin', code);
      setDraft(config);
      setSave(null); // clear any stale error from previous failed attempts
    } else {
      setSave({ kind: 'err', text: 'Wrong admin code.' });
    }
  };

  const saveConfig = async (patch: Record<string, unknown>) => {
    if (readOnly) return;
    setBusy('save');
    try {
      const next = await api.adminUpdateConfig(code, patch);
      // Merge only the patched keys from the server response so unsaved edits
      // in other fields (e.g. title/menu background) survive a save triggered
      // by another control such as the default-Backdrop select.
      setDraft((prev) => {
        const merged: Record<string, unknown> = { ...prev };
        for (const key of Object.keys(patch)) {
          const value = (next as Record<string, unknown>)[key];
          if (value !== undefined) merged[key] = value;
        }
        return merged as PublicConfig;
      });
      onConfigChanged(next);
      setSave({ kind: 'ok', text: 'Saved ✓' });
      window.setTimeout(() => setSave(null), 2000);
    } catch (err) {
      setSave({ kind: 'err', text: err instanceof Error ? err.message : 'Save failed' });
    } finally {
      setBusy(null);
    }
  };

  // ---- Event management (switch / create / delete) ----
  const flashSave = (kind: 'ok' | 'err', text: string) => {
    setSave({ kind, text });
    window.setTimeout(() => setSave(null), 2500);
  };

  const switchEvent = async (id: string) => {
    if (readOnly) return;
    setEventBusy(true);
    try {
      const res = await api.adminActivateEvent(code, id);
      setDraft(res.config);
      onConfigChanged(res.config);
      await refreshData(); // photos/queue/immich belong to the newly selected event
      flashSave('ok', 'Switched event ✓');
    } catch (err) {
      flashSave('err', err instanceof Error ? err.message : 'Switch failed');
    } finally {
      setEventBusy(false);
    }
  };

  const createEvent = async () => {
    if (readOnly) return;
    const name = newEventName.trim();
    if (!name) return;
    setEventBusy(true);
    try {
      const res = await api.adminCreateEvent(code, name);
      setDraft(res.config);
      onConfigChanged(res.config);
      setNewEventName('');
      await refreshData();
      flashSave('ok', `Created "${name}" ✓`);
    } catch (err) {
      flashSave('err', err instanceof Error ? err.message : 'Create failed');
    } finally {
      setEventBusy(false);
    }
  };

  const deleteEvent = async (ev: EventMeta) => {
    if (readOnly) return;
    const photoLabel = ev.photoCount === 1 ? '1 photo' : `${ev.photoCount} photos`;
    if (!window.confirm(`Delete event "${ev.name}" and its ${photoLabel}? This cannot be undone.`)) return;
    setEventBusy(true);
    try {
      const res = await api.adminDeleteEvent(code, ev.id);
      if (res.config) {
        // The deleted event was the active one — the booth moved to another.
        setDraft(res.config);
        onConfigChanged(res.config);
      }
      await refreshData();
      flashSave('ok', 'Event deleted ✓');
    } catch (err) {
      flashSave('err', err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setEventBusy(false);
    }
  };

  const copyEventLink = async (code: string) => {
    if (readOnly) return;
    try {
      await navigator.clipboard.writeText(buildEventUrl(code, serverHostname));
      setCopiedCode(code);
      window.setTimeout(() => setCopiedCode(null), 1500);
    } catch {
      // clipboard unavailable (non-secure context) — nothing to do
    }
  };

  const saveServerHostname = async () => {
    if (readOnly) return;
    if (serverHostname === savedServerHostname) return;
    setBusy('server');
    try {
      const res = await api.adminSetServerHostname(code, serverHostname);
      setServerHostname(res.hostname);
      setSavedServerHostname(res.hostname);
      flashSave('ok', 'Server hostname saved ✓');
    } catch (err) {
      flashSave('err', err instanceof Error ? err.message : 'Save failed');
    } finally {
      setBusy(null);
    }
  };

  if (!unlocked) {
    return (
      <div className="screen admin-screen">
        <div className="admin-card admin-login">
          <h2>Admin access</h2>
          <p className="small">Enter the admin code (default: 0000).</p>
          <div className="admin-field">
            <label htmlFor="admin-code">Admin code</label>
            <input
              id="admin-code"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void login()}
            />
          </div>
          {save && <div className={`save-status ${save.kind}`}>{save.text}</div>}
          <div style={{ display: 'flex', gap: '0.8rem' }}>
            <button className="btn btn-primary" onClick={() => void login()} disabled={busy === 'login' || !code}>
              Unlock
            </button>
            <button className="btn btn-ghost" onClick={onExit}>
              Back
            </button>
          </div>
        </div>
      </div>
    );
  }

  const behavior = draft.behavior;
  const setBehavior = (patch: Partial<BehaviorConfig>) => {
    const next = { ...draft.behavior, ...patch };
    setDraft({ ...draft, behavior: next });
    void saveConfig({ behavior: next });
  };

  const photoTemplates = draft.photoTemplates;

  const activeEvent = events.find((e) => e.active) ?? events[0];
  const activeEventId = activeEvent?.id ?? '';

  return (
    <div className="screen admin-screen">
      <div className="admin-header">
        <h1 style={{ margin: 0, fontSize: '1.5rem' }}>Admin</h1>
        <div style={{ display: 'flex', gap: '0.6rem' }}>
          {save && <span className={`save-status ${save.kind}`}>{save.text}</span>}
          <button className="btn btn-ghost" onClick={() => void refreshData()}>
            ↻ Refresh
          </button>
          <button className="btn btn-primary" onClick={onExit}>
            Done
          </button>
        </div>
      </div>

      {readOnly && (
        <div className="admin-readonly-banner" role="status">
          Read-only demo — event, export, and admin changes require the Booth Server. Camera controls are visible but disabled.
        </div>
      )}

      {/* ---- Row 1: Choose event ---- */}
      <section className="admin-row">
        <h2 className="admin-section-title">Choose event</h2>
        <div className="admin-event-bar">
        <div className="admin-field admin-event-select">
          <label htmlFor="a-event">Event</label>
          <select
            id="a-event"
            value={activeEventId}
            disabled={eventBusy || events.length === 0 || readOnly}
            onChange={(e) => void switchEvent(e.target.value)}
          >
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.name}
              </option>
            ))}
          </select>
        </div>
        <button className="btn btn-ghost" disabled={readOnly} onClick={() => setShowEventManager((v) => !v)}>
          Manage
        </button>
      </div>

      {/* ---- Event selection / management panel ---- */}
      {showEventManager && !readOnly && (
        <div className="admin-card">
          <h2>Manage events</h2>
          <p className="small">
            Each event keeps its own appearance, behaviour and photo library. The active event is the
            one selected in this browser right now.
          </p>
          <ul className="event-list">
            {events.map((ev) => (
              <li key={ev.id} className={`event-row${ev.active ? ' active' : ''}`}>
                <div className="event-info">
                  <span className="event-name">{ev.name}</span>
                  <span className="small">
                    {ev.photoCount} photo{ev.photoCount === 1 ? '' : 's'}
                    {' · '}
                    <button
                      className="event-code"
                      onClick={() => void copyEventLink(ev.code)}
                      title="Copy this event's link"
                    >
                      /e/{ev.code}
                      {copiedCode === ev.code ? ' ✓' : ''}
                    </button>
                  </span>
                </div>
                {ev.active ? (
                  <span className="event-badge">Active</span>
                ) : (
                  <button className="btn btn-ghost" disabled={eventBusy} onClick={() => void switchEvent(ev.id)}>
                    Switch
                  </button>
                )}
                <button
                  className="btn btn-ghost event-delete"
                  disabled={eventBusy || events.length <= 1}
                  onClick={() => void deleteEvent(ev)}
                  title={events.length <= 1 ? 'Cannot delete the last event' : 'Delete this event and its photos'}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
          <div className="admin-field">
            <label htmlFor="a-newevent">New event</label>
            <div className="event-create">
              <input
                id="a-newevent"
                type="text"
                placeholder="e.g. Sarah's Wedding"
                value={newEventName}
                onChange={(e) => setNewEventName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void createEvent();
                }}
              />
              <button
                className="btn btn-primary"
                disabled={eventBusy || !newEventName.trim()}
                onClick={() => void createEvent()}
              >
                Create
              </button>
            </div>
            <p className="small">Copies the current settings under a new name and becomes active.</p>
          </div>
        </div>
      )}
      </section>

      {/* ---- Row 2: Edit Event ---- */}
      <section className="admin-row">
        <h2 className="admin-section-title">Edit Event</h2>
        <div className="admin-tabs" role="tablist" aria-label="Edit event sections">
          <button
            className={`admin-tab${eventTab === 'attract' ? ' active' : ''}`}
            role="tab"
            aria-selected={eventTab === 'attract'}
            onClick={() => setEventTab('attract')}
          >
            Attract Screen
          </button>
          <button
            className={`admin-tab${eventTab === 'guest' ? ' active' : ''}`}
            role="tab"
            aria-selected={eventTab === 'guest'}
            onClick={() => setEventTab('guest')}
          >
            Guest Features
          </button>
          <button
            className={`admin-tab${eventTab === 'templates' ? ' active' : ''}`}
            role="tab"
            aria-selected={eventTab === 'templates'}
            onClick={() => setEventTab('templates')}
          >
            Photo Templates
          </button>
          <button
            className={`admin-tab${eventTab === 'photos' ? ' active' : ''}`}
            role="tab"
            aria-selected={eventTab === 'photos'}
            onClick={() => setEventTab('photos')}
          >
            View Photos
          </button>
          <button
            className={`admin-tab${eventTab === 'export' ? ' active' : ''}`}
            role="tab"
            aria-selected={eventTab === 'export'}
            onClick={() => setEventTab('export')}
          >
            Export Settings
          </button>
        </div>

        <fieldset disabled={readOnly} className="admin-readonly-fieldset">
        {eventTab === 'attract' && (
          <>
            {/* ---- Event preview ---- */}
      <div className="admin-card">
        <h2>Preview</h2>
        <div className="admin-preview-grid">
          <div className="admin-preview-panel">
            <h3>Attract screen</h3>
            <AttractPreview config={draft} showQr={api.capabilities.server} />
          </div>
          <div className="admin-preview-panel">
            <h3>Active Backdrop</h3>
            <ActiveBackdropPreview
              backdropId={behavior.defaultBackdropId}
              backdrops={backdrops}
            />
          </div>
        </div>
      </div>

      {/* ---- Event Layout ---- */}
      <div className="admin-card">
        <h2>Event Layout</h2>
        <div className="admin-field">
          <label htmlFor="a-title">Title text</label>
          <input
            id="a-title"
            type="text"
            value={draft.title}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            onBlur={() => void saveConfig({ title: draft.title })}
          />
        </div>
        <div className="admin-grid-3">
          <div className="admin-field">
            <label htmlFor="a-primary">Button Color</label>
            <input
              id="a-primary"
              type="color"
              value={draft.theme.primary}
              onChange={(e) => setDraft({ ...draft, theme: { ...draft.theme, primary: e.target.value } })}
              onBlur={() => void saveConfig({ theme: draft.theme })}
            />
          </div>
          <div className="admin-field">
            <label htmlFor="a-text">Text Color</label>
            <input
              id="a-text"
              type="color"
              value={draft.theme.text}
              onChange={(e) => setDraft({ ...draft, theme: { ...draft.theme, text: e.target.value } })}
              onBlur={() => void saveConfig({ theme: draft.theme })}
            />
          </div>
          <div className="admin-field">
            <label htmlFor="a-accent">Highlight Color</label>
            <input
              id="a-accent"
              type="color"
              value={draft.theme.accent}
              onChange={(e) => setDraft({ ...draft, theme: { ...draft.theme, accent: e.target.value } })}
              onBlur={() => void saveConfig({ theme: draft.theme })}
            />
          </div>
        </div>
        <div className="admin-field">
          <label htmlFor="a-menumenu">Menu background (color/gradient or Backdrop image)</label>
          <input
            id="a-menumenu"
            type="text"
            value={draft.theme.menuBackground}
            onChange={(e) => setDraft({ ...draft, theme: { ...draft.theme, menuBackground: e.target.value } })}
            onBlur={() => void saveConfig({ theme: draft.theme })}
          />
          {backdrops.length > 0 && (
            <select
              value=""
              onChange={(e) => {
                if (!e.target.value) return;
                const next = { ...draft.theme, menuBackground: e.target.value };
                setDraft({ ...draft, theme: next });
                void saveConfig({ theme: next });
              }}
              aria-label="Pick a Background image"
            >
              <option value="">…or pick a Background image</option>
              {backdrops.map((b) => (
                <option key={b.id} value={b.url}>
                  {b.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>
          </>
        )}

        {eventTab === 'photos' && (
          <div className="admin-card">
        <h2>Photo Library</h2>
        <p className="small">{photos.length} photo{photos.length === 1 ? '' : 's'}</p>
        {photos.length === 0 && <p className="small">No photos yet.</p>}
        <div style={{ maxHeight: 320, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {photos.slice(0, 50).map((p) => (
            <div key={p.id} className="admin-photo-row">
              <img src={p.file} alt="" loading="lazy" />
              <span className="meta">
                {p.capturedAt.replace('T', ' ').slice(0, 19)} · {p.camera.label} · {(p.bytes / 1024).toFixed(0)} KB
                {p.immichAssetId ? ' · ✓ Immich' : ''}
              </span>
              <button
                className="btn btn-danger"
                style={{ minHeight: 44, padding: '0.4rem 0.8rem' }}
                onClick={async () => {
                  try {
                    await api.adminDeletePhoto(code, p.id);
                    void refreshData();
                  } catch (err) {
                    setSave({ kind: 'err', text: err instanceof Error ? err.message : 'Delete failed' });
                  }
                }}
              >
                Delete
              </button>
            </div>
          ))}
        </div>
      </div>
        )}

        {eventTab === 'export' && (
          <div className="admin-card">
        <h2>Integrations</h2>

        <div className="admin-subsection">
          <h3>
            Immich export{' '}
            {immichStatus && (
              <span className={`status-pill ${immichStatus.ok ? 'ok' : immichStatus.configured ? 'warn' : 'err'}`}>
                {immichStatus.ok ? 'connected' : immichStatus.configured ? 'unreachable' : 'not configured'}
              </span>
            )}
          </h3>
          <p className="small">
            API key comes from the <code>IMMICH_API_KEY</code> env var (never stored in config).
            Set <code>IMMICH_BASE_URL</code> there or below; album ID is configured per event below.
          </p>
          <div className="admin-toggle-row">
            <span>Enable Immich export</span>
            <button
              className={`toggle${draft.immich.enabled ? ' on' : ''}`}
              role="switch"
              aria-checked={draft.immich.enabled}
              onClick={() => {
                const next = { ...draft.immich, enabled: !draft.immich.enabled };
                setDraft({ ...draft, immich: next });
                void saveConfig({ immich: next });
              }}
            />
          </div>
          <div className="admin-grid-2">
            <div className="admin-field">
              <label htmlFor="a-immich-url">Base URL</label>
              <input
                id="a-immich-url"
                type="text"
                placeholder="http://immich-host:2283"
                value={draft.immich.baseUrl}
                onChange={(e) => setDraft({ ...draft, immich: { ...draft.immich, baseUrl: e.target.value } })}
                onBlur={() => void saveConfig({ immich: draft.immich })}
              />
            </div>
            <div className="admin-field">
              <label htmlFor="a-immich-album">Album ID (this event)</label>
              <input
                id="a-immich-album"
                type="text"
                value={draft.immich.albumId}
                onChange={(e) => setDraft({ ...draft, immich: { ...draft.immich, albumId: e.target.value } })}
                onBlur={() => void saveConfig({ immich: draft.immich })}
              />
            </div>
          </div>
          <div style={{ display: 'flex', gap: '0.8rem', flexWrap: 'wrap' }}>
            <button className="btn" disabled={busy === 'immich'} onClick={async () => {
              setBusy('immich');
              try {
                const st = await api.adminImmichStatus(code);
                setImmichStatus(st);
              } finally {
                setBusy(null);
              }
            }}>
              Test connection
            </button>
            <button className="btn btn-accent" disabled={busy === 'export'} onClick={async () => {
              setBusy('export');
              try {
                const res = await api.adminExportImmich(code);
                setSave({ kind: 'ok', text: `Immich: ${res.uploaded} uploaded, ${res.duplicates} duplicates, ${res.failed.length} failed, ${res.albumAdded} added to album.` });
                void refreshData();
              } catch (err) {
                setSave({ kind: 'err', text: err instanceof Error ? err.message : 'Export failed' });
              } finally {
                setBusy(null);
              }
            }}>
              ⬆ Export all photos now
            </button>
          </div>
        </div>

        <div className="admin-subsection">
          <h3>Email delivery</h3>
          <p className="small">
            SMTP credentials come from env (<code>SMTP_HOST/PORT/USER/PASS/FROM</code>). Without
            them, guest requests queue to <code>data/email-queue.json</code> for later sending.
          </p>
          <div className="admin-toggle-row">
            <span>Email enabled</span>
            <button
              className={`toggle${draft.smtp.enabled ? ' on' : ''}`}
              role="switch"
              aria-checked={draft.smtp.enabled}
              onClick={() => {
                const next = { ...draft.smtp, enabled: !draft.smtp.enabled };
                setDraft({ ...draft, smtp: next });
                void saveConfig({ smtp: next });
              }}
            />
          </div>
          <div className="admin-field">
            <label htmlFor="a-smtp-from">From</label>
            <input
              id="a-smtp-from"
              type="text"
              placeholder="booth@example.com"
              value={draft.smtp.from}
              onChange={(e) => setDraft({ ...draft, smtp: { ...draft.smtp, from: e.target.value } })}
              onBlur={() => void saveConfig({ smtp: draft.smtp })}
            />
          </div>
          <div className="admin-field">
            <label htmlFor="a-smtp-subject">Subject</label>
            <input
              id="a-smtp-subject"
              type="text"
              value={draft.smtp.subject}
              onChange={(e) => setDraft({ ...draft, smtp: { ...draft.smtp, subject: e.target.value } })}
              onBlur={() => void saveConfig({ smtp: draft.smtp })}
            />
          </div>
          <div style={{ display: 'flex', gap: '0.8rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <span className="small">Queue: {queue.length} ({queue.filter((q) => q.status === 'sent').length} sent)</span>
            <button className="btn" disabled={busy === 'flush'} onClick={async () => {
              setBusy('flush');
              try {
                const res = await api.adminFlushEmails(code);
                setSave({ kind: 'ok', text: `Flushed ${res.flushed} queue entries.` });
                void refreshData();
              } finally {
                setBusy(null);
              }
            }}>
              ✉ Flush queue (retry)
            </button>
          </div>
          {queue.length > 0 && (
            <div style={{ maxHeight: 180, overflowY: 'auto' }}>
              {queue.slice(-20).reverse().map((q) => (
                <div key={q.id} className="admin-photo-row" style={{ background: 'transparent', padding: '0.3rem 0' }}>
                  <span className={`status-pill ${q.status === 'sent' ? 'ok' : q.status === 'failed' ? 'err' : 'warn'}`}>
                    {q.status}
                  </span>
                  <span className="meta">{q.email} → {q.photoId}{q.lastError ? ` (${q.lastError})` : ''}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
        )}

        {eventTab === 'guest' && (
          <div className="admin-card">
        <h2>Guest Features</h2>

        <div className="admin-subsection">
          <h3>Guest options</h3>
          <div className="admin-toggle-row">
            <span>Camera Effects</span>
            <button
              className={`toggle${behavior.cameraEffectsEnabled ? ' on' : ''}`}
              role="switch"
              aria-checked={behavior.cameraEffectsEnabled}
              onClick={() => setBehavior({ cameraEffectsEnabled: !behavior.cameraEffectsEnabled })}
            />
          </div>
          <div className="admin-toggle-row">
            <span>Stickers</span>
            <button
              className={`toggle${behavior.stickersEnabled ? ' on' : ''}`}
              role="switch"
              aria-checked={behavior.stickersEnabled}
              onClick={() => setBehavior({ stickersEnabled: !behavior.stickersEnabled })}
            />
          </div>
          <div className="admin-toggle-row">
            <span>Guests can change Backdrop</span>
            <button
              className={`toggle${behavior.backdropChangeAllowed ? ' on' : ''}`}
              role="switch"
              aria-checked={behavior.backdropChangeAllowed}
              onClick={() => setBehavior({ backdropChangeAllowed: !behavior.backdropChangeAllowed })}
            />
          </div>
          <div className="admin-toggle-row">
            <span>Auto-snap photos</span>
            <button
              className={`toggle${behavior.autoSnap ? ' on' : ''}`}
              role="switch"
              aria-checked={behavior.autoSnap}
              onClick={() => setBehavior({ autoSnap: !behavior.autoSnap })}
            />
          </div>
          <div className="admin-grid-2">
            <div className="admin-field">
              <label htmlFor="a-bgdefault">Default Backdrop</label>
              <select
                id="a-bgdefault"
                value={behavior.defaultBackdropId}
                onChange={(e) => setBehavior({ defaultBackdropId: e.target.value })}
              >
                <option value="none">None</option>
                {backdrops.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="admin-field">
              <label htmlFor="a-countdown">Snapshot countdown (seconds)</label>
              <input
                id="a-countdown"
                type="number"
                min={1}
                max={10}
                value={behavior.countdownSeconds}
                onChange={(e) => setBehavior({ countdownSeconds: Math.max(1, Math.min(10, Number(e.target.value) || 3)) })}
              />
              <p className="small">Counts down from this number to 1 (e.g. 5 → 5-4-3-2-1).</p>
            </div>
          </div>
        </div>

        <div className="admin-subsection">
          <h3>Backdrop replacement</h3>
          <div className="admin-toggle-row">
            <span>AI Cutout (MediaPipe)</span>
            <button
              className={`toggle${behavior.aiSegmentationEnabled ? ' on' : ''}`}
              role="switch"
              aria-checked={behavior.aiSegmentationEnabled}
              onClick={() => setBehavior({ aiSegmentationEnabled: !behavior.aiSegmentationEnabled })}
            />
          </div>
          <div className="admin-field">
            <label htmlFor="a-bgmode">Default Cutout method</label>
            <select
              id="a-bgmode"
              value={behavior.defaultCutoutMode}
              onChange={(e) =>
                setBehavior({ defaultCutoutMode: e.target.value as BehaviorConfig['defaultCutoutMode'] })
              }
            >
              <option value="none">None (original camera)</option>
              <option value="chroma">Chroma key (green screen)</option>
              <option value="ai">AI Cutout (MediaPipe)</option>
            </select>
          </div>
          <p className="small">
            <b>How AI Cutout works:</b> there is no model to install — on first
            use the booth downloads Google's MediaPipe Selfie Segmenter (WASM
            runtime + model) from public CDNs, so the device needs internet that
            first time. If the download fails (offline, blocked CDN) the booth
            falls back to chroma key automatically — photos never fail. For an
            offline kiosk, host the WASM files and <code>selfie_segmenter.tflite</code>{' '}
            yourself and point <code>apps/web/src/lib/segmenter.ts</code> at them
            (README → AI Cutout).
          </p>
        </div>

      </div>
        )}

        {eventTab === 'templates' && (
          <div className="admin-card">
            <h2>Photo Templates</h2>
        <div className="admin-subsection">
          <h3>Photo templates</h3>
          <div className="admin-field">
            <label htmlFor="a-theme-pack">Active theme pack</label>
            <select
              id="a-theme-pack"
              value={photoTemplates.activeThemePackId}
              onChange={(e) => {
                const activeThemePackId = e.target.value;
                const next = { ...photoTemplates, activeThemePackId, activeTemplateIds: [] };
                setDraft({ ...draft, photoTemplates: next });
                void saveConfig({ photoTemplates: next });
              }}
            >
              <option value="">All packs</option>
              {themes.map((theme) => (
                <option key={theme.id} value={theme.id}>
                  {theme.name}
                </option>
              ))}
            </select>
            <p className="small">
              Guests pick from the active Photo templates. The template sets the theme and Backdrop.
            </p>
          </div>

          {themes.length === 0 ? (
            <p className="small">No theme packs found. Add themes/&lt;pack&gt;/theme.json.</p>
          ) : (
            (photoTemplates.activeThemePackId
              ? themes.filter((theme) => theme.id === photoTemplates.activeThemePackId)
              : themes
            ).map((theme) => (
              <div key={theme.id} className="photo-template-pack">
                <h4>{theme.name}</h4>
                {theme.photoTemplates.length === 0 ? (
                  <p className="small">No Photo templates in this pack.</p>
                ) : (
                  theme.photoTemplates.map((template) => {
                    const active =
                      photoTemplates.activeTemplateIds.length === 0
                        ? photoTemplates.activeThemePackId !== '' &&
                          photoTemplates.activeThemePackId === theme.id
                        : photoTemplates.activeTemplateIds.includes(template.id);
                    const toggle = () => {
                      let nextIds: string[];
                      if (photoTemplates.activeTemplateIds.length === 0) {
                        if (photoTemplates.activeThemePackId) {
                          const base = themes
                            .filter((t) => t.id === photoTemplates.activeThemePackId)
                            .flatMap((t) => t.photoTemplates.map((c) => c.id));
                          nextIds = active
                            ? base.filter((id) => id !== template.id)
                            : [...base, template.id];
                        } else {
                          nextIds = [template.id];
                        }
                      } else {
                        nextIds = active
                          ? photoTemplates.activeTemplateIds.filter((id) => id !== template.id)
                          : [...photoTemplates.activeTemplateIds, template.id];
                      }
                      const next = { ...photoTemplates, activeTemplateIds: nextIds };
                      setDraft({ ...draft, photoTemplates: next });
                      void saveConfig({ photoTemplates: next });
                    };
                    return (
                      <div key={template.id} className="photo-template-row">
                        <div className="photo-template-thumb">
                          <PhotoTemplatePreview template={template} />
                        </div>
                        <div className="photo-template-meta">
                          <div className="admin-toggle-row">
                            <span>
                              {template.name}{' '}
                              <span className="meta">
                                ({template.photos.length} photo{template.photos.length === 1 ? '' : 's'})
                              </span>
                            </span>
                            <button
                              className={`toggle${active ? ' on' : ''}`}
                              role="switch"
                              aria-checked={active}
                              onClick={toggle}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            ))
          )}
        </div>

            <div className="admin-subsection">
              <h3>Sticker Packs</h3>
              <p className="small">
                Enable the sticker packs guests can use. Disabled packs are hidden from the sticker tray.
              </p>
              {stickerPacks.length === 0 ? (
                <p className="small">No sticker packs found. Add stickers under stickers/&lt;pack&gt;/.</p>
              ) : (
                stickerPacks.map((pack) => {
                  const activeIds = draft.stickerPacks?.activePackIds;
                  const active = activeIds === undefined ? true : activeIds.includes(pack.id);
                  const toggle = () => {
                    let nextIds: string[];
                    if (activeIds === undefined) {
                      nextIds = stickerPacks.map((p) => p.id).filter((id) => id !== pack.id);
                    } else {
                      nextIds = active
                        ? activeIds.filter((id) => id !== pack.id)
                        : [...activeIds, pack.id];
                    }
                    const next = { activePackIds: nextIds };
                    setDraft({ ...draft, stickerPacks: next });
                    void saveConfig({ stickerPacks: next });
                  };
                  return (
                    <div key={pack.id} className="admin-toggle-row">
                      <span>
                        {pack.name}{' '}
                        <span className="meta">
                          ({pack.stickers.length} sticker{pack.stickers.length === 1 ? '' : 's'})
                        </span>
                      </span>
                      <button
                        className={`toggle${active ? ' on' : ''}`}
                        role="switch"
                        aria-checked={active}
                        onClick={toggle}
                      />
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
        </fieldset>
      </section>

      {/* ---- Row 3: Global settings ---- */}
      <section className="admin-row">
        <h2 className="admin-section-title">Global settings</h2>
        <div className="admin-tabs" role="tablist" aria-label="Global settings sections">
          <button
            className={`admin-tab${globalTab === 'camera' ? ' active' : ''}`}
            role="tab"
            aria-selected={globalTab === 'camera'}
            onClick={() => setGlobalTab('camera')}
          >
            Camera
          </button>
          <button
            className={`admin-tab${globalTab === 'server' ? ' active' : ''}`}
            role="tab"
            aria-selected={globalTab === 'server'}
            onClick={() => setGlobalTab('server')}
          >
            Server
          </button>
          <button
            className={`admin-tab${globalTab === 'admin' ? ' active' : ''}`}
            role="tab"
            aria-selected={globalTab === 'admin'}
            onClick={() => setGlobalTab('admin')}
          >
            Admin access
          </button>
        </div>

        <fieldset disabled={readOnly} className="admin-readonly-fieldset">
        {globalTab === 'server' && (
          <div className="admin-card">
        <h2>Server</h2>
        <div className="admin-field">
          <label htmlFor="a-server-hostname">Server hostname</label>
          <input
            id="a-server-hostname"
            type="text"
            placeholder="boothstack.example.com or https://booth.example.com"
            value={serverHostname}
            onChange={(e) => setServerHostname(e.target.value)}
            onBlur={() => void saveServerHostname()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void saveServerHostname();
            }}
          />
          <p className="small">
            Used for event links and the “Open On Your Phone” QR code. Leave blank to use this page's origin.
          </p>
        </div>
      </div>
        )}

        {globalTab === 'admin' && (
          <div className="admin-card">
        <h2>Admin access</h2>
        <ChangeCodeForm code={code} onCodeChanged={(c) => { setCode(c); sessionStorage.setItem('photobooth.admin', c); }} />
      </div>
        )}

        {globalTab === 'camera' && (
          <div className="admin-card">
        <h2>Camera</h2>
        <div className="admin-field">
          <label htmlFor="a-cam">Camera source</label>
          <select
            id="a-cam"
            value={draft.camera.deviceId}
            onChange={(e) => {
              const next = { ...draft.camera, deviceId: e.target.value };
              setDraft({ ...draft, camera: next });
              void saveConfig({ camera: next });
            }}
          >
            <option value="">Browser default (front camera)</option>
            {cameras.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
          <p className="small">
            Sony A7C II / ZV-1(II): set the camera to <b>USB Streaming</b> mode and it appears
            here as a UVC webcam. (A7R III has no UVC mode — see ADR 0002.)
          </p>
        </div>
        <div className="admin-toggle-row">
          <span>Mirror preview &amp; capture</span>
          <button
            className={`toggle${draft.camera.mirror ? ' on' : ''}`}
            role="switch"
            aria-checked={draft.camera.mirror}
            onClick={() => {
              const next = { ...draft.camera, mirror: !draft.camera.mirror };
              setDraft({ ...draft, camera: next });
              void saveConfig({ camera: next });
            }}
          />
        </div>
        <div className="admin-field">
          <label htmlFor="a-camfilter">Default Camera Effect</label>
          <select
            id="a-camfilter"
            value={draft.camera.defaultCameraEffect}
            onChange={(e) => {
              const next = { ...draft.camera, defaultCameraEffect: e.target.value };
              setDraft({ ...draft, camera: next });
              void saveConfig({ camera: next });
            }}
          >
            {CAMERA_EFFECTS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
        </div>

        <div className="admin-subsection">
          <h3>Stage — brightness, chroma key &amp; AI Cutout</h3>
          <p className="small">
            Tuned here against the <b>live camera feed</b> (same device + mirroring guests get)
            and applied to <b>every</b> photo — guests keep only their Camera Effects. The preview
            runs the same pipeline as the booth, so WYSIWYG.
          </p>
          <StageEditor
            behavior={draft.behavior}
            camera={draft.camera}
            backdrops={backdrops}
            onCommit={(patch) => void saveConfig({ behavior: patch })}
          />
        </div>
      </div>
        )}
        </fieldset>
      </section>
    </div>
  );
}

function ChangeCodeForm({ code, onCodeChanged }: { code: string; onCodeChanged: (c: string) => void }) {
  const [next, setNext] = useState('');
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  return (
    <>
      <div className="admin-field">
        <label htmlFor="a-newcode">New code (4–12 digits)</label>
        <input
          id="a-newcode"
          type="password"
          inputMode="numeric"
          value={next}
          onChange={(e) => setNext(e.target.value)}
          autoComplete="off"
        />
      </div>
      {msg && <div className={`save-status ${msg.kind}`}>{msg.text}</div>}
      <button
        className="btn"
        disabled={next.length < 4}
        onClick={async () => {
          try {
            await api.adminSetCode(code, next);
            onCodeChanged(next);
            setNext('');
            setMsg({ kind: 'ok', text: 'Admin code updated ✓' });
          } catch (err) {
            setMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Failed' });
          }
        }}
      >
        Update code
      </button>
    </>
  );
}