import nodemailer, { type Transporter } from 'nodemailer';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { EmailQueueEntry, SmtpConfig } from '@photobooth/shared';

export interface SmtpEnv {
  host?: string;
  port?: string;
  user?: string;
  pass?: string;
  from?: string;
}

/**
 * SMTP sender built from env vars (SMTP_HOST/PORT/USER/PASS/FROM).
 * Without env config, deliver() reports not-configured and the queue entry
 * stays pending for a later flush — emails are never lost (ADR 0004).
 */
export class SmtpSender {
  private transporter: Transporter | null = null;
  private readonly configured: boolean;

  constructor(
    private readonly config: SmtpConfig,
    private readonly env: SmtpEnv,
    private readonly photosDir: string,
  ) {
    // Only the host is required to build a transport; the From address is
    // resolved at send time (admin config → SMTP_FROM → localhost fallback).
    this.configured = Boolean(env.host);
    if (this.configured) {
      this.transporter = nodemailer.createTransport({
        host: env.host,
        port: Number(env.port ?? 587),
        secure: Number(env.port ?? 587) === 465,
        auth: env.user ? { user: env.user, pass: env.pass ?? '' } : undefined,
      });
    }
  }

  get isConfigured(): boolean {
    return this.configured;
  }

  /**
   * Deliver one queued entry. Returns {ok:true} on success, or
   * {ok:false, reason} — caller persists the status either way.
   */
  async deliver(entry: EmailQueueEntry): Promise<{ ok: boolean; reason?: string }> {
    if (!this.configured || !this.transporter) {
      return { ok: false, reason: 'SMTP not configured (set the SMTP_HOST env var)' };
    }
    if (!this.config.enabled) {
      return { ok: false, reason: 'Email disabled in admin settings' };
    }
    const filePath = join(this.photosDir, entry.photoFile.split('/').pop() ?? '');
    let attachment: Buffer;
    try {
      attachment = readFileSync(filePath);
    } catch (err) {
      return { ok: false, reason: `photo file missing: ${err instanceof Error ? err.message : String(err)}` };
    }
    const from = this.config.from || this.env.from || 'photobooth@localhost';
    try {
      await this.transporter.sendMail({
        from,
        to: entry.email,
        subject: this.config.subject || 'Your photobooth photo',
        text: this.config.body || 'Here is your photo from the booth!',
        attachments: [
          {
            filename: `photobooth-${entry.photoId}.jpg`,
            content: attachment,
          },
        ],
      });
      return { ok: true };
    } catch (err) {
      return { ok: false, reason: err instanceof Error ? err.message : String(err) };
    }
  }
}