/** Admin API: auth, config edits, code, photos, email queue, Immich, events. */

import type {
  EmailFlushResult,
  EmailQueueEntry,
  EventActivateResult,
  EventCreateResult,
  EventDeleteResult,
  EventMeta,
  ImmichExportResult,
  ImmichStatusResult,
  PublicConfig,
  ServerInfo,
  StoredPhoto,
} from '@boothstack/shared';
import { getJson, parseJson } from './client';

/** Admin API contract for Booth Server administration and event management. */
export interface AdminApi {
  adminVerify(code: string): Promise<boolean>;
  adminUpdateConfig(code: string, patch: Record<string, unknown>): Promise<PublicConfig>;
  adminSetCode(code: string, newCode: string): Promise<void>;
  adminListPhotos(code: string): Promise<StoredPhoto[]>;
  adminDeletePhoto(code: string, id: string): Promise<void>;
  adminEmailQueue(code: string): Promise<EmailQueueEntry[]>;
  adminFlushEmails(code: string): Promise<EmailFlushResult>;
  adminImmichStatus(code: string): Promise<ImmichStatusResult>;
  adminExportImmich(code: string): Promise<ImmichExportResult>;
  adminServerHostname(code: string): Promise<ServerInfo>;
  adminSetServerHostname(code: string, hostname: string): Promise<ServerInfo>;
  adminListEvents(code: string): Promise<EventMeta[]>;
  adminCreateEvent(code: string, name: string): Promise<EventCreateResult>;
  adminActivateEvent(code: string, id: string): Promise<EventActivateResult>;
  adminDeleteEvent(code: string, id: string): Promise<EventDeleteResult>;
}

function adminHeaders(code: string): HeadersInit {
  return { 'x-admin-code': code };
}

function jsonHeaders(code: string): HeadersInit {
  return { ...adminHeaders(code), 'Content-Type': 'application/json' };
}

/** Real Booth Server implementation of the Admin API. */
export const adminApi: AdminApi = {
  async adminVerify(code) {
    const res = await fetch('/api/admin/verify', { method: 'POST', headers: adminHeaders(code) });
    return res.ok;
  },

  async adminUpdateConfig(code, patch) {
    const res = await fetch('/api/admin/config', {
      method: 'PUT',
      headers: jsonHeaders(code),
      body: JSON.stringify(patch),
    });
    return parseJson<PublicConfig>(res);
  },

  async adminSetCode(code, newCode) {
    const res = await fetch('/api/admin/code', {
      method: 'POST',
      headers: jsonHeaders(code),
      body: JSON.stringify({ code: newCode }),
    });
    await parseJson<{ ok: boolean }>(res);
  },

  adminListPhotos: (code) => getJson<StoredPhoto[]>('/api/admin/photos', { headers: adminHeaders(code) }),

  async adminDeletePhoto(code, id) {
    const res = await fetch(`/api/admin/photos/${id}`, {
      method: 'DELETE',
      headers: adminHeaders(code),
    });
    await parseJson<{ ok: boolean }>(res);
  },

  adminEmailQueue: (code) =>
    getJson<EmailQueueEntry[]>('/api/admin/email-queue', { headers: adminHeaders(code) }),

  async adminFlushEmails(code) {
    const res = await fetch('/api/admin/email-queue/flush', {
      method: 'POST',
      headers: adminHeaders(code),
    });
    return parseJson<EmailFlushResult>(res);
  },

  adminImmichStatus: (code) =>
    getJson<ImmichStatusResult>('/api/admin/immich/status', { headers: adminHeaders(code) }),

  async adminExportImmich(code) {
    const res = await fetch('/api/admin/immich/export', {
      method: 'POST',
      headers: adminHeaders(code),
    });
    return parseJson<ImmichExportResult>(res);
  },

  adminServerHostname: (code) =>
    getJson<ServerInfo>('/api/admin/server', { headers: adminHeaders(code) }),

  async adminSetServerHostname(code, hostname) {
    const res = await fetch('/api/admin/server', {
      method: 'PUT',
      headers: jsonHeaders(code),
      body: JSON.stringify({ hostname }),
    });
    return parseJson<ServerInfo>(res);
  },

  adminListEvents: (code) =>
    getJson<EventMeta[]>('/api/admin/events', { headers: adminHeaders(code) }),

  async adminCreateEvent(code, name) {
    const res = await fetch('/api/admin/events', {
      method: 'POST',
      headers: jsonHeaders(code),
      body: JSON.stringify({ name }),
    });
    return parseJson<EventCreateResult>(res);
  },

  async adminActivateEvent(code, id) {
    const res = await fetch(`/api/admin/events/${id}/activate`, {
      method: 'POST',
      headers: adminHeaders(code),
    });
    return parseJson<EventActivateResult>(res);
  },

  async adminDeleteEvent(code, id) {
    const res = await fetch(`/api/admin/events/${id}`, {
      method: 'DELETE',
      headers: adminHeaders(code),
    });
    return parseJson<EventDeleteResult>(res);
  },
};
