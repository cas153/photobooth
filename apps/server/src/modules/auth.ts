import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';

/** Hash the admin code with sha256 (the stored value is never the plain code). */
export function hashAdminCode(code: string): string {
  return createHash('sha256').update(code).digest('hex');
}

/** Verify a plain admin code against a stored sha256 hash. */
export function verifyAdminCode(code: string, hash: string): boolean {
  const a = Buffer.from(hashAdminCode(code), 'utf8');
  const b = Buffer.from(hash, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Input for the admin auth gate: where the booth-global code hash lives. */
export interface AdminCodeValidator {
  hash(): string;
}

/**
 * Install the global admin gate: every /api/admin/* request must carry a
 * valid `x-admin-code` header. Register before the admin routes.
 */
export function installAdminAuth(app: FastifyInstance, validator: AdminCodeValidator): void {
  app.addHook('preHandler', async (req, reply) => {
    if (!req.url.startsWith('/api/admin/')) return;
    const code = req.headers['x-admin-code'];
    if (typeof code !== 'string' || !verifyAdminCode(code, validator.hash())) {
      await reply.code(401).send({ error: 'unauthorized', message: 'valid x-admin-code header required' });
    }
  });
}
