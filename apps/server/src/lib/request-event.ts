import type { FastifyReply, FastifyRequest } from 'fastify';

/** Cookie that carries the current user's selected event id. */
export const EVENT_COOKIE = 'pb_event';

/** Parse a named cookie out of the request's Cookie header. */
export function readCookie(req: FastifyRequest, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    if (key === name) return decodeURIComponent(part.slice(eq + 1).trim());
  }
  return undefined;
}

/**
 * The event id selected by the current user. The cookie is the primary source;
 * `x-event-id` is a header fallback for non-browser clients and tests.
 */
export function eventIdFromRequest(req: FastifyRequest): string | undefined {
  const cookie = readCookie(req, EVENT_COOKIE);
  if (cookie) return cookie;
  const header = req.headers['x-event-id'];
  if (typeof header === 'string' && header.trim()) return header.trim();
  return undefined;
}

/** Persist the user's event selection in a cookie (per-browser user state). */
export function setEventCookie(reply: FastifyReply, eventId: string): void {
  reply.header('Set-Cookie', `${EVENT_COOKIE}=${encodeURIComponent(eventId)}; Path=/; SameSite=Lax`);
}
