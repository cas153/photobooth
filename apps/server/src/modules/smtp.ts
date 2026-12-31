import nodemailer, { type Transporter } from 'nodemailer';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { EmailQueueEntry, SmtpConfig } from '@boothstack/shared';

/** SMTP environment overrides for the email sender. */
export interface SmtpEnv {
  host?: string;
  port?: string;
  user?: string;
  pass?: string;
  from?: string;
}

/** Output contract for one delivery attempt. */
export interface EmailDeliveryResult {
  ok: boolean;
  reason?: string;
}

/** Input/output contract for the email delivery module. */
export interface EmailSender {
  readonly isConfigured: boolean;
  deliver(entry: EmailQueueEntry): Promise<EmailDeliveryResult>;
}

/**
 * SMTP sender built from env vars (SMTP_HOST/PORT/USER/PASS/FROM).
 * Without env config, deliver() reports not-configured and the queue entry
 * stays pending for a later flush — emails are never lost (ADR 0004).
 */
export class SmtpSender implements EmailSender {
  private transporter: Transporter | null = null;
  private readonly configured: boolean;

  constructor(
    private config: SmtpConfig,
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

  /** Refresh mutable admin config (enabled/from/subject/body) at runtime. */
  updateConfig(config: SmtpConfig): void {
    this.config = config;
  }

  /**
   * Deliver one queued entry. Returns {ok:true} on success, or
   * {ok:false, reason} — caller persists the status either way.
   */
  async deliver(entry: EmailQueueEntry): Promise<EmailDeliveryResult> {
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
    const from = this.config.from || this.env.from || 'boothstack@localhost';
    try {
      await this.transporter.sendMail({
        from,
        to: entry.email,
        subject: this.config.subject || 'Your BoothStack photo',
        text: this.config.body || 'Here is your photo from the booth!',
        attachments: [
          {
            filename: `boothstack-${entry.photoId}.jpg`,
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
