import type { ImmichConfig } from '@photobooth/shared';
import { ConfigStore } from './config.js';
import { EmailQueue } from './email-queue.js';
import { EventStore } from './events.js';
import { ImmichClient, resolveImmichConfig } from './immich.js';
import { PhotoStore } from './photos.js';
import { SmtpSender, type SmtpEnv } from './smtp.js';

export interface RuntimeOptions {
  immichApiKey: string;
  smtpEnv: SmtpEnv;
  /** Env source for Immich overrides (defaults to process.env). */
  env?: NodeJS.ProcessEnv;
}

/** The per-event services currently bound to the active event. */
export interface ActiveEventServices {
  eventId: string;
  config: ConfigStore;
  photos: PhotoStore;
  emails: EmailQueue;
  immich: ImmichClient;
  smtp: SmtpSender;
}

/**
 * Owns the stores bound to the ACTIVE event and rebinds them whenever the
 * active event changes (switch/create/delete). Routes always read
 * `runtime.current`, so they never hold a stale store reference.
 */
export class EventRuntime {
  readonly events: EventStore;
  private readonly opts: RuntimeOptions;
  private readonly env: NodeJS.ProcessEnv;
  private active: ActiveEventServices;

  constructor(events: EventStore, opts: RuntimeOptions) {
    this.events = events;
    this.opts = opts;
    this.env = opts.env ?? process.env;
    this.active = this.buildActive();
  }

  private buildActive(): ActiveEventServices {
    const eventId = this.events.activeId();
    const dir = this.events.eventDir(eventId);
    const config = new ConfigStore(dir);
    const photos = new PhotoStore(dir);
    const emails = new EmailQueue(dir);
    const immich = new ImmichClient(resolveImmichConfig(config.get().immich, this.env), this.opts.immichApiKey, photos.directory());
    const smtp = new SmtpSender(config.get().smtp, this.opts.smtpEnv, photos.directory());
    return { eventId, config, photos, emails, immich, smtp };
  }

  /** Re-read the active event and rebuild its stores. */
  rebind(): ActiveEventServices {
    this.active = this.buildActive();
    return this.active;
  }

  get current(): ActiveEventServices {
    return this.active;
  }

  /** Resolved Immich config (stored config merged with env overrides). */
  immichConfig(): ImmichConfig {
    return resolveImmichConfig(this.active.config.get().immich, this.env);
  }

  /** Apply current Immich config/env overrides to the active client and return it. */
  syncImmich(): ImmichClient {
    const client = this.active.immich;
    client.updateConfig(this.immichConfig());
    return client;
  }

  /** Apply the active event's latest SMTP admin settings and return the sender. */
  syncSmtp(): SmtpSender {
    const sender = this.active.smtp;
    sender.updateConfig(this.active.config.get().smtp);
    return sender;
  }
}
